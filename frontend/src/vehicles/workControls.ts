import { centennialPatrolId } from "./cosmetics/pickupPatrol.ts";
import { cockpitStatus } from "../store/input/protocol/cockpitMasks.ts";
import type { PhysicsEntitySnapshot } from "../store/session/networkStore";
import { supportsParkedEquipment } from "./tools/workVehicles.ts";
import { equipmentBindings } from "./construction.ts";

// The server repeats these checks against the live physics body.
export function workControls(me?: PhysicsEntitySnapshot | null) {
  if (!me || me.parked_semi || me.work_pose === undefined || !supportsParkedEquipment(me.vehicle_id) || me.health?.defeated) return;
  const pose = me.work_pose;
  const parked = cockpitStatus(me.cockpit_mask ?? null).parkingActive;
  const stopped = Math.abs(me.speed) < .5;
  if (!pose && !stopped) return;
  const [x,,z] = me.rotation;
  const stable = stopped && 1 - 2*(x*x + z*z) >= .9 &&
    (me.wheels?.filter(w => w.grounded).length ?? 0) >= 4;
  const load = me.vehicle_id === centennialPatrolId ? me.bed_load : undefined;
  const transferring = load !== undefined && load > 0 && load < 255;
  return { id: me.vehicle_id, pose, parked, stable, load, transferring };
}

export function workBinding(me: PhysicsEntitySnapshot | null, code: string) {
  if (code !== "KeyI" && code !== "KeyK" && code !== "KeyO") return;
  const controls = workControls(me);
  if (!controls?.parked || (!controls.stable && code !== "KeyK")) return;
  if (code === "KeyO") {
    if (controls.load === undefined || controls.pose !== 255) return;
  } else if (controls.transferring) return;
  // When there is nothing to retract, K keeps its normal headlight action.
  if (code === "KeyK" && controls.pose === 0) return;
  return equipmentBindings.find(action => action.code === code);
}
