import { Button } from "@/components";
import {
  Loader2,
  ScanLineIcon,
  SparklesIcon,
  SquareDashedMousePointerIcon,
} from "lucide-react";
import { UseCompletionReturn } from "@/types";
import { MAX_FILES } from "@/config";
import { useApp } from "@/contexts";

export const Screenshot = ({
  screenshotConfiguration,
  attachedFiles,
  isLoading,
  captureScreenshot,
  isScreenshotLoading,
}: UseCompletionReturn) => {
  const { supportsImages, customizable } = useApp();
  const labelsEnabled = customizable.overlayLabels?.isEnabled ?? true;
  const isUltraInstinct = Boolean(screenshotConfiguration.ultraInstinctEnabled);
  const captureMode = isUltraInstinct
    ? "Ai.Intvra Live Read"
    : screenshotConfiguration.enabled
    ? "Screenshot"
    : "Selection";
  const processingMode = screenshotConfiguration.mode;
  const commandLabel = isUltraInstinct
    ? "Live Read"
    : screenshotConfiguration.enabled
    ? "Screen"
    : "Select";

  const isDisabled =
    (!isUltraInstinct && attachedFiles.length >= MAX_FILES) ||
    isLoading ||
    isScreenshotLoading;

  return (
    <Button
      size="icon"
      className={`phantom-icon-button ${labelsEnabled ? `phantom-command-button ${isUltraInstinct ? "is-extra-wide" : "is-wide"}` : ""}`}
      title={
        isUltraInstinct
          ? `Ai.Intvra Live Read (${processingMode}) - reads active-window text without taking a screenshot (Ctrl+Enter)`
          : !supportsImages
          ? `${captureMode} mode (${processingMode}) - current provider may not support image input (Ctrl+Enter)`
          : `${captureMode} mode (${processingMode}) - ${attachedFiles.length}/${MAX_FILES} files (Ctrl+Enter)`
      }
      onClick={captureScreenshot}
      disabled={isDisabled}
    >
      {isScreenshotLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isUltraInstinct ? (
        <SparklesIcon className="h-4 w-4" />
      ) : screenshotConfiguration.enabled ? (
        <ScanLineIcon className="h-4 w-4" />
      ) : (
        <SquareDashedMousePointerIcon className="h-4 w-4" />
      )}
      {labelsEnabled ? (
        <span className="phantom-command-label">{commandLabel}</span>
      ) : null}
    </Button>
  );
};
