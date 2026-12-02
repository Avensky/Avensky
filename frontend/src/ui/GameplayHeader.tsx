import { useCombatStore } from "../combat/combatStore";
import { ControlGlyph } from "../components/controller/ControlGlyph";
import { useMenuInputDevice } from "../components/controller/useMenuInputDevice";
import { MenuIcon } from "../components/menus/MenuIcon";
import { useMenuPressOwner } from "../components/menus/useMenuPressOwner";
import { canCycleDrivingCamera, cycleDrivingCamera, drivingCameraLabel } from "../controls/drivingCamera";
import { usePerformanceOverlayStore } from "../performance/performanceOverlayStore";
import { useUIStore } from "../store/menus/uiStore";
import { useGameStore } from "../store/presentation/gameStore";
import { useConnectionView, useMotionView } from "../store/session/networkViews";
import { useTextKeyboardStore } from "../store/text/keyboardStore";
import "../game/welcome/welcomeScreen.css";
import "./gameplayHeader.css";

/** The same mirrored corner faces as the garage; this header owns presentation only. */
export function GameplayHeader({ walking }: { walking: boolean }) {
  const pressOwner = useMenuPressOwner(".gameplay-header");
  const device = useMenuInputDevice();
  const camera = useGameStore(state => state.camera);
  const editor = useGameStore(state => state.editor);
  const connected = useConnectionView(state => state.connected);
  const available = useMotionView(state => Boolean(state.getMe()) && !state.getMe()?.health?.defeated && state.snapshot?.match_state?.phase !== "ended");
  const active = useUIStore(state => state.screen === "sandbox" && state.overlay === null && !state.isModeLoading);
  const inspector = usePerformanceOverlayStore(state => state.focused);
  const scoped = useCombatStore(state => state.scope);
  const typing = useTextKeyboardStore(state => Boolean(state.session));
  const ready = active && !inspector && !typing && !editor;
  return <header {...pressOwner} className="gameplay-header angled-tab-header" data-input-device={device}
    data-driving-controls inert={inspector} onPointerDown={event => {
      // Camera switching must leave held driving inputs intact and must not
      // leave Space focused on a HUD button after a pointer activation.
      event.preventDefault(); event.stopPropagation();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && event.currentTarget.contains(focused)) focused.blur();
    }} onClick={event => event.stopPropagation()}>
    <nav className="garage-entry-actions" aria-label={walking ? "World settings" : "Camera and settings"}>
      {!walking && <button type="button" className="garage-entry-action joined-header-action driving-camera-action"
        disabled={!ready || !connected || !available || scoped || !canCycleDrivingCamera()} onClick={cycleDrivingCamera}
        aria-label={`Change camera. Current view: ${drivingCameraLabel(camera)}`} title={`Camera · ${drivingCameraLabel(camera)}`} aria-keyshortcuts="C F6">
        <MenuIcon name="display" /><span className="gameplay-camera-label">{drivingCameraLabel(camera)}</span>
        {device !== "touch" && <span className="gameplay-camera-key"><ControlGlyph controller="VIEW" keyboard="C" /></span>}
      </button>}
      <button type="button" className="garage-entry-action joined-header-action touch-pause-button" disabled={!ready}
        aria-label="Pause menu" aria-keyshortcuts="Escape" title="Settings · Pause menu"
        onClick={() => useUIStore.getState().openPause()}><MenuIcon name="settings" /></button>
    </nav>
  </header>;
}
