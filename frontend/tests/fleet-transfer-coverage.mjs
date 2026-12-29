import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { expandFleetModel } from "../src/assets/fleetTransferBytes.ts";
import { miataCoordinates, omitUnusedMiataCoordinates } from "../src/assets/miataCoordinates.ts";

test("driving model expansion verifies the transport, length and exact result", async () => {
  const raw = new TextEncoder().encode("glTF".repeat(16384));
  const compressed = Uint8Array.from(gzipSync(raw)).buffer;
  const digest = bytes => createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
  const pin = { size: compressed.byteLength, sha256: digest(compressed) };
  const spec = { pin, size: raw.length, sha256: digest(raw) };
  assert.deepEqual(new Uint8Array(await expandFleetModel(compressed, spec)), raw);
  await assert.rejects(expandFleetModel(compressed.slice(1), spec), /length mismatch/);
  const changed = compressed.slice(0);
  new Uint8Array(changed)[5] ^= 1;
  await assert.rejects(expandFleetModel(changed, spec), /checksum/);
  await assert.rejects(expandFleetModel(compressed, { ...spec, size: spec.size - 1 }), /Oversized/);
  await assert.rejects(expandFleetModel(compressed, { ...spec, size: spec.size + 1 }), /Incomplete/);
  await assert.rejects(expandFleetModel(compressed, { ...spec, sha256: pin.sha256 }), /checksum/);
});

test("secondary Miata coordinates stay in use on unknown releases, changed layouts or a second map channel", () => {
  const release = "a".repeat(64);
  const options = { path: "/__staging-assets/" + release + "/models/staging-driving/" };
  const materials = Array(50), bufferViews = Array(28), images = Array(12);
  materials[12] = { name: "RLA_miata_halo_L" };
  materials[21] = { name: "RLA_miata_brakelight" };
  materials[22] = { name: "RLA_miata_glass" };
  materials[32] = { name: "RLA_miata_highbeam_halo" };
  bufferViews[1] = { byteStride: 8, byteLength: 7956840 };
  images[0] = { bufferView: 16 };
  const json = { meshes: Array(147), nodes: Array(202), materials, bufferViews, images,
    accessors: Array(1076), textures: Array(12) };
  const root = new Group(), map = new Texture(), material = new MeshStandardMaterial({ map });
  const uv = count => new BufferAttribute(new Float32Array(2 * count), 2);
  for (let i = 0; i < 147; i++) {
    const n = i ? 5000 : 12694;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(3 * n), 3));
    g.setAttribute("uv", uv(n));
    const extra = !i ? 1 : i <= 81 ? 3 : 2;
    for (let j = 1; j <= extra; j++) g.setAttribute(j === 3 ? "texcoord_4" : "uv" + j, uv(n));
    root.add(new Mesh(g, material));
  }
  const first = root.children[0].geometry.attributes.uv;
  const run = id => omitUnusedMiataCoordinates({ json, options }, root, id);
  assert.equal(miataCoordinates(root).bytes, 15021552);
  run("wrong");
  assert.equal(miataCoordinates(root).extra, 374);
  images[0].bufferView = 10;
  run(release);
  assert.equal(miataCoordinates(root).extra, 374);
  images[0].bufferView = 16;
  map.channel = 1;
  run(release);
  assert.equal(miataCoordinates(root).extra, 374);
  map.channel = 0;
  run(release);
  assert.equal(miataCoordinates(root).extra, 0);
  assert.equal(miataCoordinates(root).primary, 147);
  assert.equal(root.children[0].geometry.attributes.uv, first);
});
