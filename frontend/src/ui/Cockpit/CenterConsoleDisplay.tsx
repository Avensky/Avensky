import { memo, type CSSProperties } from "react";
import { rateSong, useRadioStore } from "../../store/radio/radioStore";
import { useSocialStore } from "../../store/social/socialStore";
import { canDrive } from "../../controls/inputRouting";
import { useUIStore, type CockpitTab } from "../../store/menus/uiStore";
import { setBrzFocus, useBrzFocus } from "../../vehicles/cockpit/brzFocus";
import { useMapTelemetryStore } from "../../store/telemetry/mapTelemetry";
import { useNavigationStore } from "../../store/world/navigationStore";
import { useWorldStore } from "../../store/world/worldStore";
import { nativeMapDestination, nextNativeMapRange } from "../../vehicles/cockpit/brzMapRange";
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
  const focus = useBrzFocus();
  const saved = useCockpitView(s => s.consoleTab);
  const expanded = focus.target === "map";
  const tab = expanded ? "nav" : saved;
  const map = focus.map && tab === "nav";
  const zoom = focus.console && focus.target !== "console" && !expanded;
  const detailed = useDriverCockpit(s => s.consoleReadout);
  const current = tabs.find(item => item.id === tab) ?? tabs[0];
  return <div className="native-console-controls" onKeyDown={event => {
      if (!canDrive()) return;
      const index = tabs.findIndex(item => item.id === tab);
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
        event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "ArrowRight" ? (index + 1) % tabs.length : -1;
      if (next < 0) return;
      event.preventDefault(); event.stopPropagation();
      if (expanded) setBrzFocus("console");
      useCockpitView.setState({ consoleTab: tabs[next].id });
    }}>
    <CockpitAction className="native-console-readout-action"
      aria-label={expanded ? "Set destination on dashboard map" : map ? "Expand dashboard map" :
        zoom ? "Zoom in on center console" : `Open center console ${current.label}`}
      aria-description={expanded ? "Tap a road to navigate · Hold for route planning" :
        zoom ? `Tap to zoom · Hold for ${current.label}` : `Open ${current.label}`}
      style={regionStyle(NATIVE_CONSOLE_REGIONS.readout)}
      onActivateHeld={map || zoom ? () => open(current.page) : undefined}
      onActivateAt={expanded ? (u, v) => {
        if (!useWorldStore.getState().map || useBrzFocus.getState().target !== "map") return;
        const point = nativeMapDestination(u, v, useCockpitView.getState().mapRange, useMapTelemetryStore.getState());
        if (point) useNavigationStore.getState().setDestination(point);
      } : undefined}
      onActivate={() => {
        if (expanded) useCockpitView.setState(s => ({ mapRange: nextNativeMapRange(s.mapRange) }));
        else if (map) setBrzFocus("map");
        else if (zoom) setBrzFocus("console");
        else open(current.page);
      }} />
    {detailed && tab === "radio" && <RadioActions />}
  </div>;
});
