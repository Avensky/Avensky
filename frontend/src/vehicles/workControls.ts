import { forkliftId } from "../net/workSnapshot.ts";
import { centennialPatrolId } from "./cosmetics/pickupPatrol.ts";
import { cockpitStatus } from "../store/input/protocol/cockpitMasks.ts";
import type { PhysicsEntitySnapshot } from "../store/session/networkStore";
import { supportsParkedEquipment } from "./tools/workVehicles.ts";
import { equipmentBindings } from "./construction.ts";

// The server repeats these checks against the live physics body.
export function workControls(me?: PhysicsEntitySnapshot | null) {
  if (!me || me.parked_semi || me.health?.defeated) return;
  const id = me.vehicle_id === forkliftId ? forkliftId :
    supportsParkedEquipment(me.vehicle_id) ? me.vehicle_id : undefined;
  if (!id) return;
  const fork = me.fork_transfer;
  const pose = id === forkliftId ? fork?.[0] : me.work_pose;
  if (pose === undefined) return;
  const parked = cockpitStatus(me.cockpit_mask ?? null).parkingActive;
  const stopped = Math.abs(me.speed) < .5;
  const docking = id === forkliftId && fork && fork[2] !== "idle" && Math.abs(me.speed) < 2.5;
  if ((!pose || id === forkliftId) && !stopped && !docking) return;
  const [x,,z] = me.rotation;
  const stable = stopped && 1 - 2*(x*x + z*z) >= .9 &&
    (me.wheels?.filter(w => w.grounded).length ?? 0) >= 4;
  const load = me.vehicle_id === centennialPatrolId ? me.bed_load : undefined;
  const signal = fork?.[2];
  const assisted = signal === "moving";
  const paired = assisted || signal === "to_forks" || signal === "to_bed";
  const transferring = assisted || (load !== undefined && load > 0 && load < 255);
  const solo = load !== undefined && pose === 255 && !paired && !fork?.[1] && signal !== "release";
  return { id, pose, parked, stable, load, transferring, fork, paired, solo } as const;
}

export function workBinding(me: PhysicsEntitySnapshot | null, code: string) {
  if (code !== "KeyI" && code !== "KeyK" && code !== "KeyO" && code !== "KeyJ") return;
  const controls = workControls(me);
  if (!controls?.parked || (!controls.stable && code !== "KeyK")) return;
  if (code === "KeyJ") {
    if (controls.id !== centennialPatrolId || !controls.paired || controls.pose !== 255) return;
  } else if (code === "KeyO") {
    if (controls.id === forkliftId ? !controls.paired : !controls.solo) return;
  } else if (controls.transferring) return;
  // When there is nothing to retract, K keeps its normal headlight action.
  if (code === "KeyK" && controls.pose === 0) return;
  return equipmentBindings.find(action => action.code === code);
}
