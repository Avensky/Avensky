import { useCameraAdjustmentStore, matchesCameraAdjustment } from "../../components/camera/cameraAdjustment";
import { useNetworkStore } from "../../store/session/networkStore";
import { useVehicleEditorStore } from "../../worldBuilder/vehicleEditor/vehicleEditorStore";
import { brzWheelLift } from "./brzWheelFit";
export { applyBrzWheelCenter, brzWheelScale } from "./brzWheelFit";

// Share the local driver's physical wheel position with the seated pose
// without sending steering samples through React or into the garage.
const lifts = new Map<string, { value: number }>();
export function bindBrzWheelLift(player: string) {
  const entry = { value: 0 };
  lifts.set(player, entry);
  return {
    update(value: number) { entry.value = value; },
    dispose() { if (lifts.get(player) === entry) lifts.delete(player); },
  };
}
export function readBrzWheelLift(player?: string) {
  return player ? lifts.get(player)?.value ?? 0 : 0;
}
export function driverCabinProfile(player: string) {
  const network = useNetworkStore.getState();
  const vehicle = network.playerId === player ? network.getMe()?.vehicle_id : undefined;
  if (!vehicle) return;
  const session = useCameraAdjustmentStore.getState().session;
  return session && matchesCameraAdjustment(session) ? session.draft : useVehicleEditorStore.getState().cameras[vehicle];
}
export function resolveBrzWheelLift(player: string, eyeY?: number) {
  const profile=driverCabinProfile(player);
  if (useNetworkStore.getState().playerId !== player || !useNetworkStore.getState().getMe()?.vehicle_id) return 0;
  return brzWheelLift(eyeY, profile?.wheelHeight);
}
