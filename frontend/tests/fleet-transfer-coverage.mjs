import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, RepeatWrapping, Texture } from "three";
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

function miataFixture(base = false, packed = true) {
  const release = "a".repeat(64);
  const directory = packed ? "staging-driving/" : "staging-evaluation/vehicles/normalized/";
  const options = { path: "/__staging-assets/" + release + "/models/" + directory };
  const materials = Array(50), bufferViews = Array(28), images = Array(12);
  materials[12] = { name: "RLA_miata_halo_L" };
  materials[21] = { name: "RLA_miata_brakelight" };
  materials[22] = { name: "RLA_miata_glass" };
  materials[32] = { name: "RLA_miata_highbeam_halo" };
  bufferViews[1] = { byteStride: 8, byteLength: packed ? 7956840 : 18014480 };
  images[0] = { bufferView: 16 };
  const json = { meshes: Array(147), nodes: Array(202), materials, bufferViews, images,
    accessors: Array(1076), textures: Array(12) };
  if (base) {
    const detached = [5, 6, 13, 16, 20, 26, 27, 28, 29, 30];
    [11, 13, 21, 25, 30, 38, 39, 40, 41, 42].forEach((node, n) => {
      const name = "accessory-" + n;
      json.nodes[node] = { name };
      json.meshes[detached[n]] = { name };
    });
  }
  const root = new Group(), map = new Texture(), material = new MeshStandardMaterial({ map });
  const uv = count => new BufferAttribute(new Float32Array(2 * count), 2);
  // Distribute the verified UV totals over the visible draws. Reserve
  // 680 vertices for the boot and put the remaining pairs on draw zero.
  const [count, sets, bytes] = base ? [137, 371, 15020936] : [147, 374, 15021552];
  const first = bytes / 8 - (sets - 1) * 5000 + 3 * (5000 - 680);
  const triples = sets - 1 - 2 * (count - 1);
  for (let i = 0; i < count; i++) {
    const n = !i ? first : i === 53 ? 680 : 5000;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(3 * n), 3));
    g.setAttribute("uv", uv(n));
    const extra = !i ? 1 : i <= triples ? 3 : 2;
    for (let j = 1; j <= extra; j++) g.setAttribute(j === 3 ? "texcoord_4" : "uv" + j, uv(n));
    root.add(new Mesh(g, material));
  }
  const run = (id, strip) => omitUnusedMiataCoordinates({ json, options }, root, id, strip);
  return { root, run, map, release, json };
}

test("secondary Miata coordinates stay in use on unknown releases, changed layouts or a second map channel", () => {
  const { root, run, map, release, json: { images } } = miataFixture();
  const first = root.children[0].geometry.attributes.uv;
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

test("Miata Base keeps secondary coordinates for a changed accessory layout or map channel", () => {
  const { root, run, release, json, map } = miataFixture(true);
  json.nodes[42].mesh = 30;
  run(release);
  assert.equal(miataCoordinates(root).extra, 371);
  delete json.nodes[42].mesh;
  map.channel = 1;
  run(release);
  assert.equal(miataCoordinates(root).extra, 371);
});

function checkShiftBoot(base, packed) {
  const { root, run, release, json } = miataFixture(base, packed);
  const boot = root.children[53], g = boot.geometry, sibling = root.children[97];
  const previous = sibling.geometry.attributes.uv;
  boot.name = "RLA_miata_shift_boot_M_RLA_miata_interior_leather_0";
  json.meshes[53] = { name: boot.name, primitives: [{ material: 8, indices: 302,
    attributes: { TEXCOORD_0: 300, TEXCOORD_1: 301, TANGENT: 298 } }] };
  json.materials[8] = { normalTexture: { index: 4 } };
  json.textures[4] = { source: 4 };
  const normalMap = new Texture();
  normalMap.wrapS = normalMap.wrapT = RepeatWrapping;
  boot.material = sibling.material = new MeshStandardMaterial({ name: "RLA_miata_interior_leather", normalMap });
  const { uv, uv1 } = g.attributes;
  uv1.setXY(0, 56.4554, 132.891);
  const tangent = new BufferAttribute(new Float32Array(680 * 4), 4);
  tangent.setXYZW(0, -.99983156, .0027, .018, 1);
  g.setAttribute("tangent", tangent);
  g.setIndex(Array(3840).fill(0));
  tangent.setW(0, -1);
  run(release, false);
  assert.equal(g.attributes.uv, uv);
  tangent.setW(0, 1);
  uv.setX(24, .2);
  run(release, false);
  assert.equal(g.attributes.uv, uv);
  uv.setX(24, 0);
  run(release, false);
  assert.equal(g.attributes.uv, uv1);
  assert.equal(g.attributes.uv1, uv);
  assert.equal(miataCoordinates(root).bytes, base ? 15020936 : 15021552);
  run(release);
  assert.equal(g.attributes.uv, uv1);
  assert.equal(g.attributes.tangent, tangent);
  assert.equal(sibling.geometry.attributes.uv, previous);
  assert.equal(normalMap.channel, 0);
  assert.equal(miataCoordinates(root).extra, 0);
}

for (const base of [false, true]) for (const packed of [false, true]) {
  const label = "Miata " + (base ? "Base" : "Modified") + (packed ? " driving" : " garage");
  test(label + " uses the shift boot leather UVs in both passes without moving other trim", () => {
    checkShiftBoot(base, packed);
  });
}
