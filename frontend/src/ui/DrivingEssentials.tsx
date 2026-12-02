import { useId, useLayoutEffect, useRef, useState } from "react";
import { useCombatStore } from "../combat/combatStore";
import { ControlGlyph } from "../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { canCycleDrivingCamera, cycleDrivingCamera, drivingCameraLabel } from "../controls/drivingCamera";
import { interactInHub } from "../game/hub/hubControls";
import { hubEnabled, useHubStore } from "../game/hub/hubStore";
import { usePerformanceOverlayStore } from "../performance/performanceOverlayStore";
import { useUIStore } from "../store/menus/uiStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import { useTextKeyboardStore } from "../store/text/keyboardStore";
import { layoutDrivingEssentials } from "./drivingEssentialsLayout";
import "./drivingEssentials.css";

const keyLabel = (code: string) => code === "Space" ? "Space" : code.replace(/^Key|^Digit/, "");

/** Gameplay essentials stay discoverable when optional cockpit widgets are hidden. */
export function DrivingEssentials({ canExit }: { canExit: boolean }) {
  const device = useMenuInputDevice();
  const bindings = usePreferencesStore(state => state.bindings);
  const camera = useGameStore(state => state.camera);
  const editor = useGameStore(state => state.editor);
  const connected = useConnectionView(state => state.connected);
  const room = useConnectionView(state => state.room_id);
  const vehicle = useMotionView(state => state.getMe()?.vehicle_id);
  const moving = useMotionView(state => Math.abs(state.getMe()?.speed ?? 0) > 1);
  const disabledVehicle = useMotionView(state => Boolean(state.getMe()?.health?.defeated || state.snapshot?.match_state?.phase === "ended"));
  const hasVehicle = useMotionView(state => Boolean(state.getMe()));
  const hubWorld = useHubStore(state => state.world);
  const pending = useHubStore(state => state.pending !== null);
  const active = useUIStore(state => state.screen === "sandbox" && state.overlay === null && !state.isModeLoading);
  const inspector = usePerformanceOverlayStore(state => state.focused);
  const scoped = useCombatStore(state => state.scope);
  const typing = useTextKeyboardStore(state => Boolean(state.session));
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLElement>(null);
  const helpId = useId();
  useLayoutEffect(() => root.current ? layoutDrivingEssentials(root.current) : undefined, []);
  const ready = active && connected && hasVehicle && !disabledVehicle && !editor && !inspector && !typing;
  const exitReason = !connected || !hasVehicle ? "Waiting for your car"
    : !hubEnabled || hubWorld === null || hubWorld !== room ? "On foot unavailable in this world"
    : !canExit || !vehicle ? "On foot unavailable for this vehicle"
    : moving ? "Stop to get out"
    : !ready ? "Get out unavailable right now" : null;
  const controller = device === "controller";
  return <section ref={root} className="driving-essentials" data-driving-controls aria-label="Driving controls" data-input-device={device} data-expanded={expanded}
    onPointerDownCapture={event => {
      if (!(event.target as Element).closest("button")) return;
      // A mouse/touch click must not leave Space focused on a button while driving.
      event.preventDefault();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && event.currentTarget.contains(focused)) focused.blur();
    }} onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <div className="driving-essential-actions">
      <button type="button" className="driving-camera-action" disabled={!ready || scoped || !canCycleDrivingCamera()} onClick={cycleDrivingCamera}
        aria-label={`Change camera. Current view: ${drivingCameraLabel(camera)}`}>
        <ControlGlyph controller="VIEW" keyboard="C" />
        <span>Camera<small>{drivingCameraLabel(camera)}</small></span>
      </button>
      <button type="button" className="driving-exit-action" disabled={Boolean(exitReason) || pending} onClick={interactInHub}
        aria-label={exitReason ? `Get out. ${exitReason}` : "Get out"}>
        <ControlGlyph controller="Y" keyboard="F" />
        <span>{pending ? "Getting out…" : "Get out"}{exitReason && <small>{moving && canExit ? "Stop first" : "Unavailable"}</small>}</span>
      </button>
      <button type="button" className="driving-help-action" aria-expanded={expanded} aria-controls={helpId} onClick={() => setExpanded(value => !value)}>
        Controls <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
    </div>
    {device !== "touch" && <div className="driving-brake-hints">
      <span><ControlGlyph controller="LT" keyboard={keyLabel(bindings.brake)} />Service brake</span>
      <span><ControlGlyph controller="B" keyboard={keyLabel(bindings.handbrake)} />E-brake · hold</span>
    </div>}
    <p className="driving-exit-reason">{exitReason ?? "Get out on clear, level ground."}</p>
    {expanded && <div className="driving-controls-help" id={helpId}>
      <div className="driving-help-header">
        <button type="button" onClick={() => useUIStore.getState().openSettings(controller ? "controller" : device === "touch" ? "hud" : "keyboard")}>All controls</button>
        <small>Scroll for details ↓</small>
      </div>
      <p>{device === "touch" ? "Hold the brake pedal for the service brake." : controller
        ? "RT accelerates; left stick steers. LT is the service brake. In automatic D, stop and release RT to reverse with LT."
        : `${keyLabel(bindings.forward)} accelerates; ${keyLabel(bindings.reverse)} reverses; ${keyLabel(bindings.left)} / ${keyLabel(bindings.right)} steer. ${keyLabel(bindings.brake)} is the service brake.`}</p>
      {device !== "touch" && <p><strong>E-brake:</strong> hold {controller ? "B" : keyLabel(bindings.handbrake)}; release to let it go.</p>}
      <p><strong>Parking lever:</strong> quick tap from released gives an e-brake pulse. Hold to increase and latch parking pressure. Tap the latched lever or its metal tip to release.</p>
      <p>{controller ? "On foot: left stick moves; press it to run. Right stick looks; A jumps; Y gets in or interacts."
        : device === "touch" ? "On foot: use the move stick, Jump and the nearby action."
        : "On foot: WASD moves; Shift runs; Space jumps; F gets in or interacts. C or F6 changes the camera while driving."}</p>
    </div>}
  </section>;
}
