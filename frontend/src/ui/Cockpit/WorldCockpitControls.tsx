import { memo } from "react";
import { HoldButton, TouchStick } from "../../controls/TouchControls";
import { useInputStore } from "../../store/input/inputStore";
import { PlayerFlags } from "../../store/input/protocol/inputMasks";
import { useUIStore } from "../../store/menus/uiStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { bindCockpitTarget, useDriverCockpit } from "../../vehicles/cockpit/cockpitProjection";
import { useCockpitState } from "./useCockpitState";
import { WIPER_MODES } from "./wiperMode";
import { useCockpitView } from "./cockpitView";
import { CenterConsoleDisplay } from "./CenterConsoleDisplay";
import "./worldCockpit.css";

// Keep the DOM registration callbacks stable across HUD updates.
const wheelTarget = bindCockpitTarget.bind(null, "wheel");
const lightsTarget = bindCockpitTarget.bind(null, "lights");
const wipersTarget = bindCockpitTarget.bind(null, "wipers");
const cruiseTarget = bindCockpitTarget.bind(null, "cruise");
const instrumentsTarget = bindCockpitTarget.bind(null, "instruments");
const consoleTarget = bindCockpitTarget.bind(null, "console");
const racingGaugesTarget = bindCockpitTarget.bind(null, "racingGauges");

/** Accessible controls projected from the actual dashboard. The wheel reuses
 * source-owned steering and release handling; stalks open their existing pages. */
export const WorldCockpitControls = memo(function WorldCockpitControls() {
  const active = useDriverCockpit(s => s.active);
  const wheel = useDriverCockpit(s => s.wheel);
  const stalks = useDriverCockpit(s => s.stalks);
  const consoleVisible = useDriverCockpit(s => s.console);
  const centerConsole = useCockpitView(s => s.centerConsole);
  const groups = usePreferencesStore(s => s.hudGroups);
  const state = useCockpitState();
  if (!active) return null;
  return <section className="world-cockpit-controls" aria-label="Controls on the dashboard" data-driving-controls>
    {groups.wheel && wheel && <div ref={wheelTarget} className="world-cockpit-target world-cockpit-wheel">
      <TouchStick axis="steer" wheel>
        <HoldButton className="world-cockpit-horn" aria-label="Horn" title="Hold the wheel hub to sound the horn"
          onHold={held => useInputStore.getState().setHeldPlayerFlag("touch-actions", PlayerFlags.HONK, held)}>
          <span aria-hidden="true">HORN</span>
        </HoldButton>
      </TouchStick>
    </div>}
    {groups.stalks && stalks && <>
      <div ref={lightsTarget} className="world-cockpit-target"><button type="button" title="Light and turn-signal stalk" aria-label="Open light and turn-signal stalk controls"
        onClick={() => useUIStore.getState().openCockpit("lights")}><img src="/images/headlights2.svg" alt="" /></button></div>
      <div ref={wipersTarget} className="world-cockpit-target"><button type="button" title={`Wiper stalk · ${WIPER_MODES[state.confirmed.wipers]}`}
        aria-label={`Open wiper stalk controls, ${WIPER_MODES[state.confirmed.wipers]}`}
        onClick={() => useUIStore.getState().openCockpit("wipers")}><img src="/images/windshield-wiper.svg" alt="" /></button></div>
      <div ref={cruiseTarget} className="world-cockpit-target"><button type="button" title="Cruise-control stalk" aria-label="Open cruise-control stalk controls"
        onClick={() => useUIStore.getState().openCockpit("cruise")}><img src="/images/cruise-control.svg" alt="" /></button></div>
    </>}
    {groups.gauges && <div ref={instrumentsTarget} className="world-cockpit-target world-cockpit-instruments">
      <button type="button" aria-label="Open instrument and center console settings" title="Instrument and center console settings"
        onClick={() => useUIStore.getState().openCockpit("brightness")}><span aria-hidden="true">INSTRUMENTS</span></button>
    </div>}
    {centerConsole && consoleVisible && <div ref={consoleTarget} className="world-cockpit-target world-cockpit-console">
      <CenterConsoleDisplay />
    </div>}
    {groups.gauges && <div ref={racingGaugesTarget} className="world-cockpit-target world-cockpit-instruments">
      <button type="button" aria-label="Open car condition and racing gauge readings" title="Car condition and racing gauge readings"
        onClick={() => useUIStore.getState().openCockpit("vehicle")}><span aria-hidden="true">CAR</span></button>
    </div>}
  </section>;
});
