import { invoke } from "@tauri-apps/api/core";
import { ScreenshotConfig } from "@/types";

const OCR_TEXT_MAX_CHARS = 8000;

export type ScreenshotOcrContext = {
  id: string;
  source: "ocr";
  text: string;
  confidence: number;
  durationMs: number;
  truncated: boolean;
};

export type AccessibilityTextContext = {
  id: string;
  source: "accessibility";
  text: string;
  windowTitle: string;
  processId: number;
  elementCount: number;
  durationMs: number;
  truncated: boolean;
};

export type ScreenshotTextContext =
  | ScreenshotOcrContext
  | AccessibilityTextContext;

export type ScreenshotPayloadResult =
  | {
      kind: "ocr_text";
      context: ScreenshotOcrContext;
      notice: string;
    }
  | {
      kind: "image";
      imageBase64: string;
      notice?: string;
    };

export type AccessibilityTextPayloadResult =
  | {
      kind: "accessibility_text";
      context: ScreenshotTextContext;
      notice: string;
    }
  | {
      kind: "image";
      imageBase64: string;
      notice: string;
    }
  | {
      kind: "no_accessibility_text";
      notice: string;
    };

type OcrResult = {
  text: string;
  confidence: number;
  durationMs: number;
};

type AccessibilityTextResult = {
  text: string;
  windowTitle: string;
  processId: number;
  windowHandle?: number;
  bounds?: { x: number; y: number; width: number; height: number } | null;
  charCount?: number;
  elementCount: number;
  durationMs: number;
  truncated: boolean;
  unsupportedPlatform?: boolean;
  error?: string | null;
};

type TargetWindowCapture = {
  imageBase64: string;
  cropped: boolean;
  windowTitle: string;
};

/**
 * Rough readability score for extracted text: enough real words, mostly
 * letters/spaces, sane word lengths. Used to decide whether a detection
 * stage produced usable text or the chain should escalate.
 */
export function scoreExtractedText(text: string, confidence?: number) {
  const clean = text.trim();
  if (!clean) return 0;
  const words = clean.split(/\s+/).filter(Boolean);
  const wordLike = words.filter((word) => /[A-Za-z]{2,}/.test(word)).length;
  const wordRatio = words.length ? wordLike / words.length : 0;
  const alphaRatio =
    (clean.match(/[A-Za-z0-9\s.,;:!?()'"/-]/g)?.length || 0) / clean.length;
  const lengthScore = Math.min(1, clean.length / 600);
  let score = wordRatio * 0.45 + alphaRatio * 0.25 + lengthScore * 0.3;
  if (typeof confidence === "number" && confidence > 0) {
    score = score * 0.7 + Math.min(1, confidence / 100) * 0.3;
  }
  if (words.length < 4) score *= 0.5;
  return score;
}

function isUsableText(text: string, confidence?: number) {
  const clean = text.trim();
  if (clean.length < 25) return false;
  return scoreExtractedText(clean, confidence) >= 0.42;
}

const createContextId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `capture-${Date.now()}-${Math.random().toString(36).slice(2)}`;

function truncateCaptureText(text: string, marker: string) {
  const normalized = text.trim();
  if (normalized.length <= OCR_TEXT_MAX_CHARS) {
    return { text: normalized, truncated: false };
  }

  return {
    text: `${normalized.slice(0, OCR_TEXT_MAX_CHARS)}\n\n${marker}`,
    truncated: true,
  };
}

export function buildOcrUserMessage(
  prompt: string,
  contexts: ScreenshotTextContext[]
) {
  const cleanPrompt = prompt.trim();
  const validContexts = contexts.filter((context) => context.text.trim());
  if (!validContexts.length) return cleanPrompt;

  const ocrText = validContexts
    .map((context, index) => {
      if (context.source === "accessibility") {
        const label =
          validContexts.length > 1
            ? `Local accessibility text extracted from active window ${index + 1}:`
            : "Local accessibility text extracted from the active window:";
        const windowLine = context.windowTitle
          ? `Window: ${context.windowTitle}\n`
          : "";
        return `${label}\n${windowLine}\"\"\"\n${context.text}\n\"\"\"`;
      }

      const label =
        validContexts.length > 1
          ? `Local OCR text extracted from screenshot ${index + 1}:`
          : "Local OCR text extracted from the screenshot:";
      return `${label}\n\"\"\"\n${context.text}\n\"\"\"`;
    })
    .join("\n\n");

  const hasAccessibility = validContexts.some(
    (context) => context.source === "accessibility"
  );
  const instruction = hasAccessibility
    ? "Answer using the extracted text. If layout, images, video, or visual details are required, say that no screenshot image was sent in Ai.Intvra Live Read."
    : "Answer using the extracted text. If layout or visual details are required, say that the screenshot image was not sent in OCR Text Only mode.";

  return `${cleanPrompt}\n\n${ocrText}\n\n${instruction}`;
}

// Fallback chain when window text is missing or low quality: OCR a cropped
// capture of the target window (upscaled/preprocessed in main), and only if
// OCR is also weak, escalate to sending the cropped image to a vision model.
async function readScreenWithOcr(
  reason: string,
  weakAccessibilityText?: string
): Promise<AccessibilityTextPayloadResult> {
  let capture: TargetWindowCapture | null = null;
  try {
    capture = await invoke<TargetWindowCapture>("capture_target_window", {});
    const result = await invoke<OcrResult>("ocr_extract_text", {
      imageBase64: capture.imageBase64,
      language: "eng",
      preprocess: true,
    });
    const { text, truncated } = truncateCaptureText(
      result.text || "",
      "[OCR text truncated]"
    );

    const ocrUsable = isUsableText(text, result.confidence);
    const weakScore = weakAccessibilityText
      ? scoreExtractedText(weakAccessibilityText)
      : 0;
    const ocrScore = scoreExtractedText(text, result.confidence);

    if (ocrUsable && ocrScore >= weakScore) {
      return {
        kind: "accessibility_text",
        context: {
          id: createContextId(),
          source: "ocr",
          text,
          confidence: result.confidence,
          durationMs: result.durationMs,
          truncated,
        },
        notice: `${reason} Read the screen via OCR${capture.cropped ? " (active window)" : ""} instead. No screenshot image was sent.`,
      };
    }

    if (weakAccessibilityText && weakScore >= ocrScore && weakAccessibilityText.trim().length >= 25) {
      return {
        kind: "accessibility_text",
        context: {
          id: createContextId(),
          source: "accessibility",
          text: weakAccessibilityText,
          windowTitle: capture.windowTitle || "",
          processId: 0,
          elementCount: 0,
          durationMs: 0,
          truncated: false,
        },
        notice: `${reason} Using the limited window text that was found. No screenshot image was sent.`,
      };
    }

    if (capture.imageBase64) {
      return {
        kind: "image",
        imageBase64: capture.imageBase64,
        notice: `${reason} OCR was not readable either, so Ai.Intvra sent the ${capture.cropped ? "active-window" : "screen"} screenshot image instead.`,
      };
    }

    return {
      kind: "no_accessibility_text",
      notice: `${reason} OCR found no readable text on screen either. Bring the content window to the front and try again.`,
    };
  } catch (error) {
    if (capture?.imageBase64) {
      return {
        kind: "image",
        imageBase64: capture.imageBase64,
        notice: `${reason} OCR failed, so Ai.Intvra sent the screenshot image instead.`,
      };
    }
    return {
      kind: "no_accessibility_text",
      notice: `${reason} The OCR fallback failed too.${
        error instanceof Error ? ` ${error.message}` : ""
      } Bring the content window to the front and try again.`,
    };
  }
}

export async function prepareAccessibilityTextPayload(): Promise<AccessibilityTextPayloadResult> {
  try {
    const result = await invoke<AccessibilityTextResult>(
      "accessibility_extract_text",
      {
        target: "active_window",
        maxChars: OCR_TEXT_MAX_CHARS,
      }
    );

    if (result.unsupportedPlatform) {
      return {
        kind: "no_accessibility_text",
        notice:
          "Ai.Intvra Live Read is only available on Windows in this version.",
      };
    }

    const { text, truncated } = truncateCaptureText(
      result.text || "",
      "[accessibility text truncated]"
    );
    if (!text.trim()) {
      return readScreenWithOcr(
        result.error
          ? `The active window exposed no text (${result.error}).`
          : "The active window exposed no text."
      );
    }
    if (!isUsableText(text)) {
      return readScreenWithOcr(
        "The active window exposed only limited text.",
        text
      );
    }

    return {
      kind: "accessibility_text",
      context: {
        id: createContextId(),
        source: "accessibility",
        text,
        windowTitle: result.windowTitle || "",
        processId: Number(result.processId || 0),
        elementCount: Number(result.elementCount || 0),
        durationMs: Number(result.durationMs || 0),
        truncated: truncated || Boolean(result.truncated),
      },
      notice: truncated || result.truncated
        ? "Read active window text (trimmed). No screenshot image was sent."
        : "Read active window text. No screenshot image was sent.",
    };
  } catch (error) {
    console.warn("Accessibility text extraction failed:", error);
    return readScreenWithOcr("Ai.Intvra couldn't read the active window's text.");
  }
}

export async function prepareScreenshotPayload(
  imageBase64: string,
  screenshotConfiguration: ScreenshotConfig
): Promise<ScreenshotPayloadResult> {
  if (screenshotConfiguration.payloadMode !== "ocr_text") {
    return {
      kind: "image",
      imageBase64,
      notice: "Sent screenshot image.",
    };
  }

  try {
    const result = await invoke<OcrResult>("ocr_extract_text", {
      imageBase64,
      language: "eng",
      preprocess: true,
    });
    const { text, truncated } = truncateCaptureText(
      result.text || "",
      "[OCR text truncated]"
    );

    if (!isUsableText(text, result.confidence)) {
      return {
        kind: "image",
        imageBase64,
        notice: text.trim()
          ? "OCR text was too weak to trust, so Ai.Intvra sent the screenshot image instead."
          : "No readable OCR text was found. Ai.Intvra sent the screenshot image instead.",
      };
    }

    return {
      kind: "ocr_text",
      context: {
        id: createContextId(),
        source: "ocr",
        text,
        confidence: result.confidence,
        durationMs: result.durationMs,
        truncated,
      },
      notice: truncated
        ? "Read screen via OCR (trimmed). Screenshot image was not sent."
        : "Read screen via OCR. Screenshot image was not sent.",
    };
  } catch (error) {
    return {
      kind: "image",
      imageBase64,
      notice: `OCR failed locally. Ai.Intvra sent the screenshot image instead.${
        error instanceof Error ? ` ${error.message}` : ""
      }`,
    };
  }
}
