import {
  Button,
  CustomCursor,
  DragButton,
  Updater,
} from "@/components";
import { SystemAudio, Completion } from "./components";
import { useApp, useOverlayScale } from "@/hooks";
import { useApp as useAppContext } from "@/contexts";
import {
  BrainCircuitIcon,
  ChevronUpIcon,
  EyeOffIcon,
  MinusIcon,
  PanelsTopLeftIcon,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ErrorBoundary } from "react-error-boundary";
import { ErrorLayout } from "@/layouts";
import { getPlatform } from "@/lib";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

const App = () => {
  const { isHidden, systemAudio } = useApp();
  const { metrics: overlayMetrics } = useOverlayScale();
  const { customizable } = useAppContext();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const platform = getPlatform();
  const labelsEnabled = customizable.overlayLabels?.isEnabled ?? true;
  const isSystemAudioThinking = Boolean(
    systemAudio?.isProcessing || systemAudio?.isAIProcessing
  );

  // Keep the main process and renderer in sync when a shortcut expands the
  // overlay from its collapsed pill.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<boolean>("overlay-collapsed-changed", (event) => {
      setIsCollapsed(Boolean(event.payload));
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (isCollapsed) {
      document.body.setAttribute("data-phantom-overlay-collapsed", "true");
    } else {
      document.body.removeAttribute("data-phantom-overlay-collapsed");
    }
    return () => {
      document.body.removeAttribute("data-phantom-overlay-collapsed");
    };
  }, [isCollapsed]);

  const openDashboard = async () => {
    try {
      await invoke("open_dashboard");
    } catch (error) {
      console.error("Failed to open dashboard:", error);
    }
  };

  const setCollapsed = async (collapsed: boolean) => {
    try {
      await invoke("set_overlay_collapsed", { collapsed });
      setIsCollapsed(collapsed);
    } catch (error) {
      console.error("Failed to change overlay collapsed state:", error);
    }
  };

  const hideOverlay = async () => {
    try {
      await invoke("hide_overlay");
    } catch (error) {
      console.error("Failed to hide overlay:", error);
    }
  };

  const commandButtonClass = (extra = "") =>
    `phantom-icon-button ${labelsEnabled ? "phantom-command-button" : ""} ${extra}`;

  return (
    <ErrorBoundary
      fallbackRender={() => {
        return <ErrorLayout isCompact />;
      }}
      resetKeys={["app-error"]}
      onReset={() => {
        console.log("Reset");
      }}
    >
      <div
        className={`phantom-overlay-root ${
          isHidden ? "hidden pointer-events-none" : ""
        }`}
        style={
          {
            "--phantom-overlay-scale": overlayMetrics.scale,
          } as CSSProperties
        }
      >
        {isCollapsed ? (
          <div
            className="phantom-overlay-pill"
            data-tauri-drag-region={true}
            title="Ai.Intvra is collapsed — click the arrow or double-click to expand"
            onDoubleClick={() => setCollapsed(false)}
          >
            <BrainCircuitIcon className="h-4 w-4" />
            <span className="phantom-overlay-pill-label">Ai.Intvra</span>
            <Button
              size="icon"
              variant="ghost"
              className="phantom-overlay-pill-expand"
              title="Expand overlay"
              data-tauri-no-drag-region={true}
              onClick={() => setCollapsed(false)}
            >
              <ChevronUpIcon className="h-4 w-4" />
            </Button>
          </div>
        ) : null}

        {/* Completion and SystemAudio stay mounted while collapsed so
            conversation and audio state are not lost. */}
        <div className={isCollapsed ? "hidden" : "contents"}>
          <div
            className={`phantom-overlay-shell ${
              isSystemAudioThinking ? "is-thinking" : ""
            }`}
          >
            <DragButton />

            <div className="phantom-command-strip">
              <Completion isHidden={isHidden} />
              <SystemAudio {...systemAudio} />
              <Button
                size="icon"
                variant="ghost"
                className={commandButtonClass(labelsEnabled ? "is-extra-wide" : "")}
                title="Open dashboard"
                onClick={openDashboard}
              >
                <PanelsTopLeftIcon className="h-4 w-4" />
                {labelsEnabled ? (
                  <span className="phantom-command-label">Dashboard</span>
                ) : null}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={commandButtonClass(labelsEnabled ? "is-extra-wide" : "")}
                title="Collapse overlay to a small pill"
                onClick={() => setCollapsed(true)}
              >
                <MinusIcon className="h-4 w-4" />
                {labelsEnabled ? (
                  <span className="phantom-command-label">Collapse</span>
                ) : null}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={commandButtonClass()}
                title="Hide overlay (Ctrl+\)"
                onClick={hideOverlay}
              >
                <EyeOffIcon className="h-4 w-4" />
                {labelsEnabled ? (
                  <span className="phantom-command-label">Hide</span>
                ) : null}
              </Button>
            </div>

            <Updater />
          </div>
        </div>
        {customizable.cursor.type === "invisible" && platform !== "linux" ? (
          <CustomCursor />
        ) : null}
      </div>
    </ErrorBoundary>
  );
};

export default App;
