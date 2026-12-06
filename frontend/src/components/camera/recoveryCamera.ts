import { create } from "zustand";
import { useNetworkStore } from "../../store/session/networkStore";
import { useGameStore, type Camera } from "../../store/presentation/gameStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useHubStore } from "../../game/hub/hubStore";
import { useInputStore } from "../../store/input/inputStore";
import { useCombatStore } from "../../combat/combatStore";
import { useTextKeyboardStore } from "../../store/text/keyboardStore";
import { performanceOverlayHasFocus } from "../../performance/performanceOverlayStore";
import { cancelCameraAdjustment, useCameraAdjustmentStore } from "./cameraAdjustment";

type RecoveryCameraSession = {
  playerId: string; world: number; vehicleId: string; career: string; previousView: Camera;
};

/** A temporary camera owner, never a saved vehicle profile or room transition. */
export const useRecoveryCameraStore = create<{
  session: RecoveryCameraSession | null; centerRevision: number; attached: boolean; sinking: boolean;
}>(() => ({ session: null, centerRevision: 0, attached: false, sinking: false }));

/** Frame-local controller intent does not cause React/store updates at 60 Hz. */
export const recoveryOrbitIntent = { yaw: 0, pitch: 0, zoom: 0 };
export function releaseRecoveryOrbitInput() {
  recoveryOrbitIntent.yaw = recoveryOrbitIntent.pitch = recoveryOrbitIntent.zoom = 0;
}
function careerIdentity() {
  const profile = useSocialStore.getState().view?.profile;
  return `${profile?.id ?? ""}:${profile?.active_character_id ?? ""}`;
}
function inRecoveryWorld() {
  const net = useNetworkStore.getState(), ui = useUIStore.getState();
  return net.connected && Boolean(net.playerId) && net.room_id !== null && ui.screen === "sandbox" &&
    !useGameStore.getState().editor && !useHubStore.getState().actors[net.playerId];
}
function sameSession(session: RecoveryCameraSession) {
  const net = useNetworkStore.getState(), me = net.getMe();
  return inRecoveryWorld() && net.playerId === session.playerId && net.room_id === session.world &&
    (!me || (me.vehicle_id === session.vehicleId && me.room_id === session.world)) && careerIdentity() === session.career;
}
export function hasRecoveryCamera() {
  const session = useRecoveryCameraStore.getState().session;
  return Boolean(session && sameSession(session));
}
export function canControlRecoveryCamera() {
  const ui = useUIStore.getState(), me = useNetworkStore.getState().getMe();
  return owners > 0 && hasRecoveryCamera() && me?.health?.defeated === true &&
    useNetworkStore.getState().snapshot?.match_state?.phase !== "ended" && ui.overlay === null &&
    !ui.isModeLoading && !useTextKeyboardStore.getState().session && !performanceOverlayHasFocus() &&
    (typeof document === "undefined" || document.visibilityState !== "hidden");
}
export function setRecoveryOrbitInput(yaw: number, pitch: number, zoom: number) {
  if (!canControlRecoveryCamera()) { releaseRecoveryOrbitInput(); return; }
  const axis = (value: number) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  recoveryOrbitIntent.yaw = axis(yaw); recoveryOrbitIntent.pitch = axis(pitch); recoveryOrbitIntent.zoom = axis(zoom);
}
export function recenterRecoveryCamera() {
  if (!canControlRecoveryCamera()) return false;
  releaseRecoveryOrbitInput();
  useRecoveryCameraStore.setState(state => ({ centerRevision: state.centerRevision + 1 }));
  return true;
}

let owners = 0, stop: (() => void) | undefined;
/** Mounted with the world camera. StrictMode may detach/re-attach its effect;
 * retain the small in-memory return view until a real session decision occurs. */
export function watchRecoveryCamera(commitRestoredView: (update: () => void) => void = update => update()) {
  if (++owners === 1) {
    let reconciling = false;
    const reconcile = () => {
      if (reconciling) return;
      reconciling = true;
      try {
        let session = useRecoveryCameraStore.getState().session;
        if (session && !sameSession(session)) {
          releaseRecoveryOrbitInput(); useRecoveryCameraStore.setState({ session: null, sinking: false }); return;
        }
        if (!inRecoveryWorld()) return;
        const net = useNetworkStore.getState(), me = net.getMe(), ui = useUIStore.getState();
        if (me && me.room_id !== net.room_id) return;
        if (me?.health?.defeated === true) {
          if (!session) {
            // Initial world admission still waits for its completed driver frame.
            if (ui.isModeLoading || !me.vehicle_id) return;
            const adjusting = useCameraAdjustmentStore.getState().session;
            cancelCameraAdjustment();
            if (adjusting && ui.overlay === "cockpit" && ui.cockpitTab === "camera") ui.closeOverlay();
            session = { playerId: net.playerId, world: net.room_id!, vehicleId: me.vehicle_id,
              career: careerIdentity(), previousView: useGameStore.getState().camera };
            releaseRecoveryOrbitInput();
            useRecoveryCameraStore.setState(state => ({ session, centerRevision: state.centerRevision + 1,
              sinking: me.health!.last_damage_kind === "water" }));
            useInputStore.getState().releaseControls();
            useCombatStore.setState({ scope: false });
            // Even an existing Chase view gets one ownership notification so
            // held keyboard/pointer sources clear their private pressed state.
            useGameStore.setState({ camera: "DEFAULT" });
          } else {
            // An already defeated body may fall into water. Retain the last
            // confirmed cause through incomplete packets without replacing the
            // session identity or resetting the player's chosen orbit.
            const cause = me.health.last_damage_kind;
            if (cause !== undefined && useRecoveryCameraStore.getState().sinking !== (cause === "water"))
              useRecoveryCameraStore.setState({ sinking: cause === "water" });
            if (useGameStore.getState().camera !== "DEFAULT") useGameStore.setState({ camera: "DEFAULT" });
          }
        } else if (session && me?.health?.defeated === false) {
          // A zero timer, missing packet or missing health is not a respawn.
          releaseRecoveryOrbitInput(); useRecoveryCameraStore.setState({ session: null, sinking: false });
          if (useGameStore.getState().camera === "DEFAULT")
            useGameStore.setState({ camera: session.previousView });
        }
      } finally { reconciling = false; }
    };
    const stopNetwork = useNetworkStore.subscribe((next, previous) => {
      // The next automatic scene render can precede a scheduled React commit.
      // Install the returning camera owner before that render follows the living body.
      const session = useRecoveryCameraStore.getState().session;
      if (session && next.snapshot !== previous.snapshot && next.getMe()?.health?.defeated === false && sameSession(session))
        commitRestoredView(reconcile);
      else reconcile();
    });
    const unsubscribe = [stopNetwork, useUIStore.subscribe(reconcile),
      useGameStore.subscribe(reconcile), useHubStore.subscribe(reconcile), useSocialStore.subscribe(reconcile)];
    stop = () => unsubscribe.forEach(unbind => unbind());
    useRecoveryCameraStore.setState({ attached: true });
    reconcile();
  }
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (--owners !== 0) return;
    stop?.(); stop = undefined; releaseRecoveryOrbitInput();
    useRecoveryCameraStore.setState({ attached: false });
  };
}
