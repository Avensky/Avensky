import assert from "node:assert/strict";
import test from "node:test";
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { fitParkedPandem, pandemId, pandemWheels } from "../src/vehicles/tools/pandemWheels.ts";

const meshes = root => root.getObjectsByProperty("isMesh", true);
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, `${a.toArray()} vs ${b.toArray()}`);

// Repeat the export signatures using shared buffers. The tire bounds have
// an off-axis origin so spinning around the mesh origin would visibly wobble.
function fixture() {
  const source = new Group(), buffers = new Map();
  const materials = [0, 1, 2].map(i => {
    const material = new MeshStandardMaterial();
    material.userData.avenlab = { id: "material_" + i };
    return material;
  });
  const calipers = [[256, 732], [251, 732], [243, 744], [240, 744]];
  for (const [i, [vertices, indices]] of calipers.entries()) {
    const front = i < 2, sign = i % 2 ? 1 : -1;
    const socket = new Group();
    socket.position.set(sign * (front ? .78 : .83), .324, front ? 1.262 : -1.263);
    socket.rotation.z = sign * (front ? 3 : 2) * Math.PI / 180;
    socket.scale.x = sign;
    source.add(socket);
    function add(name, slot, count, size) {
      if (!buffers.has(count)) {
        const geometry = new BufferGeometry();
        const positions = new Float32Array(count * 3);
        if (name === "tire") positions.set([-.1336, -.3112, -.3412, .1436, .3312, .3012]);
        geometry.setAttribute("position", new BufferAttribute(positions, 3));
        geometry.setIndex(new BufferAttribute(new Uint16Array(size), 1));
        buffers.set(count, geometry);
      }
      const mesh = new Mesh(buffers.get(count), materials[slot]);
      mesh.name = i + "-" + name;
      if (slot === 0) mesh.matrixAutoUpdate = false;
      socket.add(mesh);
    }
    add("caliper", 0, vertices, indices);
    add("disc", 1, 111, 270);
    add("cap", 1, 16, 45);
    for (let j = 0; j < 10; j++) add("insert" + j, 1, 26, 72);
    add("tire", 1, 903, 4068);
    add("rim", 2, 56983, 150765);
  }
  source.updateMatrixWorld(true);
  return source;
}

function snapshot(root) {
  const saved = meshes(root).map(m => [m, m.parent, m.matrix.clone(), m.matrixAutoUpdate]);
  return () => {
    for (const [mesh, parent, matrix, auto] of saved) {
      assert.equal(mesh.parent, parent);
      assert.ok(mesh.matrix.equals(matrix));
      assert.equal(mesh.matrixAutoUpdate, auto);
    }
  };
}

test("Pandem restores parked transforms and matches all 60 road parts under a rotated platform", () => {
  const source = fixture(), parked = source.clone(true), road = source.clone(true);
  const plate = new Group().add(parked), steering = new Group();
  plate.position.set(34, 8, -6);
  plate.rotation.y = .49;
  plate.scale.setScalar(.8);
  const checkSource = snapshot(source), checkParked = snapshot(parked);
  const shared = new Set(meshes(source).flatMap(m => [m.material, m.geometry]));
  let disposed = 0;
  for (const asset of shared) asset.addEventListener("dispose", () => disposed++);
  const restore = fitParkedPandem(parked);
  assert.equal(typeof restore, "function");
  const hubs = normalizedWheels(road, stagingTestVehicle(pandemId), steering);
  assert.equal(hubs.length, 4);
  assert.equal(meshes(steering).length, 60);
  plate.updateMatrixWorld(true);
  steering.updateMatrixWorld(true);
  const inverse = parked.matrixWorld.clone().invert();
  for (const mesh of meshes(steering)) {
    const display = parked.getObjectByName(mesh.name), original = source.getObjectByName(mesh.name);
    assert.equal(display.parent, parked.children[Number(mesh.name[0])]);
    for (const copy of [mesh, display]) {
      assert.equal(copy.material, original.material);
      assert.equal(copy.geometry, original.geometry);
    }
    const local = inverse.clone().multiply(display.matrixWorld);
    assert.ok(local.elements.every((x, i) => Math.abs(x - mesh.matrixWorld.elements[i]) < 1e-7));
  }
  restore();
  checkParked();
  checkSource();
  assert.equal(disposed, 0);
});

test("Pandem tires stay centered under steering and spin while calipers only steer", () => {
  const steering = new Group(), hubs = pandemWheels(fixture(), steering);
  assert.equal(hubs.length, 4);
  steering.updateMatrixWorld(true);
  for (const [i, { definition, pivot, spin }] of hubs.entries()) {
    const front = i < 2, sign = i % 2 ? 1 : -1;
    const center = new Vector3(sign * (front ? .770 : .785), .277, front ? 1.215 : -1.223);
    assert.equal(definition.left, sign < 0);
    assert.equal(definition.steers, front);
    near(new Vector3(...definition.center), center);
    const brake = pivot.getObjectByName(i + "-caliper"), tire = spin.getObjectByName(i + "-tire");
    assert.equal(brake.parent, pivot);
    assert.equal(spin.children.length, 14);
    const box = tire.geometry.boundingBox.clone().applyMatrix4(tire.matrixWorld);
    near(box.getSize(new Vector3()), new Vector3(front ? .182 : .214, .554, .554));
    near(box.getCenter(new Vector3()), center);
    const parked = brake.matrixWorld.clone();
    // Inside-wheel steering exceeds the rack angle at full lock.
    const wheelbase = 2 * 1.2627, track = 1.5916, rack = .56;
    const fullLock = .2 * rack + .8 * Math.atan(wheelbase / (wheelbase / Math.tan(rack) - track / 2));
    if (front) {
      const halfWidth = box.getSize(new Vector3()).x / 2;
      const radius = box.getSize(new Vector3()).z / 2;
      const offset = Math.abs(pivot.position.x);
      assert.ok(offset + halfWidth < .864, "the stationary tire sits inside the flare");
      assert.ok(offset - halfWidth * Math.cos(fullLock) - radius * Math.sin(fullLock) > .528,
        "the inner tread clears the wheelhouse at full lock");
    }
    pivot.rotation.y = front ? sign * fullLock : 0;
    steering.updateMatrixWorld(true);
    const steered = brake.matrixWorld.clone();
    assert.equal(steered.equals(parked), !front);
    const before = spin.children.map(m => m.matrixWorld.clone());
    spin.rotation.x = 1.21;
    steering.updateMatrixWorld(true);
    assert.ok(brake.matrixWorld.equals(steered));
    spin.children.forEach((mesh, k) => assert.ok(!mesh.matrixWorld.equals(before[k])));
    near(tire.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(tire.matrixWorld), center);
    near(new Vector3().setFromMatrixColumn(tire.matrixWorld, 0).normalize(),
      new Vector3(sign, 0, 0).applyQuaternion(pivot.quaternion));
  }
});

test("a single changed corner rejects the whole fit without moving any parts", () => {
  const source = fixture();
  for (const change of [
    socket => socket.remove(socket.children[3]),
    socket => { socket.children[0].geometry = socket.children[0].geometry.clone().setIndex([0, 1, 2]); },
    socket => { socket.children[2].geometry = socket.children[1].geometry; },
    socket => { socket.children[1].material = socket.children[0].material; },
    socket => { socket.position.z += .08; },
    socket => { socket.rotation.z = .35; },
  ]) {
    const model = source.clone(true), steering = new Group();
    change(model.children[3]);
    model.updateMatrixWorld(true);
    const unchanged = snapshot(model);
    assert.equal(fitParkedPandem(model), undefined);
    assert.equal(pandemWheels(model, steering), undefined);
    assert.equal(steering.children.length, 0);
    unchanged();
  }
});
