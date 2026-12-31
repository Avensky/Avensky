import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { splitRoadWheels } from "../src/vehicles/tools/packedRoadWheels.ts";

const patrol = {
  id: "stage-nissan-gt-r-black-edition", file: process.env.AVENSKY_PATROL_GLB, axles: [1.4, -1.4],
  parts: [["tire", 3360, 14400], ["rim", 14047, 39060], ["breaks", 2560, 4800], ["Caliper", 1071, 2952]],
};
const semi = {
  id: "stage-semi-truck-white-trailer", file: process.env.AVENSKY_SEMI_GLB, axles: [6.2, 2.8, -2.8, -4, -5.3, -6.5],
  parts: [["TR2x_027_tire", 17728, 88560], ["TR2x_002_rim", 38252, 171900]],
};

// Tiny triangles repeated to match the export signatures, with off-axis rims.
function fixture({ parts, axles }) {
  const root = new Group();
  for (const [name, vertices, indices] of parts) {
    const geometry = new BufferGeometry(), positions = new Float32Array(vertices * 3);
    const y = name.includes("rim") ? .404 : .4;
    const corners = axles.flatMap(z => [-1, 1].flatMap(x => [x, y-.1, z, x, y+.1, z-.1, x, y+.1, z+.1]));
    for (let i = 0; i < positions.length; i++) positions[i] = corners[i % corners.length];
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setIndex(Array.from({length: indices}, (_, i) => i % (corners.length / 3)));
    root.add(new Mesh(geometry, Object.assign(new MeshBasicMaterial(), { name })));
  }
  return root;
}

function triangles(mesh) {
  const indices = mesh.geometry.index.array;
  return Array.from({ length: indices.length / 3 }, (_, i) => indices.subarray(i * 3, i * 3 + 3).join(","));
}

function verify(scene, model) {
  const root = scene.clone(true), steering = new Group();
  const hubs = splitRoadWheels(root, model.id, steering);
  assert.equal(hubs.length, model === patrol ? 4 : 10);
  const second = splitRoadWheels(scene.clone(true), model.id, new Group());
  assert.equal(second[0].spin.children[0].geometry, hubs[0].spin.children[0].geometry);
  assert.notEqual(second[0].spin, hubs[0].spin);
  for (const [name] of model.parts) {
    const original = findParts(scene, name)[0];
    const spares = findParts(root, name);
    assert.equal(spares.length, model === semi ? 1 : 0);
    if (spares.length) assert.ok(new Box3().setFromObject(spares[0]).max.z < -5.88);
    const pieces = [...spares, ...findParts(steering, name)];
    for (const part of pieces) assert.equal(part.geometry.attributes.position, original.geometry.attributes.position);
    assert.deepEqual(pieces.flatMap(triangles).sort(), triangles(original).sort());
  }
  for (const [i, { pivot, spin, definition }] of hubs.entries()) {
    assert.equal(definition.steers, i < 2);
    assert.equal(definition.left, i % 2 === 0);
    assert.ok(Math.abs(definition.center[2] - model.axles[Math.floor(i / 2)]) < .1);
    assert.equal(spin.children.length, model === patrol ? 3 : 2);
    if (model === patrol) assert.equal(findParts(pivot, "Caliper")[0].parent, pivot);
    if (definition.steers) pivot.rotation.y = .4;
    for (const mesh of spin.children) {
      const { attributes, index } = mesh.geometry, bounds = new Box3(), point = new Vector3();
      for (const j of index.array) bounds.expandByPoint(point.fromBufferAttribute(attributes.position, j));
      for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        spin.rotation.x = angle;
        const center = pivot.worldToLocal(mesh.localToWorld(bounds.getCenter(point)));
        assert.ok(Math.hypot(center.y, center.z) < 1e-6, mesh.material.name);
      }
    }
  }
}

function findParts(root, name) {
  const parts = [];
  root.traverse(node => { if (node.material?.name === name) parts.push(node); });
  return parts;
}

for (const model of [patrol, semi]) {
  test(model.id + " partitions each triangle once and keeps the hub centered", () => verify(fixture(model), model));
  if (model.file) test(model.id + " installed wheel geometry", async () => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    verify((await loadVehicleGeometry(await readFile(model.file))).scene, model);
  });
}

test("a changed signature or a triangle crossing hubs leaves the whole vehicle intact", () => {
  for (const invalid of ["signature", "triangle"]) {
    const root = fixture(patrol), steering = new Group(), parts = root.children.slice();
    const last = parts.at(-1);
    if (invalid === "signature") last.material.name = "unknown";
    else last.geometry.index.setX(0, 3);
    assert.deepEqual(splitRoadWheels(root, patrol.id, steering), []);
    assert.deepEqual(root.children, parts);
    assert.equal(steering.children.length, 0);
  }
});
