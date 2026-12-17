import { memo, type CSSProperties } from "react";
import { rateSong, useRadioStore } from "../../store/radio/radioStore";
import { useSocialStore } from "../../store/social/socialStore";
import { canDrive } from "../../controls/inputRouting";
import { useUIStore, type CockpitTab } from "../../store/menus/uiStore";
import { setBrzFocus, useBrzFocus } from "../../vehicles/cockpit/brzFocus";
import { useDriverCockpit } from "../../vehicles/cockpit/cockpitProjection";
import { NATIVE_CONSOLE_REGIONS } from "../../vehicles/cockpit/nativeConsole";
import { useCockpitView, type CenterConsoleTab } from "./cockpitView";
import { CockpitAction } from "./CockpitAction";

const tabs: { id: CenterConsoleTab; label: string; page: CockpitTab }[] = [
  { id: "nav", label: "navigation", page: "navigation" },
  { id: "radio", label: "radio", page: "radio" },
  { id: "car", label: "car controls", page: "vehicle" },
];
const open = (page: CockpitTab) => {
  const ui = useUIStore.getState();
  if (ui.overlay !== null) return;
  if (page === "navigation") ui.setOverlay("phone", "map");
  else ui.openCockpit(page);
};
const regionStyle = ({ x, y, width, height }: { x: number; y: number; width: number; height: number }): CSSProperties => ({
  left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%`,
});

function RadioActions() {
  const id = useRadioStore(s => s.powered && s.credits?.id);
  const mine = useSocialStore(s => id && s.view?.radio_ratings?.[id]?.mine);
  if (!id) return null;
  return <>
    <CockpitAction aria-label="Heart song" aria-pressed={mine === 1}
      style={regionStyle(NATIVE_CONSOLE_REGIONS.heart)} onActivate={() => void rateSong(1)} />
    <CockpitAction aria-label="Dislike song" aria-pressed={mine === -1}
      style={regionStyle(NATIVE_CONSOLE_REGIONS.dislike)} onActivate={() => void rateSong(-1)} />
  </>;
}

/** This layer contains no rendered instruments or screen artwork. Its invisible
 * regions follow the native screen's four measured corners. The 3D material
 * owns NAV/RADIO/CAR drawing and the selected page's live readings. */
export const CenterConsoleDisplay = memo(function CenterConsoleDisplay() {
  const tab = useCockpitView(s => s.consoleTab);
  const zoom = useBrzFocus(s => s.console && s.target !== "console");
  const detailed = useDriverCockpit(s => s.consoleReadout);
  const current = tabs.find(item => item.id === tab) ?? tabs[0];
  return <div className="native-console-controls" onKeyDown={event => {
      if (!canDrive()) return;
      const index = tabs.findIndex(item => item.id === tab);
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
        event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "ArrowRight" ? (index + 1) % tabs.length : -1;
      if (next < 0) return;
      event.preventDefault(); event.stopPropagation();
      useCockpitView.setState({ consoleTab: tabs[next].id });
    }}>
    <CockpitAction className="native-console-readout-action" aria-label={zoom ? "Zoom in on center console" : `Open center console ${current.label}`}
      aria-description={zoom ? `Tap to zoom · Hold for ${current.label}` : `Open ${current.label}`}
      style={regionStyle(NATIVE_CONSOLE_REGIONS.readout)}
      onActivateHeld={zoom ? () => open(current.page) : undefined}
      onActivate={() => zoom ? setBrzFocus("console") : open(current.page)} />
    {detailed && tab === "radio" && <RadioActions />}
  </div>;
});
