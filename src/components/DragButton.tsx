import { useEffect } from "react";
import { GripIcon } from "lucide-react";
import { Button } from "@/components";
import { useWindowResize } from "@/hooks";
import { useApp } from "@/contexts";

export const DragButton = () => {
  const { resizeWindow } = useWindowResize();
  const { customizable } = useApp();
  const labelsEnabled = customizable.overlayLabels?.isEnabled ?? true;

  useEffect(() => {
    resizeWindow(false);
  }, [resizeWindow]);

  return (
    <Button
      variant="ghost"
      size="icon"
      className={`phantom-icon-button ${labelsEnabled ? "phantom-command-button is-icon-only" : ""}`}
      data-tauri-drag-region={true}
      title="Move overlay"
    >
      <GripIcon className="h-4 w-4" />
    </Button>
  );
};
