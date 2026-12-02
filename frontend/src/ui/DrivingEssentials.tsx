import { useLayoutEffect, useRef } from "react";
import { useCombatStore } from "../combat/combatStore";
import { ControlGlyph } from "../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { canCycleDrivingCamera, cycleDrivingCamera, drivingCameraLabel } from "../controls/drivingCamera";
import { usePerformanceOverlayStore } from "../performance/performanceOverlayStore";
import { useUIStore } from "../store/menus/uiStore";
import { usePreferencesStore } from "../store/preferences/preferencesStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import { useTextKeyboardStore } from "../store/text/keyboardStore";
import { layoutDrivingEssentials } from "./drivingEssentialsLayout";
import { TacticalLauncher } from "./Tactical/TacticalWheel";
import { DrivingHintDismiss } from "./DrivingHintDismiss";
import "./drivingEssentials.css";

const keyLabel = (code: string) => code === "Space" ? "Space" : code.replace(/^Key|^Digit/, "");

/** Gameplay essentials stay discoverable when optional cockpit widgets are hidden. */
export function DrivingEssentials() {
  const device = useMenuInputDevice();
  const bindings = usePreferencesStore(state => state.bindings);
  const hints = usePreferencesStore(state => state.drivingHints);
  const camera = useGameStore(state => state.camera);
  const editor = useGameStore(state => state.editor);
  const connected = useConnectionView(state => state.connected);
  const disabledVehicle = useMotionView(state => Boolean(state.getMe()?.health?.defeated || state.snapshot?.match_state?.phase === "ended"));
  const hasVehicle = useMotionView(state => Boolean(state.getMe()));
  const active = useUIStore(state => state.screen === "sandbox" && state.overlay === null && !state.isModeLoading);
  const inspector = usePerformanceOverlayStore(state => state.focused);
  const scoped = useCombatStore(state => state.scope);
  const typing = useTextKeyboardStore(state => Boolean(state.session));
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => root.current ? layoutDrivingEssentials(root.current) : undefined, []);
  const ready = active && connected && hasVehicle && !disabledVehicle && !editor && !inspector && !typing;
  return <section ref={root} className="driving-essentials" data-driving-controls aria-label="Driving controls" data-input-device={device}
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
      <TacticalLauncher subtitle="Get out · Comms" />
    </div>
    {device !== "touch" && hints && <div className="driving-brake-hints">
      <div className="driving-brake-hints-copy">
      <span><ControlGlyph controller="LT" keyboard={keyLabel(bindings.brake)} />Service brake</span>
      <span><ControlGlyph controller="B" keyboard={keyLabel(bindings.handbrake)} />E-brake · hold</span>
      </div>
      <DrivingHintDismiss />
    </div>}
  </section>;
}
