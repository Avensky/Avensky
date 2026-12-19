import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { editorOverviewGeometry, nextEditorOverview } from "../src/worldBuilder/scene/editorOverview.ts";
import { worldCameraViewSpan } from "../src/worldBuilder/scene/worldViewCamera.ts";

const freeze = value => {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
const source = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url), "utf8"));

test("regional overview covers the complete saved map including records after the portrait limit, without mutation", () => {
  const objects = freeze(source.authored_layout.objects);
  const before = JSON.stringify(objects), overview = editorOverviewGeometry(objects);
  assert.equal(overview.ids.length, objects.length);
  assert.deepEqual(overview.ids, objects.map(item => item.id));
  const visible = new Set([...overview.parts.map(part => part.id), ...overview.terrain.map(item => item.id)]);
  for (const item of objects) assert.ok(visible.has(item.id), `missing ${item.id}`);
  assert.ok(visible.has(objects.at(-1).id), "the last source record survives, not only the first 1,500");
  assert.equal(JSON.stringify(objects), before, "proxy construction cannot change a save");
  const selected = objects[2000].id, excluded = editorOverviewGeometry(objects, selected);
  assert.equal(excluded.ids.length, objects.length - 1);
  assert.ok(!excluded.ids.includes(selected));
  assert.ok(excluded.ids.includes(objects[2001].id), "selection exclusion does not truncate neighboring records");
});

test("overview preserves rotated terrain elevation, the authored diagonal and cross-cell road reach", () => {
  const terrain = { id: "elevated-ribbon", piece: "terrain-grid", name: "Elevated ribbon", position: [10, 2, 30],
    size: [10, 10, 20], yaw: 90, color: "#555555", locked: false, solid: true, parts: [],
    terrain: { columns: 2, surface: "firm", traffic: "two-way", points: [[-.5, 0, -.5], [.5, 0, -.5], [-.5, 1, .5], [.5, 1, .5]] } };
  const ramp = { id: "long-ramp", name: "Long ramp", piece: "bridge", position: [510, 7, 500], size: [100, 10, 20],
    yaw: 90, color: "#aaaaaa", locked: false, solid: true,
    parts: [{ shape: "deck", position: [0, .5, 0], size: [1, 1, 1], rise: .4 }] };
  const overview = editorOverviewGeometry([terrain, ramp]);
  const rounded = overview.terrain[0].positions.map(point => point.map(v => Math.round(v * 1000) / 1000));
  assert.deepEqual(rounded, [[0, 2, 35], [0, 2, 25], [20, 12, 35], [20, 12, 25]]);
  assert.deepEqual(overview.terrain[0].indices, [0, 2, 1, 1, 2, 3]);
  assert.equal(overview.parts[0].shape, "deck");
  assert.deepEqual(overview.parts[0].position, [510, 12, 500]);
  assert.deepEqual(overview.parts[0].size, [100, 10, 20], "long features remain complete across spatial cells");
  assert.equal(overview.parts[0].rise, 4);
  assert.equal(overview.parts[0].yaw, Math.PI / 2);
});

test("a model-free proxy stays on its base plane, and LOD never grants native support", () => {
  const object = { id: "empty-art", name: "Unloaded art", piece: "custom", position: [4, 12, 6],
    size: [8, 10, 12], yaw: 0, color: "#fff", locked: false, solid: false, parts: [] };
  const part = editorOverviewGeometry([object]).parts[0];
  assert.deepEqual(part.position, [4, 17, 6]);
  assert.deepEqual(part.size, [8, 10, 12]);
  assert.equal(object.solid, false);
  assert.equal("solid" in part, false, "overview data carries no physics ownership");
});

test("view-sized hysteresis handles pinches without losing a far tier during unresolved lenses", () => {
  let overview = false;
  for (const [span, expected] of [[1900, false], [2100, true], [1900, true], [1700, true], [1599, false], [1900, false]]) {
    overview = nextEditorOverview(overview, span);
    assert.equal(overview, expected);
  }
  for (const value of [NaN, Infinity, -1, 0]) {
    assert.equal(nextEditorOverview(true, value), true, "an unresolved far lens cannot start detailed loading");
    assert.equal(nextEditorOverview(false, value), false, "an existing near view remains stable");
  }
  const wide = { fov: 42, zoom: 1, aspect: 2 };
  const span = worldCameraViewSpan(wide, 1500);
  assert.ok(span > 2000);
  assert.equal(nextEditorOverview(false, span), true);
  assert.equal(nextEditorOverview(false, worldCameraViewSpan({ ...wide, zoom: 2 }, 1500)), false,
    "the actual viewport lens, not distance alone, controls visual detail");
});
