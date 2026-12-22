import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type UpdateState =
  | "idle"
  | "checking"
  | "available"
  | "not-available"
  | "downloading"
  | "downloaded"
  | "error"
  | "unsupported";

export interface UpdateStatus {
  state: UpdateState;
  /** True when the last check came from the user, not the background timer. */
  manual?: boolean;
  version?: string | null;
  currentVersion?: string;
  releaseNotes?: string | null;
  percent?: number | null;
  error?: string | null;
  /** Why updates are unsupported: "dev" or "portable". */
  reason?: string | null;
}

// Back-compat shape for older callers that expected a Tauri-style Update.
export type Update = {
  version: string;
  date?: string;
  body?: string;
  downloadAndInstall: (onProgress?: (event: any) => void) => Promise<void>;
};

export async function checkForUpdates(): Promise<UpdateStatus> {
  return invoke<UpdateStatus>("check_for_updates");
}

export async function downloadUpdate(): Promise<UpdateStatus> {
  return invoke<UpdateStatus>("download_update");
}

export async function installUpdate(): Promise<UpdateStatus> {
  return invoke<UpdateStatus>("install_update");
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  return invoke<UpdateStatus>("get_update_status");
}

export async function onUpdateStatus(
  handler: (status: UpdateStatus) => void
): Promise<() => void> {
  return listen<UpdateStatus>("update-status", (event) => {
    handler(event.payload);
  });
}

/** Legacy helper: returns an Update only when one is available. */
export async function check(): Promise<Update | null> {
  const status = await checkForUpdates();
  if (status.state !== "available" || !status.version) return null;
  return {
    version: status.version,
    body: status.releaseNotes ?? undefined,
    downloadAndInstall: async () => {
      await downloadUpdate();
      await installUpdate();
    },
  };
}
