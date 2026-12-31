import assert from "node:assert/strict";
import test from "node:test";
import { roadReturnSession, stoppedForReturn } from "../src/ui/Minimap/roadReturn.ts";

const map = {
  map_id: "binational_practice", combat_world_id: 14, combat_allowed: false, map_revision: "bay",
};
const car = {
  id: "driver", vehicle_id: "brz", room_id: 14, health: { defeated: false }, speed: 0.2,
};
const local = {
  connected: true, playerId: car.id, room_id: car.room_id,
  snapshot: { received_at_ms: 70 }, getMe: () => car,
};

test("the roadside panel belongs to the current Free Drive driver and revision", () => {
  const session = roadReturnSession(local, map);
  assert.ok(session);
  assert.notEqual(roadReturnSession(local, { ...map, map_revision: "new" }), session);
  for (const patch of [
    { combat_allowed: true }, { combat_world_id: 6 }, { map_id: "harbor_loop" }, { map_revision: "" },
  ]) assert.equal(roadReturnSession(local, { ...map, ...patch }), null);
  for (const patch of [
    { connected: false }, { playerId: "other" }, { room_id: 7 }, { snapshot: null },
    { snapshot: { match_state: {} } }, { getMe: () => null },
  ]) assert.equal(roadReturnSession({ ...local, ...patch }, map), null);
  for (const patch of [
    { room_id: 6 }, { vehicle_id: "tank" }, { health: { defeated: true } }, { trailer_owner: "other" },
  ]) assert.equal(roadReturnSession({ ...local, getMe: () => ({ ...car, ...patch }) }, map), null);
});

test("the request needs fresh telemetry and a stopped car in either direction", () => {
  assert.equal(stoppedForReturn(local, 570, 500), true);
  for (const time of [69, 571, NaN]) assert.equal(stoppedForReturn(local, time, 500), false);
  for (const speed of [0.41, -3, NaN]) {
    assert.equal(stoppedForReturn({ ...local, getMe: () => ({ ...car, speed }) }, 71, 500), false);
  }
});
