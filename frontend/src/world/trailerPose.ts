import { snapshotEntity, useNetworkStore } from "../store/session/networkStore";
import { RecoveryTrailerPose } from "./recoveryTrailerPose";

// The parking guide reads the same hitch geometry as the renderer at the HUD
// sample rate. Only a confirmed server response can complete the job.
const guide = new RecoveryTrailerPose();
export function localTrailerPose() {
  const { snapshot, connected, playerId, room_id } = useNetworkStore.getState();
  const truck = snapshotEntity(snapshot, playerId);
  if (!connected || truck?.room_id !== room_id || truck?.vehicle_id !== "sierra" ||
      !truck.trailer || truck.trailer.length !== 3 || !truck.trailer.every(Number.isFinite)) return null;
  const m = guide.update(truck.position, truck.rotation, truck.trailer).elements;
  return { x: m[12], z: m[14], yaw: Math.atan2(m[8], m[10]) * 180 / Math.PI, hitch_deg: truck.trailer[0] };
}
