import { useEffect, useState } from "react";
import { DownloadIcon, RefreshCwIcon, XIcon } from "lucide-react";
import {
  downloadUpdate,
  getUpdateStatus,
  installUpdate,
  onUpdateStatus,
  type UpdateStatus,
} from "@/lib/electron/plugin-updater";

/**
 * Compact update prompt inside the overlay command strip.
 * Hidden unless an update is available, downloading, or ready to install.
 * Background check errors never surface here; only manual-check errors do
 * (and those live in Settings, not the overlay).
 */
export const Updater = ({
  placement = "overlay",
}: {
  placement?: "overlay" | "dashboard";
}) => {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(
    null
  );

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let mounted = true;
    getUpdateStatus()
      .then((initial) => {
        if (mounted) setStatus(initial);
      })
      .catch(() => undefined);
    onUpdateStatus((next) => setStatus(next)).then((fn) => {
      unlisten = fn;
    });
    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

  if (!status) return null;
  const { state, version, percent } = status;
  if (state !== "available" && state !== "downloading" && state !== "downloaded") {
    return null;
  }
  // Dismissing snoozes the prompt for this version until restart or a
  // newer version appears; a finished download always re-prompts.
  if (state === "available" && version && version === dismissedVersion) {
    return null;
  }

  return (
    <div
      className={`phantom-update-banner${placement === "dashboard" ? " phantom-update-banner-dashboard" : ""}`}
      role="status"
    >
      <span className="phantom-update-banner-text">
        {state === "available" && `Update ${version ?? ""} available`}
        {state === "downloading" &&
          `Downloading update${percent != null ? ` ${percent}%` : "…"}`}
        {state === "downloaded" && `Update ${version ?? ""} ready`}
      </span>
      {state === "available" && (
        <button
          type="button"
          className="phantom-update-banner-action"
          title="Download the update in the background"
          onClick={() => void downloadUpdate().catch(() => undefined)}
        >
          <DownloadIcon className="h-3.5 w-3.5" />
          Download
        </button>
      )}
      {state === "downloaded" && (
        <button
          type="button"
          className="phantom-update-banner-action"
          title="Restart Ai.Intvra to finish installing the update"
          onClick={() => void installUpdate().catch(() => undefined)}
        >
          <RefreshCwIcon className="h-3.5 w-3.5" />
          Restart to install
        </button>
      )}
      {state === "available" && (
        <button
          type="button"
          className="phantom-update-banner-dismiss"
          title="Dismiss until the next check"
          aria-label="Dismiss update prompt"
          onClick={() => setDismissedVersion(version ?? "unknown")}
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
