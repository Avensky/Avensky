import { create } from "zustand";
import { useNetworkStore } from "../../store/session/networkStore";
import { useGameStore, type Camera } from "../../store/presentation/gameStore";
import { usePreferencesStore } from "../../store/preferences/preferencesStore";
import { useUIStore } from "../../store/menus/uiStore";
import { useHubStore } from "../../game/hub/hubStore";
import { useSocialStore } from "../../store/social/socialStore";
import { useVehicleEditorStore, type CameraProfile } from "../../worldBuilder/vehicleEditor/vehicleEditorStore";
import { vehicleSystems } from "../../vehicles/vehicleSystems";
import { starterDriverModel } from "../../utils/starterDriverCamera";
import { normalizeCameraPlacement } from "./cameraPlacement";
import { driverCameraProfile } from "./driverCameraProfile";

type CameraAdjustmentSession = {
  playerId: string; world: number; vehicleId: string; previousView: Camera;
  career: string; factory: CameraProfile; draft: CameraProfile;
  mode: "seat" | "orbit"; reset: boolean;
};
// Drafts never enter storage. Only Save touches the existing per-vehicle store.
export const useCameraAdjustmentStore = create<{ session: CameraAdjustmentSession | null }>(() => ({ session: null }));

function careerIdentity() {
  const profile = useSocialStore.getState().view?.profile;
  return `${profile?.id ?? ""}:${profile?.active_character_id ?? ""}`;
}
export function matchesCameraAdjustment(session: CameraAdjustmentSession | null) {
  if (!session) return false;
  const net = useNetworkStore.getState();
  return net.connected && net.playerId === session.playerId && net.room_id === session.world &&
    net.getMe()?.vehicle_id === session.vehicleId && careerIdentity() === session.career;
}
function eligible() {
  const net = useNetworkStore.getState(), ui = useUIStore.getState(), me = net.getMe();
  return net.connected && net.room_id !== null && Boolean(net.playerId) && ui.screen === "sandbox" &&
    !ui.isModeLoading && !useGameStore.getState().editor && Boolean(me?.vehicle_id) &&
    !me?.health?.defeated && !useHubStore.getState().actors[net.playerId] &&
    vehicleSystems(me!.vehicle_id!) === "road";
}

export function beginCameraAdjustment() {
  if (!eligible()) return false;
  const existing = useCameraAdjustmentStore.getState().session;
  if (existing && matchesCameraAdjustment(existing)) return true;
  const net = useNetworkStore.getState(), me = net.getMe()!, vehicleId = me.vehicle_id!;
  const factory = driverCameraProfile(me, usePreferencesStore.getState().fov);
  const saved = useVehicleEditorStore.getState().cameras[vehicleId];
  // Legacy presets without framing were authored with a centered lens.
  const draft = saved ? normalizeCameraPlacement(saved, { ...factory, frameX: 0 }) : { ...factory };
  useCameraAdjustmentStore.setState({ session: { playerId: net.playerId, world: net.room_id!, vehicleId,
    career: careerIdentity(), previousView: useGameStore.getState().camera,
    factory, draft,
    mode: "seat", reset: false } });
  useGameStore.setState({ camera: "FIRST_PERSON" });
  return true;
}

export function changeCameraPlacement(patch: Partial<CameraProfile>) {
  const session = useCameraAdjustmentStore.getState().session;
  if (!session || !matchesCameraAdjustment(session) || !eligible()) return;
  useCameraAdjustmentStore.setState({ session: { ...session,
    draft: normalizeCameraPlacement({ ...session.draft, ...patch }, session.factory), reset: false } });
}

/** Drag-to-aim is intentional and persistent only inside the adjustment tool.
 * Ordinary driving retains its existing gentle look-and-return behavior. */
export function adjustCameraLook(yawDelta: number, pitchDelta: number) {
  const session = useCameraAdjustmentStore.getState().session;
  if (session?.mode !== "seat") return;
  changeCameraPlacement({ yaw: session.draft.yaw + yawDelta, pitch: session.draft.pitch + pitchDelta });
}

export function setCameraAdjustmentMode(mode: "seat" | "orbit") {
  const session = useCameraAdjustmentStore.getState().session;
  if (!session || !matchesCameraAdjustment(session) || !eligible()) return;
  useCameraAdjustmentStore.setState({ session: { ...session, mode } });
  // Driver masking and integrated hit targets follow the same camera owner.
  useGameStore.setState({ camera: mode === "seat" ? "FIRST_PERSON" : "DEFAULT" });
}

export function resetCameraAdjustment() {
  const session = useCameraAdjustmentStore.getState().session;
  if (!session || !matchesCameraAdjustment(session) || !eligible()) return;
  const factory = driverCameraProfile(useNetworkStore.getState().getMe()!, usePreferencesStore.getState().fov);
  useCameraAdjustmentStore.setState({ session: { ...session, factory, draft: { ...factory }, reset: true } });
}

export function applyTouchCameraPreset() {
  const session = useCameraAdjustmentStore.getState().session;
  if (!session || starterDriverModel(session.vehicleId) !== "brz") return;
  // Measured against the real wheel, mirror and vents at 844x390 / 1024x576.
  // Shift projection, not the eye out of the character's head. Explicit opt-in:
  // portrait cannot show the entire cabin without extreme perspective stretch.
  changeCameraPlacement({ yaw: -6, pitch: -8, roll: 0,
    fov: 88, frameX: 23.5, frameY: 7.8 });
}

export function cancelCameraAdjustment() {
  const session = useCameraAdjustmentStore.getState().session;
  if (!session) return;
  useCameraAdjustmentStore.setState({ session: null });
  if (matchesCameraAdjustment(session) && useUIStore.getState().screen === "sandbox")
    useGameStore.setState({ camera: session.previousView });
}

export function saveCameraAdjustment() {
  const session = useCameraAdjustmentStore.getState().session;
  if (!session || !matchesCameraAdjustment(session) || !eligible()) {
    cancelCameraAdjustment(); return false;
  }
  const editor = useVehicleEditorStore.getState();
  if (session.reset) editor.resetCamera(session.vehicleId);
  else editor.setCamera(session.vehicleId, { ...session.draft });
  useCameraAdjustmentStore.setState({ session: null });
  useGameStore.setState({ camera: "FIRST_PERSON" });
  return true;
}

/** Scoped to the mounted panel. A new room, vehicle, death or another menu
 * discards the draft without overwriting the next input owner's overlay. */
export function watchCameraAdjustment() {
  const guard = () => {
    const session = useCameraAdjustmentStore.getState().session;
    if (!session) return;
    const ui = useUIStore.getState();
    const stillOpen = ui.screen === "sandbox" && ui.overlay === "cockpit" && ui.cockpitTab === "camera";
    if (stillOpen && matchesCameraAdjustment(session) && eligible()) return;
    cancelCameraAdjustment();
    if (stillOpen) useUIStore.getState().closeOverlay();
  };
  const unsubscribes = [useUIStore.subscribe(guard), useNetworkStore.subscribe(guard),
    useHubStore.subscribe(guard), useSocialStore.subscribe(guard), useGameStore.subscribe(guard)];
  guard();
  return () => unsubscribes.forEach(unsubscribe => unsubscribe());
}
