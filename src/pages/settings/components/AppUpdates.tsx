import { useEffect, useState } from "react";
import { Button, Header, Label } from "@/components";
import {
  checkForUpdates,
  downloadUpdate,
  getUpdateStatus,
  installUpdate,
  onUpdateStatus,
  type UpdateStatus,
} from "@/lib/electron/plugin-updater";

interface AppUpdatesProps {
  className?: string;
}

const statusText = (status: UpdateStatus | null): string => {
  if (!status) return "Updates are checked automatically after launch.";
  switch (status.state) {
    case "checking":
      return "Checking for updates…";
    case "available":
      return `Version ${status.version ?? ""} is available to download.`;
    case "not-available":
      return "You're on the latest version.";
    case "downloading":
      return `Downloading update${status.percent != null ? ` — ${status.percent}%` : "…"}`;
    case "downloaded":
      return `Version ${status.version ?? ""} is downloaded. Restart to install it.`;
    case "unsupported":
      return status.reason === "portable"
        ? "The portable build can't update itself. Download the installer from ai.intvra.com to upgrade."
        : "Updates only work in the installed app, not in a dev run.";
    case "error":
      return status.manual
        ? `Update check failed: ${status.error ?? "unknown error"}`
        : "The last background update check failed. You can check again manually.";
    default:
      return "Updates are checked automatically after launch.";
  }
};

export const AppUpdates = ({ className }: AppUpdatesProps) => {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);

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

  const run = async (action: () => Promise<UpdateStatus>) => {
    setBusy(true);
    try {
      setStatus(await action());
    } catch {
      // Main process reports failures through update status.
    } finally {
      setBusy(false);
    }
  };

  const state = status?.state;
  const isChecking = state === "checking" || busy;
  const isDownloading = state === "downloading";

  return (
    <div id="app-updates" className={`phantom-setting-panel space-y-2 ${className ?? ""}`}>
      <Header
        title="App Updates"
        description="Ai.Intvra checks GitHub Releases for new versions after launch and every 6 hours"
        isMainTitle
      />
      <div className="flex items-center justify-between gap-4">
        <div>
          <Label className="text-sm font-medium">
            Current version{status?.currentVersion ? ` ${status.currentVersion}` : ""}
          </Label>
          <p className="text-xs text-muted-foreground mt-1">{statusText(status)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {state === "available" && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void run(downloadUpdate)}
            >
              Download update
            </Button>
          )}
          {state === "downloaded" && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void run(installUpdate)}
            >
              Restart to install
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={isChecking || isDownloading}
            onClick={() => void run(checkForUpdates)}
          >
            {isChecking ? "Checking…" : "Check for updates"}
          </Button>
        </div>
      </div>
    </div>
  );
};
