import {
  buildDynamicMessages,
  deepVariableReplacer,
  extractVariables,
  getByPath,
  getStreamingContent,
} from "./common.function";
import { Message, TYPE_PROVIDER } from "@/types";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { invoke } from "@tauri-apps/api/core";
import curl2Json from "@bany/curl-to-json";
import { shouldUseLocalAPI } from "./local-api";
import { CloudError, cloudErrorMessage, getAuthState } from "../cloud";
import {
  getResponseSettings,
  RESPONSE_LENGTHS,
  LANGUAGES,
  safeLocalStorage,
} from "@/lib";
import {
  MARKDOWN_FORMATTING_INSTRUCTIONS,
  STORAGE_KEYS,
} from "@/config/constants";
import { AI_PROVIDERS } from "@/config/ai-providers.constants";
import {
  getProviderApiKeyProfiles,
  ProviderApiKeyProfile,
} from "@/lib/storage/provider-api-keys";

export type AIResponseActivityType =
  | "quota"
  | "cooldown"
  | "switch_model"
  | "try_key"
  | "connected"
  | "exhausted";

export type AIResponseActivity = {
  type: AIResponseActivityType;
  label: string;
  keyName?: string;
  model?: string;
  timestamp: number;
};

export type AIResponseRoute = {
  keyName?: string;
  model?: string;
};

type ProviderModelCooldown = {
  providerId: string;
  keyProfileId: string;
  keyName?: string;
  model: string;
  reason?: string;
  blockedAt: number;
  expiresAt: number;
};

type SelectedAIProvider = {
  provider: string;
  variables: Record<string, string>;
};

type FallbackCandidate = {
  variables: Record<string, string>;
  providerId?: string;
  keyProfileId?: string;
  keyName?: string;
  model?: string;
  apiKeyValue?: string;
  isCurrent: boolean;
};

const QUOTA_ERROR_PATTERNS = [
  /rate\s*limit/i,
  /too\s*many\s*requests/i,
  /quota/i,
  /resource\s+exhausted/i,
  /limit\s+exceeded/i,
  /requests?\s+per\s+minute/i,
  /tokens?\s+per\s+minute/i,
  /insufficient\s+quota/i,
];

const DAILY_QUOTA_PATTERNS = [
  /\bdaily\b/i,
  /\bper\s*day\b/i,
  /\brpd\b/i,
  /requests?\s+per\s+day/i,
  /GenerateRequestsPerDay/i,
];

const SHORT_RATE_LIMIT_PATTERNS = [
  /\brpm\b/i,
  /\btpm\b/i,
  /requests?\s+per\s+minute/i,
  /tokens?\s+per\s+minute/i,
  /per\s*minute/i,
  /rate\s*limit/i,
  /too\s*many\s*requests/i,
];

const SPEND_OR_ROLLING_PATTERNS = [
  /spend/i,
  /rolling/i,
  /10\s*minute/i,
  /ten\s*minute/i,
];

const MINUTE_COOLDOWN_MS = 90 * 1000;
const GENERIC_COOLDOWN_MS = 10 * 60 * 1000;

function isQuotaError(
  status: number,
  statusText: string,
  errorText: string
) {
  const combined = `${statusText} ${errorText}`;
  return status === 429 || QUOTA_ERROR_PATTERNS.some((pattern) => pattern.test(combined));
}

function getHeaderValue(headers: Headers, name: string) {
  return headers.get(name) || headers.get(name.toLowerCase()) || "";
}

function getRetryAfterMs(headers: Headers) {
  const retryAfter = getHeaderValue(headers, "Retry-After").trim();
  if (!retryAfter) return null;

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  const retryAt = Date.parse(retryAfter);
  if (Number.isFinite(retryAt)) {
    return Math.max(0, retryAt - Date.now());
  }

  return null;
}

function getNextPacificMidnightMs(now = new Date()) {
  const pacificDateParts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, part) => {
      if (part.type !== "literal") acc[part.type] = part.value;
      return acc;
    }, {});
  const year = Number(pacificDateParts.year);
  const month = Number(pacificDateParts.month);
  const day = Number(pacificDateParts.day);
  const nextPacificDate = Date.UTC(year, month - 1, day + 1, 8, 0, 0);
  return nextPacificDate;
}

function getCooldownDurationMs(response: Response, errorText: string) {
  const retryAfterMs = getRetryAfterMs(response.headers);
  if (retryAfterMs !== null) return retryAfterMs;

  const combined = `${response.statusText} ${errorText}`;
  if (DAILY_QUOTA_PATTERNS.some((pattern) => pattern.test(combined))) {
    return Math.max(0, getNextPacificMidnightMs() - Date.now());
  }
  if (SHORT_RATE_LIMIT_PATTERNS.some((pattern) => pattern.test(combined))) {
    return MINUTE_COOLDOWN_MS;
  }
  if (SPEND_OR_ROLLING_PATTERNS.some((pattern) => pattern.test(combined))) {
    return GENERIC_COOLDOWN_MS;
  }
  return GENERIC_COOLDOWN_MS;
}

function normalizeCooldownPart(value?: string) {
  return String(value || "").trim().toLowerCase();
}

function getCooldownKey(args: {
  providerId?: string;
  keyProfileId?: string;
  model?: string;
}) {
  const providerId = normalizeCooldownPart(args.providerId);
  const keyProfileId = normalizeCooldownPart(args.keyProfileId);
  const model = normalizeCooldownPart(args.model);
  if (!providerId || !keyProfileId || !model) return "";
  return `${providerId}::${keyProfileId}::${model}`;
}

function getCandidateCooldown(
  candidate: FallbackCandidate,
  cooldowns: ProviderModelCooldown[]
) {
  const key = getCooldownKey(candidate);
  if (!key) return undefined;
  const now = Date.now();
  return cooldowns.find(
    (cooldown) => getCooldownKey(cooldown) === key && cooldown.expiresAt > now
  );
}

function formatRetryTime(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getVariableKey(
  variables: { key: string; value: string }[],
  target: "api_key" | "model"
) {
  const exact = variables.find((variable) => variable.key === target);
  if (exact) return exact.key;

  const normalizedTarget = target.replace(/_/g, "");
  return variables.find(
    (variable) => variable.key.replace(/_/g, "").toLowerCase() === normalizedTarget
  )?.key;
}

// Groq rejects reasoning_effort for non-reasoning models, and Qwen 3 only
// accepts "none" or "default".
function adjustGroqReasoningEffort(providerId: string | undefined, body: any) {
  if (providerId !== "groq" || !body || typeof body !== "object") return;
  if (!("reasoning_effort" in body)) return;
  const model = String(body.model || "");
  if (/gpt-oss/i.test(model)) return;
  if (/qwen3/i.test(model)) {
    body.reasoning_effort = "default";
    return;
  }
  delete body.reasoning_effort;
}

function sanitizeModelList(profile: ProviderApiKeyProfile, defaultModel = "") {
  const enabledModels = (profile.models || [])
    .filter((model) => model.enabled !== false && model.model.trim())
    .map((model) => ({
      model: model.model.trim(),
      label: model.label || model.model,
    }));

  if (enabledModels.length) return enabledModels;
  return defaultModel.trim()
    ? [{ model: defaultModel.trim(), label: defaultModel.trim() }]
    : [];
}

function buildFallbackCandidates(args: {
  providerId?: string;
  selectedVariables: Record<string, string>;
  profiles: ProviderApiKeyProfile[];
  apiKeyVarKey?: string;
  modelVarKey?: string;
  defaultModel?: string;
}): FallbackCandidate[] {
  const {
    providerId,
    selectedVariables,
    profiles,
    apiKeyVarKey,
    modelVarKey,
    defaultModel = "",
  } = args;
  const currentApiKey = apiKeyVarKey
    ? selectedVariables[apiKeyVarKey]?.trim()
    : "";
  const currentModel = modelVarKey
    ? selectedVariables[modelVarKey]?.trim() || defaultModel.trim()
    : "";
  const matchingProfile = apiKeyVarKey
    ? profiles.find((profile) => profile.value === currentApiKey)
    : undefined;
  const orderedProfiles = matchingProfile
    ? [
        matchingProfile,
        ...profiles.filter((profile) => profile.id !== matchingProfile.id),
      ]
    : profiles;

  const candidates: FallbackCandidate[] = [];
  const seen = new Set<string>();

  const addCandidate = (candidate: FallbackCandidate) => {
    const apiKeyValue = apiKeyVarKey
      ? candidate.variables[apiKeyVarKey]?.trim()
      : "";
    const modelValue = modelVarKey
      ? candidate.variables[modelVarKey]?.trim()
      : "";
    const key = `${apiKeyValue || "no-key"}::${modelValue || "no-model"}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(candidate);
  };

  if (!matchingProfile) {
    addCandidate({
      variables: {
        ...selectedVariables,
        ...(modelVarKey && currentModel ? { [modelVarKey]: currentModel } : {}),
      },
      providerId,
      keyName: "Current key",
      model: currentModel,
      apiKeyValue: currentApiKey,
      isCurrent: true,
    });
  }

  for (const profile of orderedProfiles) {
    let models = sanitizeModelList(profile, currentModel || defaultModel);
    if (
      profile.id === matchingProfile?.id &&
      currentModel &&
      !models.some(
        (model) => model.model.toLowerCase() === currentModel.toLowerCase()
      )
    ) {
      models.unshift({ model: currentModel, label: currentModel });
    } else if (profile.id === matchingProfile?.id && currentModel) {
      models = [
        ...models.filter(
          (model) => model.model.toLowerCase() === currentModel.toLowerCase()
        ),
        ...models.filter(
          (model) => model.model.toLowerCase() !== currentModel.toLowerCase()
        ),
      ];
    }

    for (const model of models) {
      addCandidate({
        variables: {
          ...selectedVariables,
          ...(apiKeyVarKey ? { [apiKeyVarKey]: profile.value } : {}),
          ...(modelVarKey ? { [modelVarKey]: model.model } : {}),
        },
        providerId,
        keyProfileId: profile.id,
        keyName: profile.name,
        model: model.model,
        apiKeyValue: profile.value,
        isCurrent:
          profile.value === currentApiKey && model.model === currentModel,
      });
    }
  }

  return candidates;
}

function createActivity(
  type: AIResponseActivityType,
  label: string,
  details: Pick<AIResponseActivity, "keyName" | "model"> = {}
): AIResponseActivity {
  return {
    type,
    label,
    timestamp: Date.now(),
    ...details,
  };
}

function buildEnhancedSystemPrompt(baseSystemPrompt?: string): string {
  const responseSettings = getResponseSettings();
  const prompts: string[] = [];

  if (baseSystemPrompt) {
    prompts.push(baseSystemPrompt);
  }

  const lengthOption = RESPONSE_LENGTHS.find(
    (l) => l.id === responseSettings.responseLength
  );
  if (lengthOption?.prompt?.trim()) {
    prompts.push(lengthOption.prompt);
  }

  const languageOption = LANGUAGES.find(
    (l) => l.id === responseSettings.language
  );
  if (languageOption?.prompt?.trim()) {
    prompts.push(languageOption.prompt);
  }

  // Add markdown formatting instructions
  prompts.push(MARKDOWN_FORMATTING_INSTRUCTIONS);

  return prompts.join(" ");
}

// Streams an answer from Ai.Intvra Cloud. The main process attaches the session token.
async function* fetchCloudAIResponse(params: {
  systemPrompt?: string;
  userMessage: string;
  imagesBase64?: string[];
  history?: Message[];
  signal?: AbortSignal;
}): AsyncIterable<string> {
  const { systemPrompt, userMessage, imagesBase64 = [], history = [], signal } = params;
  if (signal?.aborted) return;

  const { apiBase } = await getAuthState();
  const messages = [
    ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
    ...history.map((msg) => ({ role: msg.role, content: msg.content })),
    {
      role: "user",
      content: [
        { type: "text", text: userMessage },
        ...imagesBase64.map((image) => ({
          type: "image_url",
          image_url: { url: `data:image/png;base64,${image}` },
        })),
      ],
    },
  ];

  let response: Response;
  try {
    response = await tauriFetch(`${apiBase}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, stream: true }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) return;
    throw new CloudError("Can't reach Ai.Intvra right now. Check your internet connection.");
  }

  if (!response.ok) {
    throw new CloudError(
      cloudErrorMessage(response.status, await response.text().catch(() => "")),
      response.status
    );
  }
  if (!response.body) throw new CloudError("Ai.Intvra returned an empty response.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const parseLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return "";
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return "";
    try {
      return getStreamingContent(JSON.parse(payload), "choices[0].message.content") || "";
    } catch {
      return "";
    }
  };

  while (true) {
    if (signal?.aborted) {
      reader.cancel();
      return;
    }
    let result;
    try {
      result = await reader.read();
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) return;
      throw error;
    }
    if (result.done) break;
    buffer += decoder.decode(result.value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const delta = parseLine(line);
      if (delta) yield delta;
    }
  }
  const trailing = parseLine(buffer);
  if (trailing) yield trailing;
}

type FetchAIResponseParams = {
  provider: TYPE_PROVIDER | undefined;
  selectedProvider: SelectedAIProvider;
  systemPrompt?: string;
  history?: Message[];
  userMessage: string;
  imagesBase64?: string[];
  signal?: AbortSignal;
  onFallbackActivity?: (activity: AIResponseActivity) => void;
  onResolvedRoute?: (route: AIResponseRoute | null) => void;
  onResolvedSelectedProvider?: (selectedProvider: SelectedAIProvider) => void;
  // Called when images had to be read locally with OCR because no image
  // route was available, so callers can save that text into history.
  onImageOcrText?: (ocrText: string) => void;
};

type ImageRoute = {
  provider: TYPE_PROVIDER;
  selectedProvider: SelectedAIProvider;
  isVisionProvider: boolean;
};

const OCR_FALLBACK_MAX_CHARS = 8000;

function acceptsImages(provider?: TYPE_PROVIDER) {
  return Boolean(provider?.curl?.includes("{{IMAGE}}"));
}

function findAiProvider(providerId: string): TYPE_PROVIDER | undefined {
  const builtIn = (AI_PROVIDERS as TYPE_PROVIDER[]).find(
    (provider) => provider.id === providerId
  );
  if (builtIn) return builtIn;
  try {
    const custom = JSON.parse(
      safeLocalStorage.getItem(STORAGE_KEYS.CUSTOM_AI_PROVIDERS) || "[]"
    );
    return Array.isArray(custom)
      ? custom.find((provider: TYPE_PROVIDER) => provider?.id === providerId)
      : undefined;
  } catch {
    return undefined;
  }
}

function getSelectedVisionProvider(): SelectedAIProvider | null {
  try {
    const parsed = JSON.parse(
      safeLocalStorage.getItem(STORAGE_KEYS.SELECTED_VISION_PROVIDER) || "null"
    );
    return parsed?.provider
      ? { provider: parsed.provider, variables: parsed.variables || {} }
      : null;
  } catch {
    return null;
  }
}

// Screenshot provider first, then the main AI provider; OCR covers the rest.
function getImageRoutes(
  provider: TYPE_PROVIDER | undefined,
  selectedProvider: SelectedAIProvider
): ImageRoute[] {
  const routes: ImageRoute[] = [];
  const vision = getSelectedVisionProvider();
  const visionProvider = vision ? findAiProvider(vision.provider) : undefined;
  if (vision && visionProvider && acceptsImages(visionProvider)) {
    routes.push({
      provider: visionProvider,
      selectedProvider: vision,
      isVisionProvider: true,
    });
  }

  const sameAsVision =
    vision &&
    vision.provider === selectedProvider?.provider &&
    (vision.variables.model || "") === (selectedProvider.variables?.model || "");
  if (provider && selectedProvider && acceptsImages(provider) && !sameAsVision) {
    routes.push({ provider, selectedProvider, isVisionProvider: false });
  }
  return routes;
}

async function buildScreenshotTextMessage(
  userMessage: string,
  imagesBase64: string[]
) {
  const texts: string[] = [];
  for (const imageBase64 of imagesBase64) {
    try {
      const result = await invoke<{ text?: string }>("ocr_extract_text", {
        imageBase64,
        language: "eng",
      });
      const text = result?.text?.trim();
      if (text) texts.push(text.slice(0, OCR_FALLBACK_MAX_CHARS));
    } catch (error) {
      console.warn("Screenshot OCR fallback failed:", error);
    }
  }

  if (!texts.length) {
    return {
      message: `${userMessage}\n\n(A screenshot was attached, but the selected model can't view images and no readable text was found in it. Answer as well as you can and mention that the screenshot couldn't be read.)`,
      ocrText: "",
    };
  }

  const blocks = texts
    .map((text, index) => {
      const label =
        texts.length > 1
          ? `Text read from screenshot ${index + 1}:`
          : "Text read from the screenshot:";
      return `${label}\n"""\n${text}\n"""`;
    })
    .join("\n\n");
  return {
    message: `${userMessage}\n\n${blocks}\n\nThe screenshot image itself couldn't be sent to this model, so answer from the text above. If layout or visual details matter, say they weren't available.`,
    ocrText: texts.join("\n\n"),
  };
}

export async function* fetchAIResponse(
  params: FetchAIResponseParams
): AsyncIterable<string> {
  try {
    const {
      provider,
      selectedProvider,
      systemPrompt,
      history = [],
      userMessage,
      imagesBase64 = [],
      signal,
      onFallbackActivity,
    } = params;

    if (signal?.aborted) {
      return;
    }

    const enhancedSystemPrompt = buildEnhancedSystemPrompt(systemPrompt);

    // Check if we should use the hosted compatibility path instead.
    const useLocalAPI = await shouldUseLocalAPI();
    if (useLocalAPI) {
      yield* fetchCloudAIResponse({
        systemPrompt: enhancedSystemPrompt,
        userMessage,
        imagesBase64,
        history,
        signal,
      });
      return;
    }

    const request = { ...params, history, enhancedSystemPrompt };
    if (!imagesBase64.length) {
      yield* streamFromProvider({ ...request, imagesBase64: [] });
      return;
    }

    for (const route of getImageRoutes(provider, selectedProvider)) {
      let yieldedContent = false;
      try {
        for await (const chunk of streamFromProvider({
          ...request,
          provider: route.provider,
          selectedProvider: route.selectedProvider,
          // The screenshot provider must never replace the main AI selection.
          onResolvedSelectedProvider: route.isVisionProvider
            ? undefined
            : params.onResolvedSelectedProvider,
          strict: true,
        })) {
          yieldedContent = true;
          yield chunk;
        }
        return;
      } catch (error) {
        if (yieldedContent || signal?.aborted) throw error;
        console.warn("Image route failed, trying the next one:", error);
        onFallbackActivity?.(
          createActivity(
            "switch_model",
            `${route.provider.name || route.provider.id} couldn't take the screenshot`,
            { model: route.selectedProvider.variables?.model }
          )
        );
      }
    }

    if (signal?.aborted) return;
    onFallbackActivity?.(
      createActivity("switch_model", "Reading the screenshot as text")
    );
    const { message: textMessage, ocrText } =
      await buildScreenshotTextMessage(userMessage, imagesBase64);
    if (ocrText) {
      params.onImageOcrText?.(ocrText);
    }
    if (signal?.aborted) return;
    yield* streamFromProvider({
      ...request,
      userMessage: textMessage,
      imagesBase64: [],
    });
  } catch (error) {
    if (error instanceof CloudError) throw error;
    throw new Error(
      `Error in fetchAIResponse: ${
        error instanceof Error ? error.message : "Unknown error"
      }`
    );
  }
}

// In strict mode every failure before the first content chunk throws, so the
// caller can try another route instead of showing the error as the answer.
async function* streamFromProvider(
  params: FetchAIResponseParams & {
    history: Message[];
    enhancedSystemPrompt: string;
    strict?: boolean;
  }
): AsyncIterable<string> {
  const {
    provider,
    selectedProvider,
    history,
    userMessage,
    imagesBase64 = [],
    signal,
    onFallbackActivity,
    onResolvedRoute,
    onResolvedSelectedProvider,
    enhancedSystemPrompt,
    strict = false,
  } = params;
  const failure = (message: string) => {
    if (strict) throw new Error(message);
    return message;
  };

  {
    if (!provider) {
      throw new Error(`Provider not provided`);
    }
    if (!selectedProvider) {
      throw new Error(`Selected provider not provided`);
    }

    let curlJson;
    try {
      curlJson = curl2Json(provider.curl);
    } catch (error) {
      throw new Error(
        `Failed to parse curl: ${
          error instanceof Error ? error.message : "Unknown error"
        }`
      );
    }

    const selectedVariables = {
      ...(selectedProvider.variables || {}),
    };
    if (
      provider.defaultModel &&
      (!selectedVariables.model || selectedVariables.model.trim() === "")
    ) {
      selectedVariables.model = provider.defaultModel;
    }

    const extractedVariables = extractVariables(provider.curl);
    const apiKeyVarKey = getVariableKey(extractedVariables, "api_key");
    const modelVarKey = getVariableKey(extractedVariables, "model");
    const requiredVars = extractedVariables.filter(
      ({ key }) => key !== "SYSTEM_PROMPT" && key !== "TEXT" && key !== "IMAGE"
    );
    for (const { key } of requiredVars) {
      if (key === apiKeyVarKey || key === modelVarKey) continue;
      if (
        !selectedVariables[key] ||
        selectedVariables[key].trim() === ""
      ) {
        throw new Error(
          `Missing required variable: ${key}. Please configure it in settings.`
        );
      }
    }

    if (!userMessage) {
      throw new Error("User message is required");
    }
    if (imagesBase64.length > 0 && !provider.curl.includes("{{IMAGE}}")) {
      throw new Error(
        `Provider ${provider?.id ?? "unknown"} does not support image input`
      );
    }

    const profiles =
      provider.id && apiKeyVarKey
        ? await getProviderApiKeyProfiles("ai", provider.id).catch(() => [])
        : [];
    const activeCooldowns = provider.id
      ? await invoke<ProviderModelCooldown[]>(
          "provider_model_cooldowns_get"
        ).catch(() => [])
      : [];
    const rawCandidates = buildFallbackCandidates({
      providerId: provider.id,
      selectedVariables,
      profiles,
      apiKeyVarKey,
      modelVarKey,
      defaultModel: provider.defaultModel,
    });
    const configuredCandidates = rawCandidates.filter((candidate) =>
      requiredVars.every(({ key }) => candidate.variables[key]?.trim())
    );
    const cooledConfiguredCandidates = configuredCandidates
      .map((candidate) => ({
        candidate,
        cooldown: getCandidateCooldown(candidate, activeCooldowns),
      }))
      .filter((item) => item.cooldown);
    const candidates = configuredCandidates.filter(
      (candidate) => !getCandidateCooldown(candidate, activeCooldowns)
    );

    for (const { key } of requiredVars) {
      const hasCandidateValue = configuredCandidates.some((candidate) =>
        candidate.variables[key]?.trim()
      );
      if (!hasCandidateValue) {
        throw new Error(
          `Missing required variable: ${key}. Please configure it in settings.`
        );
      }
    }

    if (!candidates.length && cooledConfiguredCandidates.length) {
      const nearestCooldown = cooledConfiguredCandidates
        .map((item) => item.cooldown!)
        .sort((a, b) => a.expiresAt - b.expiresAt)[0];
      onFallbackActivity?.(
        createActivity(
          "exhausted",
          `Fallback exhausted - retry after ${formatRetryTime(
            nearestCooldown.expiresAt
          )}`,
          {
            keyName: nearestCooldown.keyName,
            model: nearestCooldown.model,
          }
        )
      );
      yield failure(
        `All configured models are cooling down. Try again after ${formatRetryTime(
          nearestCooldown.expiresAt
        )}.`
      );
      return;
    }

    if (
      candidates.length &&
      configuredCandidates.length &&
      getCandidateCooldown(configuredCandidates[0], activeCooldowns)
    ) {
      onFallbackActivity?.(
        createActivity(
          "switch_model",
          `Switching model: ${candidates[0].model || "next available"}`,
          { keyName: candidates[0].keyName, model: candidates[0].model }
        )
      );
    }

    const buildRequest = (variables: Record<string, string>) => {
      let bodyObj: any = curlJson.data
        ? JSON.parse(JSON.stringify(curlJson.data))
        : {};
      const messagesKey = Object.keys(bodyObj).find((key) =>
        ["messages", "contents", "conversation", "history"].includes(key)
      );

      if (messagesKey && Array.isArray(bodyObj[messagesKey])) {
        const finalMessages = buildDynamicMessages(
          bodyObj[messagesKey],
          history,
          userMessage,
          imagesBase64
        );
        bodyObj[messagesKey] = finalMessages;
      }

      const allVariables = {
        ...Object.fromEntries(
          Object.entries(variables).map(([key, value]) => [
            key.toUpperCase(),
            value,
          ])
        ),
        SYSTEM_PROMPT: enhancedSystemPrompt || "",
      };

      bodyObj = deepVariableReplacer(bodyObj, allVariables);
      adjustGroqReasoningEffort(provider?.id, bodyObj);
      const url = deepVariableReplacer(curlJson.url || "", allVariables);
      const headers = deepVariableReplacer(curlJson.header || {}, allVariables);
      headers["Content-Type"] = "application/json";

      if (provider?.streaming) {
        if (typeof bodyObj === "object" && bodyObj !== null) {
          const streamKey = Object.keys(bodyObj).find(
            (k) => k.toLowerCase() === "stream"
          );
          if (streamKey) {
            bodyObj[streamKey] = true;
          } else {
            bodyObj.stream = true;
          }
        }
      }

      return { bodyObj, headers, url };
    };

    const fetchFunction = tauriFetch;
    let response: Awaited<ReturnType<typeof fetchFunction>> | null = null;
    let activeCandidate: FallbackCandidate | null = null;

    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];

      if (signal?.aborted) {
        return;
      }

      onResolvedRoute?.({
        keyName: candidate.keyName,
        model: candidate.model,
      });

      if (index > 0) {
        const previous = candidates[index - 1];
        if (candidate.apiKeyValue !== previous.apiKeyValue) {
          onFallbackActivity?.(
            createActivity(
              "try_key",
              `Trying key: ${candidate.keyName || "saved key"}`,
              { keyName: candidate.keyName, model: candidate.model }
            )
          );
        }
        if (candidate.model && candidate.model !== previous.model) {
          onFallbackActivity?.(
            createActivity(
              "switch_model",
              `Switching model: ${candidate.model}`,
              { keyName: candidate.keyName, model: candidate.model }
            )
          );
        }
      }

      const request = buildRequest(candidate.variables);
      try {
        response = await fetchFunction(request.url, {
          method: curlJson.method || "POST",
          headers: request.headers,
          body:
            curlJson.method === "GET"
              ? undefined
              : JSON.stringify(request.bodyObj),
          signal,
        });
      } catch (fetchError) {
        if (
          signal?.aborted ||
          (fetchError instanceof Error && fetchError.name === "AbortError")
        ) {
          return;
        }
        yield failure(
          `Network error during API request: ${
            fetchError instanceof Error ? fetchError.message : "Unknown error"
          }`
        );
        return;
      }

      if (!response) {
        yield failure("API request failed before a response was available.");
        return;
      }
      const currentResponse = response;

      if (currentResponse.ok) {
        activeCandidate = candidate;
        if (candidate.keyProfileId && candidate.model && candidate.providerId) {
          void invoke("provider_model_cooldown_clear", {
            providerId: candidate.providerId,
            keyProfileId: candidate.keyProfileId,
            model: candidate.model,
          });
        }
        if (!candidate.isCurrent) {
          onFallbackActivity?.(
            createActivity(
              "connected",
              `Connected: ${candidate.keyName || "saved key"}${
                candidate.model ? ` / ${candidate.model}` : ""
              }`,
              { keyName: candidate.keyName, model: candidate.model }
            )
          );
          onResolvedSelectedProvider?.({
            provider: selectedProvider.provider,
            variables: candidate.variables,
          });
        }
        break;
      }

      let errorText = "";
      try {
        errorText = await currentResponse.text();
      } catch {}

      const canFallback =
        index < candidates.length - 1 &&
        isQuotaError(currentResponse.status, currentResponse.statusText, errorText);
      const isQuota = isQuotaError(
        currentResponse.status,
        currentResponse.statusText,
        errorText
      );

      const markCandidateCooldown = async () => {
        if (!candidate.keyProfileId || !candidate.model || !candidate.providerId) {
          return;
        }
        const cooldownMs = getCooldownDurationMs(currentResponse, errorText);
        const expiresAt = Date.now() + Math.max(1000, cooldownMs);
        await invoke("provider_model_cooldown_mark", {
          providerId: candidate.providerId,
          keyProfileId: candidate.keyProfileId,
          keyName: candidate.keyName || "saved key",
          model: candidate.model,
          reason: `${currentResponse.status} ${currentResponse.statusText}`.trim(),
          blockedAt: Date.now(),
          expiresAt,
        });
        onFallbackActivity?.(
          createActivity(
            "cooldown",
            `Cooling down: ${candidate.model}`,
            { keyName: candidate.keyName, model: candidate.model }
          )
        );
      };

      if (canFallback) {
        onFallbackActivity?.(
          createActivity(
            "quota",
            `Quota reached${
              candidate.model ? ` on ${candidate.model}` : ""
            }`,
            { keyName: candidate.keyName, model: candidate.model }
          )
        );
        await markCandidateCooldown();
        continue;
      }

      if (isQuota) {
        onFallbackActivity?.(
          createActivity(
            "quota",
            `Quota reached${
              candidate.model ? ` on ${candidate.model}` : ""
            }`,
            { keyName: candidate.keyName, model: candidate.model }
          )
        );
        await markCandidateCooldown();
        onFallbackActivity?.(
          createActivity("exhausted", "Fallback exhausted", {
            keyName: candidate.keyName,
            model: candidate.model,
          })
        );
      }

      yield failure(
        `API request failed: ${currentResponse.status} ${currentResponse.statusText}${
          errorText ? ` - ${errorText}` : ""
        }`
      );
      return;
    }

    if (!response || !activeCandidate) {
      yield failure(
        "No API key/model fallback candidates are available. Add at least one API key and model in Providers."
      );
      return;
    }

    if (!provider?.streaming) {
      let json;
      try {
        json = await response.json();
      } catch (parseError) {
        yield failure(
          `Failed to parse non-streaming response: ${
            parseError instanceof Error ? parseError.message : "Unknown error"
          }`
        );
        return;
      }
      const content =
        getByPath(json, provider?.responseContentPath || "") || "";
      yield content ||
        failure(
          "The provider returned a response, but Ai.Intvra could not extract any text. Check the response content path for this provider."
        );
      return;
    }

    if (!response.body) {
      yield failure("Streaming not supported or response body missing");
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let yieldedContent = false;

    const extractStreamingDelta = (line: string): string | null => {
      const trimmedLine = line.trim();
      if (!trimmedLine.startsWith("data:")) {
        return null;
      }

      const payload = trimmedLine.substring(5).trim();
      if (!payload || payload === "[DONE]") {
        return null;
      }

      try {
        const parsed = JSON.parse(payload);
        return (
          getStreamingContent(parsed, provider?.responseContentPath || "") ||
          null
        );
      } catch {
        return null;
      }
    };

    while (true) {
      // Check if aborted
      if (signal?.aborted) {
        reader.cancel();
        return;
      }

      let readResult;
      try {
        readResult = await reader.read();
      } catch (readError) {
        // Check if aborted
        if (
          signal?.aborted ||
          (readError instanceof Error && readError.name === "AbortError")
        ) {
          return; // Silently return on abort
        }
        const message = `Error reading stream: ${
          readError instanceof Error ? readError.message : "Unknown error"
        }`;
        yield yieldedContent ? message : failure(message);
        return;
      }
      const { done, value } = readResult;
      if (done) break;

      // Check if aborted before processing
      if (signal?.aborted) {
        reader.cancel();
        return;
      }

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const delta = extractStreamingDelta(line);
        if (delta) {
          yieldedContent = true;
          yield delta;
        }
      }
    }

    const trailingDelta = extractStreamingDelta(buffer);
    if (trailingDelta) {
      yieldedContent = true;
      yield trailingDelta;
    }

    if (!yieldedContent && !signal?.aborted) {
      yield failure(
        "The provider returned a streaming response, but Ai.Intvra could not extract any text. Check the response content path or turn off streaming for this provider."
      );
    }
  }
}
