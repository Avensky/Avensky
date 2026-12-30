import test from "node:test";
import assert from "node:assert/strict";
import { auditTerrainResidency } from "./terrain-residency-audit.mjs";

const object = (id, x, y, points = [[-.5, 0, -.5], [.5, 0, -.5], [-.5, 0, .5], [.5, 0, .5]]) => ({
  id, name: id, piece: "terrain-grid", position: [x, y, 0], size: [10, 1, 10],
  terrain: { columns: 2, points }, parts: [], yaw: 0, solid: true,
});
const source = objects => JSON.stringify({
  schema_version: 2, map_id: "binational_practice",
  coordinate_system: { units: "meters", up_axis: "y", forward_axis: "+z" },
  authored_layout: { format: "avenlab-world-layout", version: 1, map_id: "binational_practice",
    title: "isolated terrain fixture", base: "replace", objects },
});

test("adjacent terrain edge is deterministic and continuous", () => {
  const text = source([object("west", 0, 2), object("east", 10, 2)]);
  const a = auditTerrainResidency(text), b = auditTerrainResidency(text);
  assert.deepEqual(a, b);
  assert.equal(a.terrain.seam_candidates, 1);
  assert.equal(a.terrain.candidate_discontinuities, 0);
  assert.equal(a.terrain.max_vertical_seam_delta_m, 0);
  assert.equal(a.continuity.lod_status, "held-missing-lod-metadata");
  assert.equal(a.collision_budget.native_colliders, null);
});

test("vertical seam mismatch is reported, never hidden as native support", () => {
  const text = source([object("west", 0, 2), object("east", 10, 4)]);
  const result = auditTerrainResidency(text);
  assert.equal(result.terrain.seam_candidates, 1);
  assert.equal(result.terrain.candidate_discontinuities, 1);
  assert.equal(result.terrain.max_vertical_seam_delta_m, 2);
  assert.equal(result.runtime_ready, false);
});

test("map, frame and terrain guards fail closed", () => {
  assert.throws(() => auditTerrainResidency(source([object("x", 0, 0)]).replace("binational_practice", "road_precision")), /1:1/);
  assert.throws(() => auditTerrainResidency(JSON.stringify({
    schema_version: 2, map_id: "binational_practice",
    coordinate_system: { units: "feet", up_axis: "y" },
    authored_layout: { map_id: "binational_practice", objects: [object("x", 0, 0)] },
  })), /1:1/);
  assert.throws(() => auditTerrainResidency(source([{ id: "x", piece: "road", position: [0, 0, 0], size: [1, 1, 1] }])), /no terrain/);
});

test("rotated terrain does not get a false seam from unrelated overlap", () => {
  const left = object("left", 0, 2);
  const right = object("right", 14, 2);
  right.yaw = 45;
  const result = auditTerrainResidency(source([left, right]));
  assert.equal(result.terrain.seam_candidates, 0);
  assert.equal(result.terrain.candidate_discontinuities, 0);
});
