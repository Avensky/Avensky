import { useBrzFocus, setBrzFocus } from "../../vehicles/cockpit/brzFocus";
import { BrzDashboardActions } from "./BrzDashboardActions";
import { memo, useEffect } from "react";
import { HoldButton, TouchStick } from "../../controls/TouchControls";
import { useInputStore } from "../../store/input/inputStore";
import { PlayerFlags } from "../../store/input/protocol/inputMasks";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { bindCockpitTarget, useDriverCockpit } from "../../vehicles/cockpit/cockpitProjection";
import { useCockpitState } from "./useCockpitState";
import { WIPER_MODES } from "./wiperMode";
import { useCockpitView } from "./cockpitView";
import { RadioDial } from "./RadioDial";
import { CenterConsoleDisplay } from "./CenterConsoleDisplay";
import { CockpitAction } from "./CockpitAction";
import "./worldCockpit.css";

// Keep the DOM registration callbacks stable across HUD updates.
const wheelTarget = bindCockpitTarget.bind(null, "wheel");
const lightsTarget = bindCockpitTarget.bind(null, "lights");
const wipersTarget = bindCockpitTarget.bind(null, "wipers");
const cruiseTarget = bindCockpitTarget.bind(null, "cruise");
const instrumentsTarget = bindCockpitTarget.bind(null, "instruments");
const tuneTarget = bindCockpitTarget.bind(null, "tuneDial");
const volumeTarget = bindCockpitTarget.bind(null, "volumeDial");
const consoleTarget = bindCockpitTarget.bind(null, "console");
const racingGaugesTarget = bindCockpitTarget.bind(null, "racingGauges");

/** Accessible controls projected from the actual dashboard. The wheel reuses
 * source-owned steering and release handling; stalks open their existing pages. */
export const WorldCockpitControls = memo(function WorldCockpitControls() {
  const active = useDriverCockpit(s => s.active);
  const wheel = useDriverCockpit(s => s.wheel);
  const instruments = useDriverCockpit(s => s.instruments);
  const stalks = useDriverCockpit(s => s.stalks);
  const focus = useBrzFocus();
  const hasConsole = useDriverCockpit(s => s.console);
  const targets = useDriverCockpit(s => s.targets);
  const centerConsole = useCockpitView(s => s.centerConsole);
  const page = useUIStore(s => s.overlay === "cockpit" ? s.cockpitTab : null);
  const groups = usePreferencesStore(s => s.hudGroups);
  const state = useCockpitState();
  useEffect(() => {
    // A small physical screen opens the full page. Its explicit selection also
    // selects the native page, so every device can change the screen content.
    const consoleTab = page === "navigation" ? "nav" : page === "radio" ? "radio" :
      page === "vehicle" || page === "drive" ? "car" : null;
    if (active && hasConsole && consoleTab && consoleTab !== useCockpitView.getState().consoleTab)
      useCockpitView.setState({ consoleTab });
  }, [active, hasConsole, page]);
  if (!active) return null;
  const settings = () => useUIStore.getState().openCockpit("brightness");
  const gauges = focus.cluster && groups.gauges;
  const stereo = focus.console && centerConsole;
  return <section className="world-cockpit-controls" aria-label="Controls on the dashboard" data-driving-controls>
    {groups.wheel && wheel && targets.wheel && <div ref={wheelTarget} className="world-cockpit-target world-cockpit-wheel">
      <TouchStick axis="steer" wheel>
        <HoldButton className="world-cockpit-horn" aria-label="Horn"
          onHold={held => useInputStore.getState().setHeldPlayerFlag("touch-actions", PlayerFlags.HONK, held)} />
      </TouchStick>
    </div>}
    {groups.stalks && stalks && <>
      {targets.lights && <div ref={lightsTarget} className="world-cockpit-target"><CockpitAction aria-label="Open light and turn-signal stalk controls"
        onActivate={() => useUIStore.getState().openCockpit("lights")} /></div>}
      {targets.wipers && <div ref={wipersTarget} className="world-cockpit-target"><CockpitAction
        aria-label={`Open wiper stalk controls, ${WIPER_MODES[state.confirmed.wipers]}`}
        onActivate={() => useUIStore.getState().openCockpit("wipers")} /></div>}
      {targets.cruise && <div ref={cruiseTarget} className="world-cockpit-target"><CockpitAction aria-label="Open cruise-control stalk controls"
        onActivate={() => useUIStore.getState().openCockpit("cruise")} /></div>}
    </>}
    {groups.gauges && instruments && targets.instruments && <div ref={instrumentsTarget} className="world-cockpit-target world-cockpit-instruments">
      {gauges ? <CockpitAction
        aria-label={focus.target === "cluster" ? "Return to driving view" : "Zoom in on dashboard instruments"}
        aria-description="Tap to zoom · Hold for instrument settings"
        onActivate={() => setBrzFocus(focus.target === "cluster" ? null : "cluster")}
        onActivateHeld={settings} />
        : <CockpitAction aria-label="Open instrument and center console settings" onActivate={settings} />}
    </div>}
    {centerConsole && hasConsole && targets.tuneDial && <div ref={tuneTarget} className="world-cockpit-target">
      <RadioDial kind="track" native />
    </div>}
    {centerConsole && hasConsole && targets.volumeDial && <div ref={volumeTarget} className="world-cockpit-target">
      <RadioDial kind="volume" native />
    </div>}
    {centerConsole && hasConsole && targets.console && <div ref={consoleTarget} className="world-cockpit-target world-cockpit-console">
      <CenterConsoleDisplay />
    </div>}
    {groups.gauges && targets.racingGauges && <div ref={racingGaugesTarget} className="world-cockpit-target world-cockpit-instruments">
      <CockpitAction aria-label="Open vehicle health and racing gauge readings"
        onActivate={() => useUIStore.getState().openCockpit("vehicle")} />
    </div>}
    <BrzDashboardActions />
    {focus.target && <div className="brz-focus-strip" role="group" aria-label="Driver camera">
      <CockpitAction onActivate={() => setBrzFocus(null)} aria-description="Return to driving view (Esc)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21 8 3m13 18L16 3M12 4v3m0 4v3m0 4v3" /></svg>
        Road
      </CockpitAction>
      {gauges && <CockpitAction aria-pressed={focus.target === "cluster"} onActivate={() => setBrzFocus("cluster")}
        onActivateHeld={settings} aria-description="Hold for instrument settings">Gauges</CockpitAction>}
      {stereo && <CockpitAction aria-pressed={focus.target === "console"} onActivate={() => setBrzFocus("console")}>
        Console
      </CockpitAction>}
    </div>}
  </section>;
});
