import { Header, Input, Label, Selection } from "@/components";
import { getModelSuggestions } from "@/config";
import { useApp } from "@/contexts";
import { extractVariables } from "@/lib/functions/common.function";
import {
  getProviderApiKeyProfiles,
  ProviderApiKeyProfile,
} from "@/lib/storage/provider-api-keys";
import { cn } from "@/lib/utils";
import { EyeIcon, EyeOffIcon, ImageIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

const OFF = "off";

export const VisionProvider = () => {
  const {
    allAiProviders,
    selectedAIProvider,
    selectedVisionProvider,
    onSetSelectedVisionProvider,
  } = useApp();
  const [showApiKey, setShowApiKey] = useState(false);
  const [savedKeys, setSavedKeys] = useState<ProviderApiKeyProfile[]>([]);

  const imageProviders = useMemo(
    () => allAiProviders.filter((p) => p.curl?.includes("{{IMAGE}}")),
    [allAiProviders]
  );
  const provider = imageProviders.find(
    (p) => p.id === selectedVisionProvider.provider
  );
  const variables = useMemo(
    () => (provider ? extractVariables(provider.curl) : []),
    [provider]
  );
  const values = selectedVisionProvider.variables || {};
  const modelSuggestions = getModelSuggestions(provider?.id);

  useEffect(() => {
    let isMounted = true;
    if (!provider?.id) {
      setSavedKeys([]);
      return;
    }
    getProviderApiKeyProfiles("ai", provider.id)
      .then((profiles) => isMounted && setSavedKeys(profiles))
      .catch(() => isMounted && setSavedKeys([]));
    return () => {
      isMounted = false;
    };
  }, [provider?.id]);

  const options = [
    { label: "Off - use the main AI provider", value: OFF },
    ...imageProviders.map((p) => ({
      label: p.isCustom ? p.name || "Custom provider" : p.name || p.id || "",
      value: p.id || "",
      isCustom: p.isCustom,
    })),
  ];

  const selectProvider = (id: string) => {
    if (id === OFF) {
      onSetSelectedVisionProvider({ provider: "", variables: {} });
      return;
    }
    const next = imageProviders.find((p) => p.id === id);
    const defaultModel = next?.defaultModel?.trim();
    onSetSelectedVisionProvider({
      provider: id,
      variables: defaultModel ? { model: defaultModel } : {},
    });
    setShowApiKey(false);
  };

  const setValue = (key: string, value: string) =>
    onSetSelectedVisionProvider({
      provider: selectedVisionProvider.provider,
      variables: { ...values, [key]: value },
    });

  const isConfigured =
    Boolean(provider) &&
    variables.every(({ key }) => (values[key] || "").trim());

  return (
    <div id="vision-provider" className="space-y-3">
      <Header
        title="Screenshot Provider"
        description="Optional. Screenshots and attached images go here, while text answers stay on your main AI provider."
        isMainTitle
      />

      <div className="space-y-4 rounded-2xl border border-cyan-200/15 bg-white/[0.045] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <ImageIcon className="size-4 text-cyan-200" />
            If this provider fails, Ai.Intvra tries your main AI provider, then
            reads the screenshot as text so you always get an answer.
          </p>
          <span
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-medium",
              !provider
                ? "border-white/10 bg-white/[0.03] text-muted-foreground"
                : isConfigured
                ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-200"
                : "border-violet-300/20 bg-violet-300/10 text-violet-100"
            )}
          >
            {!provider ? "Off" : isConfigured ? "Configured" : "Needs setup"}
          </span>
        </div>

        <div className="space-y-2">
          <Label className="text-sm font-semibold text-foreground">
            Provider for images
          </Label>
          <Selection
            selected={provider?.id || OFF}
            options={options}
            placeholder="Choose a provider that accepts images"
            onChange={selectProvider}
          />
          {provider && provider.id === selectedAIProvider.provider ? (
            <p className="text-xs text-muted-foreground">
              This is also your main AI provider. Pick a different model below
              if you want images handled by a separate model.
            </p>
          ) : null}
        </div>

        {provider
          ? variables.map(({ key, value: label }) => {
              const isApiKey = key === "api_key";
              const isModel = key === "model";
              return (
                <div key={key} className="space-y-2">
                  <Label className="text-sm font-medium text-foreground">
                    {isApiKey ? "API key" : isModel ? "Model" : label}
                  </Label>
                  <div className="relative">
                    <Input
                      type={isApiKey && !showApiKey ? "password" : "text"}
                      value={values[key] || ""}
                      onChange={(event) => setValue(key, event.target.value)}
                      placeholder={
                        isApiKey
                          ? "Paste the key for this provider"
                          : isModel
                          ? provider.defaultModel || "Model code"
                          : `Enter ${label.toLowerCase().replace(/_/g, " ")}`
                      }
                      className={cn(
                        "h-10 rounded-xl border-cyan-200/15 bg-black/25",
                        isApiKey && "pr-10"
                      )}
                    />
                    {isApiKey ? (
                      <button
                        type="button"
                        onClick={() => setShowApiKey((shown) => !shown)}
                        className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition hover:bg-white/10 hover:text-foreground"
                        title={showApiKey ? "Hide API key" : "Show API key"}
                      >
                        {showApiKey ? (
                          <EyeOffIcon className="size-4" />
                        ) : (
                          <EyeIcon className="size-4" />
                        )}
                      </button>
                    ) : null}
                  </div>

                  {isApiKey && savedKeys.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {savedKeys.map((profile) => (
                        <button
                          key={profile.id}
                          type="button"
                          onClick={() => setValue(key, profile.value)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] transition",
                            values[key] === profile.value
                              ? "border-cyan-300/45 bg-cyan-300/10 text-cyan-100"
                              : "border-cyan-200/15 bg-white/[0.045] text-foreground hover:border-cyan-300/45"
                          )}
                          title="Use this saved key"
                        >
                          {profile.name}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {isModel && modelSuggestions.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {modelSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.model}
                          type="button"
                          onClick={() => setValue(key, suggestion.model)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[11px] transition",
                            values[key] === suggestion.model
                              ? "border-cyan-300/45 bg-cyan-300/10 text-cyan-100"
                              : "border-cyan-200/15 bg-white/[0.045] text-foreground hover:border-cyan-300/45"
                          )}
                          title={suggestion.description || suggestion.model}
                        >
                          {suggestion.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })
          : null}
      </div>
    </div>
  );
};
