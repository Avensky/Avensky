import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Raycaster, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { mountAnimalCarrier } from "../src/vehicles/valley/animalCarrier.ts";

function fixture() {
  const root = new Group(), cabin = new Group(), body = new Group();
  cabin.name = "Interior_Assembly";
  body.name = "Valley_Paint";
  const g = new BufferGeometry();
  const p = new Float32BufferAttribute(new Float32Array(90*3), 3);
  p.setY(73, .668033);
  p.setZ(79, -.814155);
  g.setAttribute("position", p).setIndex(Array(429).fill(0));
  const seat = new Mesh(g);
  seat.name = "Interior_2";
  seat.material.name = "Seats";
  cabin.add(seat);
  root.add(cabin, body);
  return { root, seat };
}

test("a carrier belongs to one service SUV copy and restores without touching its bench", () => {
  const { root, seat } = fixture();
  const other = root.clone(true);
  const original = seat.geometry, material = seat.material;
  const off = mountAnimalCarrier(root);
  const carrier = seat.getObjectByName("Animal Control carrier");
  assert.ok(off && carrier);
  assert.equal(other.getObjectByName(carrier.name), undefined);
  assert.equal(mountAnimalCarrier(root), undefined);
  assert.equal(carrier.geometry.groups.length, 0);
  assert.ok(carrier.geometry.index.count <= 2300*3);
  const otherOff = mountAnimalCarrier(other);
  const second = other.getObjectByName(carrier.name);
  assert.notEqual(second.geometry, carrier.geometry);
  let disposed = 0;
  for (const part of [carrier.geometry, carrier.material]) part.addEventListener("dispose", () => disposed++);
  off();
  const reset = mountAnimalCarrier(root);
  off();
  assert.equal(disposed, 2);
  assert.equal(seat.children.length, 1);
  assert.equal(other.getObjectByName(carrier.name), second);
  reset();
  otherOff();
  assert.equal(seat.children.length, 0);
  assert.equal(seat.geometry, original);
  assert.equal(seat.material, material);
});

test("an incompatible or incomplete bench cannot receive a carrier", () => {
  const { root, seat } = fixture();
  assert.equal(mountAnimalCarrier(new Group()), undefined);
  root.getObjectByName("Valley_Paint").removeFromParent();
  assert.equal(mountAnimalCarrier(root), undefined);
  const copy = fixture();
  copy.seat.geometry.attributes.position.setY(73, .5);
  assert.equal(mountAnimalCarrier(copy.root), undefined);
  assert.equal(seat.children.length + copy.seat.children.length, 0);
});

test("Valley carrier clears the stock meshes and both access gates show through the rear windows", {
  skip: !process.env.AVENSKY_VALLEY_GLB,
}, async () => {
  const { scene } = await loadVehicleGeometry(await readFile(process.env.AVENSKY_VALLEY_GLB));
  const stock = [];
  scene.traverse(node => { if (node.isMesh) stock.push(node); });
  const off = mountAnimalCarrier(scene);
  assert.ok(off);
  scene.updateMatrixWorld(true);
  const carrier = scene.getObjectByName("Animal Control carrier");
  const tree = new MeshBVH(carrier.geometry, { indirect: true });
  const inverse = carrier.matrixWorld.clone().invert();
  for (const part of stock) {
    const donor = part.geometry.clone();
    donor.boundsTree = new MeshBVH(donor, { indirect: true });
    assert.equal(tree.intersectsGeometry(donor, inverse.clone().multiply(part.matrixWorld)), false, part.name);
  }
  for (const side of [-1, 1]) {
    const ray = new Raycaster(new Vector3(side*1.3, 1.245, -.448), new Vector3(-side, 0, 0), 0, .73);
    const seen = ray.intersectObject(scene, true);
    assert.equal(seen[0].object.material.name, "Glass");
    assert.equal(seen.find(hit => hit.object.material.name !== "Glass")?.object, carrier);
  }
  off();
});
