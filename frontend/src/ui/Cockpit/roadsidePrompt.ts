import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";
import type { MotionState } from "../../store/session/networkViews";

function stoppedCar(car: PhysicsEntitySnapshot) {
  return car.vehicle_id && car.vehicle_id !== "tank" && car.collider?.wheel_count === 4 &&
    car.health?.defeated === false && Math.abs(car.speed) <= .4;
}

function overturned(car: PhysicsEntitySnapshot) {
  const q = car.rotation;
  // World Y of local up. Rotation is the physics quaternion [x, y, z, w].
  return q?.length === 4 && 1 - 2 * (q[0] * q[0] + q[2] * q[2]) < .2;
}

function inReach(origin: readonly number[], car: PhysicsEntitySnapshot, lift: number, reach: number) {
  if (!car.position || !stoppedCar(car) || !overturned(car)) return false;
  const dx = car.position[0] - origin[0], dy = car.position[1] - (origin[1] + lift),
    dz = car.position[2] - origin[2];
  const squared = dx * dx + dy * dy + dz * dz;
  return Math.abs(dy) <= 1.5 && squared >= 1 && squared <= reach * reach;
}

export function canFlipOnFoot(feet: readonly number[], car: PhysicsEntitySnapshot): boolean {
  return inReach(feet, car, .9, 3.5);
}

// Only decide when to ask. The server checks contact, spin, reach, line
// of sight and whether the owner still has an open request.
export function roadsidePrompt(s: MotionState, me: PhysicsEntitySnapshot): "owner" | "helper" | null {
  if (!s.connected || s.room_id === null || me.room_id !== s.room_id || me.id !== s.playerId ||
      s.snapshot?.match_state || !stoppedCar(me)) return null;
  if (overturned(me)) return "owner";
  if (!me.position) return null;
  for (const other of s.snapshot?.entities ?? []) {
    if (other.id !== me.id && other.room_id === me.room_id && inReach(me.position, other, 0, 7)) return "helper";
  }
  return null;
}
