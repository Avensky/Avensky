import { isRoadPartMask } from "../../net/compactSnapshot.ts";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";
import type { FleetDetail } from "../fleetDetail";
import type { RosterEntity } from "../rosterSelector";

// Only these pilots have instanced exteriors. The staging A80 already uses
// its full StagingTestVehicleModel for every participant.
const pilots = new Set(["ae86", "brz", "camaro", "supra"]);
function lastingDamage(mask?: number) {
  // The high bit of each two-bit field means loose (10) or detached (11).
  return isRoadPartMask(mask) && (mask & 0x2aaa) !== 0;
}

/** Pick one full rig during the existing visibility pass. Scope magnification
 * alone must never pull a distant car into the expensive vehicle path. */
export function remoteRoadDetail(
  disabled: boolean,
  current: RosterEntity | undefined,
  readPose: (id: string) => Pick<PhysicsEntitySnapshot, "health"> | null,
) {
  let selected: RosterEntity | undefined;
  let best = Infinity;
  return {
    consider(car: RosterEntity, level: FleetDetail | null, distance: number, mask?: number, upgraded = false) {
      if (disabled || level !== "near" || !pilots.has(car.vehicle_id ?? "")) return;
      const damaged = lastingDamage(mask);
      if (!damaged && !(upgraded && (car.vehicle_id === "brz" || car.vehicle_id === "ae86"))) return;
      const retained = current?.id === car.id && current.vehicle_id === car.vehicle_id;
      // Resist jitter at the distance boundary and between adjacent cars.
      // Use an idle detail slot for a nearby custom body. A damaged
      // pilot retains priority regardless of the order of the roster.
      const score = distance - (retained ? 2 : 0) + (damaged ? 0 : 20);
      if (!(distance <= (retained ? 14 : 10) && score < best)) return;
      // The newest packet may run ahead of the visible timeline. Mount only
      // after the rig can apply its first damaged pose without replaying a hit.
      const pose = readPose(car.id);
      if (!pose || (damaged && !lastingDamage(pose.health?.road_parts))) return;
      selected = car;
      best = score;
    },
    get selected() { return selected; },
  };
}
