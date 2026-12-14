import assert from "node:assert/strict";
import test from "node:test";
import {
  applySectorEdit,
  beginSectorEdit,
  previewSectorEdit,
  saveSectorEdit,
} from "../src/worldBuilder/document/sectorEditTransaction.ts";

const hash = letter => letter.repeat(64);
const object = (id, x, z) => ({
  id, name: id, piece: "terrain-grid", position: [x, 0, z], size: [8, .2, 8], yaw: 0,
  color: "#505457", locked: false, solid: true, parts: [],
  terrain: { columns: 2, points: [[-.5, .5, -.5], [-.5, .5, .5], [.5, .5, -.5], [.5, .5, .5]] },
});

function fixture(distant = 0) {
  const objects = [object("west-road", -32, 0), object("shared-bridge", 0, 0), object("east-road", 32, 0)];
  const far = Array.from({ length: distant }, (_, index) => object(`far-${index}`, 1_024 + index % 32, 1_024 + Math.floor(index / 32)));
  objects.push(...far);
  const layout = {
    format: "avenlab-world-layout", version: 1, map_id: "binational_practice", title: "Continuous world",
    base: "replace", repeat: false, objects,
    groups: [{ id: "regional-roads", name: "Regional roads", kind: "district", parentId: null,
      objectIds: objects.map(item => item.id) }],
  };
  const middle = Math.ceil(far.length / 2);
  const manifest = {
    format: "avensky-regional-manifest", version: 3, world_id: "sd_baja", map_id: layout.map_id,
    source_hash: hash("a"),
    sectors: [
      { id: "u4-west", bounds: [-128, -64, 0, 64], object_ids: ["west-road", "shared-bridge"], dependencies: [], source_hash: hash("b") },
      { id: "u4-east", bounds: [0, -64, 128, 64], object_ids: ["east-road"], dependencies: ["shared-bridge"], source_hash: hash("c") },
      { id: "u4-far-a", bounds: [1_000, 1_000, 1_100, 1_100], object_ids: far.slice(0, middle).map(item => item.id), dependencies: [], source_hash: hash("d") },
      { id: "u4-far-b", bounds: [1_000, 1_000, 1_100, 1_100], object_ids: far.slice(middle).map(item => item.id), dependencies: [], source_hash: hash("e") },
    ],
    shared_features: [{ object_id: "shared-bridge", owner_sector_id: "u4-west", sector_ids: ["u4-west", "u4-east"] }],
  };
  return { layout, manifest };
}

test("a bounded sector edit survives preview, save, reopen and apply without rewriting distant authored content", () => {
  const { layout, manifest } = fixture(4_000);
  const original = structuredClone(layout);
  const transaction = beginSectorEdit(layout, manifest, "u4-west");
  assert.deepEqual(transaction.owner_object_ids, ["west-road", "shared-bridge"]);
  assert.deepEqual(transaction.borrowed_object_ids, []);
  assert.deepEqual(transaction.preview_objects.map(item => item.id), ["west-road", "shared-bridge"]);
  assert.equal(transaction.connections[0].id, "regional-shared-shared-bridge");
  assert.match(transaction.connections[0].revision, /^u4-v3:u4-east@[c]{64}\+u4-west@[b]{64}$/);

  const moved = structuredClone(transaction.preview_objects[0]);
  moved.position[0] = -24;
  const preview = previewSectorEdit(transaction, [moved], manifest);
  assert.equal(transaction.preview_objects[0].position[0], -32, "preview never mutates the open transaction");
  const patch = saveSectorEdit(JSON.parse(JSON.stringify(preview)), manifest);
  assert.deepEqual(patch.object_ids, ["west-road"]);

  const reopened = JSON.parse(JSON.stringify(patch));
  const saved = applySectorEdit(layout, reopened, manifest);
  assert.equal(saved.objects.length, 4_003, "distant authored storage is independent of the active preview budget");
  assert.equal(saved.objects.find(item => item.id === "west-road").position[0], -24);
  assert.deepEqual(saved.objects.slice(1), original.objects.slice(1));
  assert.deepEqual(saved.groups, original.groups, "stable group identity and global membership survive the local save");
  assert.deepEqual(layout, original, "the source world is not rewritten during preview or apply");
});

test("borrowed boundary features stay visible but read-only and ownership cannot move silently", () => {
  const { layout, manifest } = fixture();
  const transaction = beginSectorEdit(layout, manifest, "u4-east");
  assert.deepEqual(transaction.owner_object_ids, ["east-road"]);
  assert.deepEqual(transaction.borrowed_object_ids, ["shared-bridge"]);
  assert.deepEqual(transaction.preview_objects.map(item => item.id), ["east-road", "shared-bridge"]);
  assert.throws(() => previewSectorEdit(transaction,
    [{ ...transaction.preview_objects[1], position: [12, 0, 0] }], manifest), /owner-sector/);
  assert.throws(() => previewSectorEdit(transaction,
    [{ ...transaction.preview_objects[0], position: [-1, 0, 0] }], manifest), /transfer placement ownership/);
  const changed = { ...transaction.preview_objects[0], color: "#667788" };
  const patch = saveSectorEdit(previewSectorEdit(transaction, [changed], manifest), manifest);
  assert.deepEqual(patch.object_ids, ["east-road"]);
  assert.equal(patch.connections[0].owner_sector_id, "u4-west");
});

test("stale sources and changed neighbor revisions reject an open transaction", () => {
  const { layout, manifest } = fixture();
  const transaction = beginSectorEdit(layout, manifest, "u4-east");
  assert.throws(() => saveSectorEdit(transaction, { ...manifest, source_hash: hash("e") }), /stale/);
  const changed = structuredClone(manifest);
  changed.sectors[0].source_hash = hash("f");
  assert.throws(() => saveSectorEdit(transaction, changed), /connection revision changed/);
  const missingDependency = structuredClone(manifest);
  missingDependency.sectors[1].dependencies = [];
  assert.throws(() => beginSectorEdit(layout, missingDependency, "u4-east"), /missing its shared-feature dependency/);
});

test("per-sector and active-preview guards remain independent of the authored-world register", () => {
  const { layout, manifest } = fixture(4_000);
  const local = beginSectorEdit(layout, manifest, "u4-west");
  assert.equal(local.preview_objects.length, 2, "distant authored growth does not raise the local guard");
  const oversized = fixture(4_098);
  assert.throws(() => beginSectorEdit(oversized.layout, oversized.manifest, "u4-far-a"), /active authoring object guard/);
  const duplicated = structuredClone(layout);
  duplicated.objects.push(structuredClone(duplicated.objects[0]));
  assert.throws(() => beginSectorEdit(duplicated, manifest, "u4-west"), /duplicate global placement ID/);
});
