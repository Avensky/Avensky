import assert from "node:assert/strict";
import test from "node:test";
import entries from "../scripts/staging-fleet-geometry.json" with { type: "json" };
import registry from "../scripts/staging-private-asset-catalogs.json" with { type: "json" };
import { roadMetadata } from "../src/vehicles/stagingTestVehicles.ts";
import { compareGeometry } from "../src/assets/fleetGeometryProof.ts";

test("lossless fleet entries leave original models available for inspection", () => {
  assert.ok(registry.includes("frontend/scripts/staging-fleet-geometry.json"));
  assert.equal(entries.length, 4);
  assert.equal(new Set(entries.map(row => row.url)).size, 4);
  let saved = 0;
  for (const row of entries) {
    const slug = row.url.match(/^\/models\/staging-driving\/([a-z0-9-]+)-packed\.glb$/)?.[1];
    const original = roadMetadata.get("review-" + slug);
    assert.equal(original.url, "/models/staging-evaluation/vehicles/normalized/" + slug + ".glb");
    assert.ok(row.size > original.size / 2 && row.size < original.size);
    assert.match(row.sha256, /^[0-9a-f]{64}$/);
    assert.notEqual(row.sha256, original.sha256);
    saved += original.size - row.size;
  }
  assert.equal(saved, 25692932);
});

// A three-vertex interleaved fixture. Index padding moves the image offset.
function model(small, change) {
  const length = small ? 6 : 12;
  const image = 48 + (small ? 8 : 12);
  const doc = {
    asset: { version: "2.0" }, buffers: [{ byteLength: image + 4 }],
    bufferViews: [
      { buffer: 0, byteLength: 48, byteStride: 16, target: 34962 },
      { buffer: 0, byteOffset: 48, byteLength: length, target: 34963 },
      { buffer: 0, byteOffset: image, byteLength: 4 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, type: "VEC3", count: 3 },
      { bufferView: 0, byteOffset: 12, componentType: 5121, type: "VEC4", count: 3, normalized: true },
      { bufferView: 1, componentType: small ? 5123 : 5125, type: "SCALAR", count: 3 },
    ],
    meshes: [{ primitives: [{ indices: 2, attributes: { POSITION: 0, COLOR_0: 1 } }] }],
    images: [{ bufferView: 2, mimeType: "image/png" }],
  };
  const data = new Uint8Array(image + 4);
  new (small ? Uint16Array : Uint32Array)(data.buffer, 48, 3).set([0, 2, 1]);
  change?.(doc, data);
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const n = (json.length + 3) & ~3;
  const glb = new ArrayBuffer(28 + n + data.length);
  new Uint32Array(glb, 0, 5).set([0x46546c67, 2, glb.byteLength, n, 0x4e4f534a]);
  new Uint8Array(glb, 20, n).fill(32).set(json);
  new Uint32Array(glb, 20 + n, 2).set([data.length, 0x004e4942]);
  new Uint8Array(glb, 28 + n).set(data);
  return glb;
}

test("geometry checks reject changed arrays, indices, images, materials and invalid bounds", () => {
  const original = model(false);
  assert.deepEqual(compareGeometry(original, model(true)), {
    narrowed: 1, indexBytes: 6, accessors: 3, images: 1,
  });
  for (const offset of [0, 47, 50, 56]) {
    assert.throws(() => compareGeometry(original, model(true, (_, bytes) => { bytes[offset] ^= 1; })));
  }
  assert.throws(() => compareGeometry(original, model(true, doc => {
    doc.meshes[0].primitives[0].material = 1;
  })), /metadata/);
  assert.throws(() => compareGeometry(original, model(true, doc => {
    doc.bufferViews[0].byteLength--;
  })), /accessor/);
  const bad = (_, bytes) => { bytes[48] = 4; };
  assert.throws(() => compareGeometry(model(false, bad), model(true, bad)), /indices/);
});
