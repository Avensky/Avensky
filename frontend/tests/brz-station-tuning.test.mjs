import test from "node:test";
import assert from "node:assert/strict";
import { adjacentStationId } from "../src/vehicles/cockpit/brzStationTuning.ts";

const channels = [
  { id: "pop", tracks: [1, 2] },
  { id: "empty", tracks: [] },
  { id: "jazz", tracks: [3] },
  { id: "talk", tracks: [4] },
];

test("physical station keys wrap in catalog order and omit empty channels", () => {
  assert.equal(adjacentStationId(channels, "pop", 1), "jazz");
  assert.equal(adjacentStationId(channels, "jazz", 1), "talk");
  assert.equal(adjacentStationId(channels, "talk", 1), "pop");
  assert.equal(adjacentStationId(channels, "pop", -1), "talk");
  assert.equal(adjacentStationId(channels, "jazz", -1), "pop");
  assert.equal(adjacentStationId(channels, "empty", 1), "pop");
  assert.equal(adjacentStationId(channels, "local-file", -1), "talk");
  assert.equal(adjacentStationId(channels, null, 1), "pop");
});
test("unusable catalogs and invalid direction cannot tune the radio", () => {
  assert.equal(adjacentStationId([], "pop", 1), null);
  assert.equal(adjacentStationId([{ id: "empty", tracks: [] }], null, 1), null);
  for (const direction of [0, NaN, Infinity, -Infinity])
    assert.equal(adjacentStationId(channels, "pop", direction), null);
});
