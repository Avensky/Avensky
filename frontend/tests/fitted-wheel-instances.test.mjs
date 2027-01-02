import assert from "node:assert/strict";
import test from "node:test";
import { CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { applyGarageRims } from "../src/vehicles/cosmetics/garageRims.ts";
import { editWheels, initialWheels } from "../src/game/heroes/wheelStudio.ts";

function car() {
  const root = new Group(), hubs = [], slots = new Map();
  for (const z of [1.6, -1.6]) for (const x of [-.85, .85]) {
    const hub = new Group();
    hub.position.set(x, .32, z);
    hubs.push(hub);
    root.add(hub);
    for (const [name, radius] of [["wheel.001", .25], ["tyre.001", .34]]) {
      const material = new MeshStandardMaterial({name});
      const mesh = new Mesh(new CylinderGeometry(radius, radius, .24, 32).rotateZ(Math.PI / 2), material);
      mesh.castShadow = mesh.receiveShadow = true;
      slots.set(mesh, material);
      hub.add(mesh);
    }
  }
  return {root, hubs, slots};
}

const batches = root => root.getObjectsByProperty("isInstancedMesh", true);
const pivots = root => root.getObjectsByProperty("name", "Garage rim");
const fit = (root, setup = initialWheels("camaro")) =>
  applyGarageRims(root, "camaro", "factory", "factory", root, setup);

function checkTransforms(batch, wheels) {
  assert.equal(batch.count, wheels.length);
  const world = new Matrix4();
  wheels.forEach((wheel, index) => {
    batch.getMatrixAt(index, world);
    world.premultiply(batch.matrixWorld);
    for (let i = 0; i < 16; i++)
      assert.ok(Math.abs(world.elements[i] - wheel.matrixWorld.elements[i]) < 1e-6);
    assert.equal(wheel.layers.mask, 0, "no duplicate per-corner draws");
  });
}

test("matching fitted wheels share one buffer and follow steering, spin, suspension and visibility", () => {
  const {root, hubs, slots} = car();
  const release = fit(root);
  const [batch] = batches(root), wheels = pivots(root);
  assert.equal(batches(root).length, 1);
  assert.equal(batch.count, 4);
  assert.equal(batch.castShadow && batch.receiveShadow, true);
  assert.ok(wheels.every(w => w.geometry === batch.geometry && w.material === batch.material));
  const version = batch.instanceMatrix.version;
  root.position.set(502, 4, -128);
  root.rotation.set(.02, .41, .18);
  root.updateMatrixWorld(true);
  checkTransforms(batch, wheels);
  assert.equal(batch.instanceMatrix.version, version, "whole-car movement needs no upload");

  batch.computeBoundingBox();
  hubs[0].position.y += .32;
  hubs[0].rotation.set(-.81, .4, .03);
  hubs[1].rotation.set(2.11, .31, -.02);
  hubs[2].rotation.x = -1.5;
  root.updateMatrixWorld(true);
  assert.ok(batch.instanceMatrix.version > version);
  checkTransforms(batch, wheels);
  assert.ok(batch.boundingBox.containsPoint(hubs[0].position.clone().add(new Vector3(0, .28, 0))));

  hubs[1].visible = false;
  wheels[2].visible = false;
  root.updateWorldMatrix(true, true);
  checkTransforms(batch, [wheels[0], wheels[3]]);
  hubs[3].removeFromParent();
  root.updateMatrixWorld(true);
  checkTransforms(batch, [wheels[0]]);

  const owned = [batch, batch.geometry, ...batch.material];
  const disposals = owned.map(() => 0);
  owned.forEach((resource, i) => resource.addEventListener("dispose", () => disposals[i]++));
  release();
  release();
  assert.deepEqual(disposals, owned.map(() => 1));
  assert.equal(batches(root).length, 0);
  assert.ok(wheels.every(w => !w.parent));
  for (const [source, material] of slots) assert.equal(source.material, material);
});

test("styles, tread, width and axle-specific fits keep their own wheels and materials", () => {
  const {root} = car();
  for (const [target, patch] of [
    ["front", {face: "#d54611"}],
    ["rear", {tread: "mud"}],
    ["front", {rimWidth: 90}],
    ["both", {tireWidth: 110}], // Camaro applies different front and rear clearance limits.
  ]) {
    const release = fit(root, editWheels(initialWheels("camaro"), target, patch));
    const [front, rear] = batches(root);
    assert.deepEqual(batches(root).map(b => b.count), [2, 2]);
    assert.notEqual(front.material, rear.material);
    if (patch.face) {
      assert.equal(front.material[0].color.getHexString(), "d54611");
      assert.equal(rear.material[0].color.getHexString(), "dce2e6");
    }
    release();
    assert.equal(batches(root).length, 0);
  }
  const release = applyGarageRims(root, "camaro", "five", "#00ccde");
  assert.deepEqual(batches(root).map(b => [b.count, b.geometry.groups.length]), [[4, 2]]);
  release();
  assert.equal(pivots(root).length, 0);
});

test("different shadow flags, mirrored and sheared corners render independently", () => {
  const {root, hubs} = car();
  hubs[3].children[0].castShadow = false;
  const release = fit(root);
  const wheels = pivots(root), [batch] = batches(root);
  assert.equal(batch.count, 3);
  assert.equal(wheels[3].layers.mask, 1);
  hubs[0].scale.x = -1;
  hubs[1].scale.set(1.4, 1, 1);
  wheels[1].rotateX(.42);
  root.updateMatrixWorld(true);
  checkTransforms(batch, [wheels[2]]);
  assert.deepEqual(wheels.map(w => w.layers.mask), [1, 1, 0, 1]);
  hubs[0].scale.x = hubs[1].scale.x = 1;
  root.updateMatrixWorld(true);
  checkTransforms(batch, wheels.slice(0, 3));
  release();
});
