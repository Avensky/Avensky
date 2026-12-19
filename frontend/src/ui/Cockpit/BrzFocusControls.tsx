import { useBrzFocus, setBrzFocus } from "../../vehicles/cockpit/brzFocus";
import { useNavigationStore } from "../../store/world/navigationStore";
import { CommsLauncher } from "../Tactical/TacticalWheel";
import { DrivingExitControl } from "../DrivingExitControl";
import { useCockpitView } from "./cockpitView";
import { CockpitAction } from "./CockpitAction";

function MapTools() {
  const range = useCockpitView(s => s.mapRange);
  const routed = useNavigationStore(s => !!s.destination);
  return <div className="brz-map-tools" role="group" aria-label="Navigation range">
    <CockpitAction aria-label="Show more roads" disabled={range === 960}
      onActivate={() => useCockpitView.setState({ mapRange: range === 240 ? 480 : 960 })}>−</CockpitAction>
    <output>{range} m</output>
    <CockpitAction aria-label="Zoom in on roads" disabled={range === 240}
      onActivate={() => useCockpitView.setState({ mapRange: range === 960 ? 480 : 240 })}>+</CockpitAction>
    {routed && <CockpitAction onActivate={() => useNavigationStore.getState().setDestination(null)}>Clear route</CockpitAction>}
  </div>;
}

export function BrzFocusControls({ gauges, settings }: { gauges: boolean; settings: () => void }) {
  const focus = useBrzFocus();
  if (!focus.target) return null;
  return <>
    <div className="brz-focus-strip" role="group" aria-label="Driver camera">
      <CockpitAction onActivate={() => setBrzFocus(null)} aria-description="Return to driving view (Esc)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 5-7 7 7 7M3 12h17"/></svg>
        Back
      </CockpitAction>
      {gauges && <CockpitAction aria-pressed={focus.target === "cluster"} onActivate={() => setBrzFocus("cluster")}
        onActivateHeld={settings} aria-description="Hold for instrument settings">Gauges</CockpitAction>}
      {focus.pods && <CockpitAction aria-pressed={focus.target === "pods"} onActivate={() => setBrzFocus("pods")}>Pods</CockpitAction>}
      {focus.map && <CockpitAction aria-pressed={focus.target === "map"} onActivate={() => setBrzFocus("map")}>Map</CockpitAction>}
      {focus.switches && <CockpitAction aria-pressed={focus.target === "switches"}
        onActivate={() => setBrzFocus("switches")} aria-description="Ignition, assists, exit and comms">Keys</CockpitAction>}
      {focus.console && <CockpitAction aria-pressed={focus.target === "console"} onActivate={() => { useCockpitView.setState({ consoleTab:"radio" }); setBrzFocus("console"); }}>
        Console
      </CockpitAction>}
    </div>
    {focus.target === "map" && <MapTools />}
    {focus.target === "switches" && <div className="brz-cabin-actions"><DrivingExitControl /><CommsLauncher /></div>}
  </>;
}
