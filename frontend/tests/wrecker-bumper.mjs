import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BufferAttribute, BufferGeometry, Group, MeshStandardMaterial, SkinnedMesh } from "three";
import { fitWreckerBumper } from "../src/vehicles/tools/wreckerBumper.ts";

function fixture() {
  const root = new Group(), cab = new Group();
  cab.name = "towtruck_LOD0";
  root.add(cab);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(6403 * 3), 3));
  const index = new Uint16Array(15648).fill(11);
  index[3066 * 3] = 2638;
  index[3526 * 3 - 1] = 2913;
  index[3941 * 3] = 3580;
  geometry.setIndex(new BufferAttribute(index, 1));
  const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial({name: "Tow | body Material"}));
  cab.add(mesh);
  return {root, mesh, index, geometry};
}

test("no operation on other trucks or changed body topology", () => {
  assert.equal(fitWreckerBumper(new Group()), undefined);
  const {root, mesh, index, geometry} = fixture();
  mesh.material.name = "TRX";
  assert.equal(fitWreckerBumper(root), undefined);
  mesh.material.name = "Tow | body Material";
  index[3526 * 3 - 1]++;
  assert.equal(fitWreckerBumper(root), undefined);
  assert.equal(mesh.geometry, geometry);
  assert.equal(root.children.length, 1);
});

test("only the W09 bumper changes and its resources are released once", () => {
  const {root, mesh, index, geometry} = fixture();
  index.fill(0, 300, 453); // An earlier lamp repair must survive the swap.
  const before = index.slice();
  const cleanup = fitWreckerBumper(root);
  assert.ok(cleanup);
  assert.equal(fitWreckerBumper(root), undefined);
  assert.notEqual(mesh.geometry, geometry);
  assert.deepEqual(index, before);
  assert.deepEqual(mesh.geometry.index.array, before.slice().fill(0, 3066*3, 3526*3));

  const group = root.getObjectByName("AV09 recovery bumper");
  const box = new Box3().setFromObject(group, true);
  assert.ok(box.max.y < .694 && box.min.y > .4);
  assert.ok(box.max.z < 2.6746 && box.min.z > 2.19);
  assert.ok(Math.abs((box.max.x + box.min.x)/2 - .0173) < .0001);
  assert.equal(group.children.length, 4);
  const eyes = group.getObjectByName("Recovery bumper vermilion").geometry.attributes.position;
  for (let i=0; i<eyes.count; i++) assert.ok(Math.abs(eyes.getX(i)) > .46);
  assert.ok(group.children.reduce((n,m) => n + m.geometry.attributes.position.count/3, 0) < 10000);
  let released = 0;
  for (const resource of [mesh.geometry, ...group.children.flatMap(m => [m.material, m.geometry])]) {
    resource.addEventListener("dispose", () => released++);
  }
  cleanup();
  cleanup();
  assert.equal(released, 9);
  assert.equal(mesh.geometry, geometry);
  assert.equal(root.children.length, 1);
  const refit = fitWreckerBumper(root);
  assert.ok(refit);
  refit();
});
