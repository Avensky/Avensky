import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PIECES, emptyLayout, addPiece, updatePiece, duplicatePiece, removePiece,
  footprint, layoutJSON, parseLayoutText } from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import { worldProp } from "../frontend/src/worldBuilder/props/worldPropCatalog.ts";
import { modelAsset } from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import { roadAsset } from "../frontend/src/worldBuilder/roads/roadCatalog.ts";
import staged from "../frontend/scripts/staging-tricity-models.json" with { type: "json" };

const stage = new Map(staged.map(entry => [entry.url, entry]));
const digest = data => createHash("sha256").update(data).digest("hex");
const ids = new Set();
const images = new Map();
const results = [];

function place(id) {
  assert(!ids.has(id), "duplicate piece ID");
  ids.add(id);
  const placed = addPiece(emptyLayout("prop_check"), id, [4, 0, -3]);
  const original = placed.objects[0];
  assert.equal(original.piece, id);
  const moved = updatePiece(placed, original.id, {position: [11, 2, -7], yaw: 37});
  const edited = moved.objects[0];
  assert.deepEqual(edited.position, [11, 2, -7]);
  assert.equal(edited.yaw, 37);
  const points = footprint(edited);
  assert(points.length >= 3 && points.flat().every(Number.isFinite), "invalid footprint");
  const twice = duplicatePiece(moved, edited.id, 5);
  const restored = parseLayoutText(layoutJSON(twice), "prop_check");
  assert.equal(restored.objects.length, 2);
  assert.deepEqual(restored.objects[0], JSON.parse(JSON.stringify(edited)));
  assert.notEqual(restored.objects[1].id, edited.id);
  assert.equal(restored.objects[1].piece, id);
  const single = removePiece(restored, restored.objects[1].id);
  assert.equal(single.objects.length, 1);
  assert.equal(removePiece(single, edited.id).objects.length, 0);
}

function checkColliders(asset) {
  let count = 0;
  for (const {vertices, indices} of asset.colliders) {
    assert(vertices.every(v => v.length === 3 && v.every(Number.isFinite)), "invalid collider vertex");
    for (const face of indices) {
      assert(face.length === 3 && face.every(i => Number.isInteger(i) && i >= 0 && i < vertices.length), "invalid collider triangle");
      assert(new Set(face).size === 3, "repeated collider index");
      count++;
    }
  }
  return count;
}

function commercial(lod, id) {
  const data = readFileSync("frontend/public" + lod.url);
  assert.equal(digest(data), lod.sha256, "GLB digest mismatch or LFS pointer");
  assert.equal(data.toString("ascii", 0, 4), "glTF");
  assert.equal(data.readUInt32LE(4), 2);
  assert.equal(data.readUInt32LE(8), data.length);
  const end = 20 + data.readUInt32LE(12);
  const gltf = JSON.parse(data.toString("utf8", 20, end));
  const primitives = gltf.meshes.flatMap(mesh => mesh.primitives);
  let triangles = 0;
  for (const p of primitives) {
    assert.equal(p.mode ?? 4, 4, "non-triangle primitive");
    triangles += gltf.accessors[p.indices ?? p.attributes.POSITION].count / 3;
  }
  let imageBytes = 0;
  for (const image of gltf.images ?? []) {
    if (image.bufferView == null) continue;
    const view = gltf.bufferViews[image.bufferView];
    assert.equal(view.buffer, 0);
    const start = end + 8 + (view.byteOffset ?? 0);
    const bytes = data.subarray(start, start + view.byteLength);
    assert.equal(bytes.length, view.byteLength);
    const hash = digest(bytes);
    const item = images.get(hash) ?? {bytes: bytes.length, refs: []};
    item.refs.push(id);
    images.set(hash, item);
    imageBytes += bytes.length;
  }
  return {bytes: data.length, triangles, primitives: primitives.length, imageBytes};
}

for (const piece of PIECES) {
  const {id} = piece;
  const prop = worldProp(id);
  const row = {id, label: piece.label, size: piece.size, solid: piece.solid !== false, collection: prop.collection, lod: prop.lodCount, delivery: prop.delivery, collision: prop.collision};
  try {
    place(id);
    row.placed = true;
  } catch (error) {
    row.placeError = error.message.slice(0, 160);
  }
  const asset = piece.model ? modelAsset(piece.model.asset) : piece.road ? roadAsset(piece.road.asset) : null;
  if (asset) {
    try {
      row.faces = checkColliders(asset);
      if (piece.solid !== false) assert(row.faces > 0, "solid asset lacks indexed collision");
    } catch (error) {
      row.colliderError = error.message.slice(0, 120);
    }
    const lod = asset.lods.find(level => level.lod === 0);
    if (lod.url.startsWith("/models/buildings/commercial/")) {
      try { Object.assign(row, commercial(lod, id)); }
      catch (error) { row.modelError = error.message.slice(0, 120); }
    }
    if (lod.url.startsWith("/models/buildings/tricities/")) {
      row.stageMatch = stage.get(lod.url)?.sha256 === lod.sha256;
      row.fallback = Boolean(asset.fallbackAsset && modelAsset(asset.fallbackAsset));
    }
  }
  results.push(row);

}
const textures = [...images.values()];
const byId = new Map(results.map(row => [row.id, row]));
let groupId = 0;
for (const item of textures) {
  const owners = [...new Set(item.refs)];
  if (owners.length < 2) continue;
  groupId++;
  for (const id of owners) {
    const row = byId.get(id);
    (row.shared ??= []).push({group: groupId, bytes: item.bytes});
  }
}
for (const row of results) console.log("PROP " + JSON.stringify(row));
const summary = {
  total: results.length, placed: results.filter(row => row.placed).length,
  colliderErrors: results.filter(row => row.colliderError).length,
  modelErrors: results.filter(row => row.modelError).length,
  matchingStage: results.filter(row => row.stageMatch).length,
  commercialRead: results.filter(row => row.bytes).length,
  uniqueImages: textures.length, imageCopies: textures.reduce((n, t) => n + t.refs.length, 0),
  uniqueImageBytes: textures.reduce((n, t) => n + t.bytes, 0),
  repeatedImageBytes: textures.reduce((n, t) => n + t.bytes * (t.refs.length - 1), 0),
  crossBuildingBytes: textures.reduce((n, t) => n + t.bytes * (new Set(t.refs).size - 1), 0),
};
console.log("TOTALS " + JSON.stringify(summary));
