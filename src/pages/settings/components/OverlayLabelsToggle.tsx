import { Switch, Label, Header } from "@/components";
import { useApp } from "@/contexts";

interface OverlayLabelsToggleProps {
  className?: string;
}

export const OverlayLabelsToggle = ({ className }: OverlayLabelsToggleProps) => {
  const { customizable, toggleOverlayLabels } = useApp();
  const isEnabled = customizable.overlayLabels?.isEnabled ?? true;

  const handleSwitchChange = async (checked: boolean) => {
    await toggleOverlayLabels(checked);
  };

  return (
    <div id="overlay-labels" className={`phantom-setting-panel space-y-2 ${className}`}>
      <Header
        title="Overlay Command Labels"
        description="Show short names under the overlay command icons"
        isMainTitle
      />
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div>
            <Label className="text-sm font-medium">
              {isEnabled ? "Disable Command Labels" : "Enable Command Labels"}
            </Label>
            <p className="text-xs text-muted-foreground mt-1">
              {isEnabled
                ? "Commands show labels like Voice, Screen, and Hide (default)"
                : "Commands show icons only, for a more compact overlay"}
            </p>
          </div>
        </div>
        <Switch
          checked={isEnabled}
          onCheckedChange={handleSwitchChange}
          title={`Toggle to ${!isEnabled ? "Enabled" : "Disabled"} overlay labels`}
          aria-label={`Toggle to ${isEnabled ? "Enabled" : "Disabled"} overlay labels`}
        />
      </div>
    </div>
  );
};
