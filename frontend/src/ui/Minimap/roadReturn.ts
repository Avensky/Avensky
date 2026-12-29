import type { MotionState } from "../../store/session/networkViews";
import type { MapSnapshot } from "../../store/world/worldStore";

// The menu never picks a point on the 2D chart. The server must prove a
// clear surface on the same deck or decline the request.
export function roadReturnSession(net: MotionState, map: MapSnapshot | null | undefined) {
  const car = net.getMe();
  if (!net.connected || !net.playerId || net.room_id == null || !net.snapshot ||
      net.snapshot.match_state || map?.map_id !== "binational_practice" ||
      map.combat_world_id !== net.room_id || map.combat_allowed !== false || !map.map_revision ||
      !car || car.room_id !== net.room_id || car.id !== net.playerId || car.health?.defeated ||
      car.trailer || car.trailer_owner || car.vehicle_id !== "brz") return null;
  return JSON.stringify([net.room_id, net.playerId, car.vehicle_id, map.map_revision]);
}

export function stoppedForReturn(net: MotionState, now: number, staleMs: number) {
  const age = now - (net.snapshot?.received_at_ms ?? -Infinity);
  return age >= 0 && age <= staleMs && Math.abs(net.getMe()?.speed ?? Infinity) <= 0.4;
}
