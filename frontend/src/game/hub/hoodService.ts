import { HOOD_TIED, isHoodReading } from "../../net/compactSnapshot.ts";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";
import type { HubActor } from "./hubStore";

export type HoodAction = "hood_tie" | "hood_toss";

// Match the hub's latch in vehicle space. The server also checks wall hits,
// angular velocity, hinge integrity and custody at the time of the request.
export function canServiceHood(actor: HubActor | undefined, car: PhysicsEntitySnapshot | null) {
  const health = car?.health;
  if (!actor?.grounded || actor.transition || actor.taxi || !car || car.id !== actor.id ||
      !health || health.defeated || !isHoodReading(health.hood, health.road_parts) ||
      health.hood >= HOOD_TIED || !(Math.abs(car.speed) <= .25)) return false;

  const [x, y, z, w] = car.rotation;
  if (1 - 2 * (x * x + z * z) < .8) return false;
  const dx = actor.feet[0] - car.position[0] - 1.8 * (2 * (x * z + w * y));
  const dy = actor.feet[1] - car.position[1] - 1.8 * (2 * (y * z - w * x));
  const dz = actor.feet[2] - car.position[2] - 1.8 * (1 - 2 * (x * x + y * y));
  return Math.hypot(dx, dz) <= 1.7 && Math.abs(dy) <= 1.2;
}
