import { Quaternion, Vector3 } from "three";
import type { HubActor } from "../hub/hubStore";
import { kayakSeatAtWaterline } from "../../vehicles/boatPropulsion";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";

export const tandemKayak = "stage-marina-tandem-wood-kayak";
export function isTandemKayak(vehicle: string | null | undefined) {
  return vehicle === tandemKayak;
}

export function crewedKayak(entities: readonly PhysicsEntitySnapshot[], playerId: string | null | undefined) {
  return playerId ? entities.find(entity => isTandemKayak(entity.vehicle_id) && entity.paddle_crew?.[0] === playerId) : undefined;
}

export function nearbyKayakHelm(entities: readonly PhysicsEntitySnapshot[], local: string,
    actors: Readonly<Record<string, HubActor>> = {}) {
  const me = entities.find(entity => entity.id === local);
  const walker = actors[local];
  if (!me || me.health?.defeated || (walker ? !walker.grounded || walker.transition || walker.taxi : Math.abs(me.speed) > 1))
    return undefined;
  const origin = walker?.feet ?? me.position;
  const seat = kayakSeatAtWaterline(tandemKayak, 1);
  if (!seat) return undefined;
  let closest: string | undefined;
  let distance = 3.2;
  for (const hull of entities) {
    if (hull.id === local || hull.room_id !== me.room_id || !isTandemKayak(hull.vehicle_id) ||
      hull.paddle_crew || hull.health?.defeated || actors[hull.id] || Math.abs(hull.speed) > 1) continue;
    const bow = new Vector3(...seat).applyQuaternion(new Quaternion(...hull.rotation)).add(new Vector3(...hull.position));
    const range = Math.hypot(origin[0] - bow.x, origin[2] - bow.z);
    if (range <= distance && Math.abs(origin[1] - bow.y) <= 1.6) {
      closest = hull.id;
      distance = range;
    }
  }
  return closest;
}
