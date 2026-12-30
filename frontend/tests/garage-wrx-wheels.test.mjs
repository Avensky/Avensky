import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { mountRallyWheels } from "../src/vehicles/tools/wrxRallyWheels.ts";

const vehicle = stagingTestVehicle("review-wrx-sti-sti");
const radius = vehicle.wheelRadius, tireWidth = radius * .76;

function fixture(driving = false) {
  const world = new Group(), root = new Group(), steering = driving ? new Group() : undefined;
  world.add(root);
  if (steering) world.add(steering);
  world.rotation.y = .8;
  world.position.set(4000, 14, -600);
  world.scale.setScalar(.77);
  const geometry = new BoxGeometry(tireWidth, 2 * radius, 2 * radius);
  geometry.computeBoundingBox();
  const stock = [], hubs = [];
  for (const [i, suffix] of ["", "001", "002", "003"].entries()) {
    const pivot = new Group(), spin = new Group(), brake = new Group();
    const side = i < 2 ? -1 : 1, front = i === 1 || i === 2;
    pivot.position.set(side * (front ? vehicle.frontTrack : vehicle.rearTrack) / 2, radius,
      front ? vehicle.frontAxle : vehicle.rearAxle);
    pivot.add(spin);
    steering?.add(pivot);
    brake.name = "WRX-wheelbrake" + (front ? "Ft" : "Bk") + (side < 0 ? "L" : "R");
    brake.position.copy(pivot.position);
    brake.position.z += .15;
    brake.add(new Mesh(), new Mesh());
    root.add(brake);
    if (front) {
      const wall = new Mesh(new BoxGeometry(.05, .45, .8), new MeshStandardMaterial({ name: "Dark Plastic.001" }));
      wall.geometry.computeBoundingBox();
      wall.position.set(.52 * side, radius, vehicle.frontAxle);
      wall.name = "Cylinder" + suffix;
      root.add(wall);
    }
    hubs.push({ pivot, spin, brake, side, front });
    stock.push(brake);
    for (const [part, name] of [["Tire","Tire Rubber"], ["Drum","Wheel Rim"], ["Rim","Wheel Rim"], ["Logo","Logo"]]) {
      const mesh = new Mesh(geometry, new MeshStandardMaterial({ name }));
      mesh.name = part + suffix;
      if (driving && part !== "Logo") spin.add(mesh);
      else {
        root.add(mesh);
        mesh.position.copy(pivot.position);
      }
      stock.push(mesh);
    }
  }
  return { root, steering, hubs, stock, world };
}

test("the gravel set keeps the factory axle centers, rolling radius and tread width envelope", () => {
  const { root, hubs, stock } = fixture();
  root.getObjectByName("Logo001").visible = false;
  const saved = stock.map(m => m.visible);
  const liner = root.getObjectByName("Cylinder001"), seat = liner.position.clone();
  const restore = mountRallyWheels(root);
  assert.ok(liner.position.x > seat.x);
  assert.ok(restore);
  const wheels = root.children.filter(m => m.name === "Rally wheel");
  assert.equal(wheels.length, 4);
  assert.equal(new Set(wheels.map(w => w.geometry)).size, 1);
  for (const { pivot, side } of hubs) {
    const wheel = wheels.find(w => w.position.distanceTo(pivot.position) < 1e-6);
    assert.ok(wheel);
    assert.ok(new Vector3(0, 0, 1).applyQuaternion(wheel.quaternion).x * side > .99);
  }
  const { geometry, scale, material } = wheels[0];
  const points = geometry.getAttribute("position"), v = new Vector3();
  let outer = 0, width = 0;
  for (let i = 0; i < points.count; i++) {
    v.fromBufferAttribute(points, i).multiply(scale);
    outer = Math.max(outer, Math.hypot(v.x, v.y));
    width = Math.max(width, Math.abs(v.z) * 2);
  }
  assert.ok(.998 * radius < outer && outer <= radius);
  assert.ok(.84 * tireWidth < width && width < .85 * tireWidth);
  assert.equal(geometry.groups.length, 5);
  assert.equal(geometry.groups.reduce((sum, g) => sum + g.count, 0), geometry.index.count);
  assert.ok(geometry.index.count / 3 < 5500);
  assert.ok(stock.filter(m => m.isMesh).every(m => !m.visible));
  let disposals = 0;
  for (const resource of [geometry, ...material]) resource.addEventListener("dispose", () => disposals++);
  restore();
  restore();
  assert.deepEqual(liner.position, seat);
  assert.equal(disposals, 1 + material.length);
  assert.deepEqual(stock.map(m => m.visible), saved);
  assert.ok(wheels.every(w => !w.parent));
});

test("rolling and steering use separate pivots and leave the other instance untouched", () => {
  const { root, steering, hubs, world } = fixture(true);
  const parked = fixture();
  const release = mountRallyWheels(parked.root);
  for (const { pivot, spin, front } of hubs) {
    if (front) pivot.rotation.y = -.43;
    spin.rotation.x = 1.4;
  }
  const restore = mountRallyWheels(root, steering);
  assert.ok(restore);
  assert.notEqual(steering.getObjectByName("Rally wheel").geometry, parked.root.getObjectByName("Rally wheel").geometry);
  for (const { pivot, spin, brake, front } of hubs) {
    const caliper = pivot.getObjectByName(brake.name), wheel = spin.getObjectByName("Rally wheel");
    assert.equal(wheel.parent, spin);
    assert.equal(caliper.parent, pivot);
    assert.equal(brake.visible, false);
    for (const angle of [-Math.PI / 4, -.62, 0, .62, Math.PI / 4]) {
      pivot.rotation.y = front ? angle : 0;
      spin.rotation.x += 1.2;
      world.updateMatrixWorld(true);
      if (front) {
        const side = Math.sign(pivot.position.x);
        const wall = root.getObjectByName(side < 0 ? "Cylinder001" : "Cylinder002");
        const edge = Math.abs(wall.position.x) + wall.geometry.parameters.width / 2;
        const local = root.matrixWorld.clone().invert().multiply(wheel.matrixWorld);
        const point = new Vector3(), points = wheel.geometry.attributes.position;
        let inner = Infinity;
        for (let i = 0; i < points.count; i++) {
          inner = Math.min(inner, side * point.fromBufferAttribute(points, i).applyMatrix4(local).x);
        }
        assert.ok(inner - edge > .005, "tread clears the liner across steering lock");
      }
      const fixed = pivot.worldToLocal(caliper.getWorldPosition(new Vector3()));
      assert.ok(fixed.distanceTo(new Vector3(0, 0, .15)) < 1e-6);
      assert.ok(wheel.getWorldPosition(new Vector3()).distanceTo(pivot.getWorldPosition(new Vector3())) < 1e-6);
    }
  }
  restore();
  for (const { pivot, brake } of hubs) {
    assert.equal(brake.visible, true);
    assert.equal(pivot.children.length, 1);
  }
  assert.ok(parked.root.getObjectByName("Rally wheel"));
  release();
});

test("an incomplete corner leaves every factory part intact", () => {
  for (const part of ["Drum003", "Rim002", "Tire001", "Logo", "WRX-wheelbrakeFtL"]) {
    const { root, steering, stock } = fixture(true);
    (root.getObjectByName(part) ?? steering.getObjectByName(part)).removeFromParent();
    assert.equal(mountRallyWheels(root, steering), undefined);
    assert.ok(stock.every(m => m.visible));
    assert.equal(steering.getObjectByName("Rally wheel"), undefined);
  }
});

test("the Rally inner arch returns clear a small bump without moving outer paint or the parked donor", () => {
  const { root, steering, world } = fixture(true);
  const paint = new MeshStandardMaterial({ name: "Car Paint" });
  const panels = [
    ["FrontSide", 4728, 24816, 1.394], ["Front", 5046, 28992, 1.394],
    ["Back_Roof", 2763, 15024, -1.394], ["Plane123", 2309, 12240, -1.394],
  ].map(([name, count, indices, z]) => {
    const source = new BufferGeometry();
    const position = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    position.setXYZ(0, -.75, .776, z).setXYZ(1, .75, .776, z).setXYZ(2, .88, .78, z);
    source.setAttribute("position", position);
    source.setIndex(new Array(indices).fill(0));
    const panel = new Mesh(source, paint);
    panel.name = name;
    root.add(panel);
    return { panel, source };
  });
  world.updateMatrixWorld(true);
  const release = mountRallyWheels(root, steering);
  assert.ok(release);
  let disposed = 0;
  for (const { panel, source } of panels) {
    const before = source.attributes.position, after = panel.geometry.attributes.position;
    assert.notEqual(panel.geometry, source);
    assert.equal(panel.material, paint);
    for (const i of [0, 1]) {
      assert.ok(before.getY(i) < radius * 2 + .002);
      assert.ok(after.getY(i) > radius * 2 + .015);
    }
    assert.equal(after.getY(2), before.getY(2));
    panel.geometry.addEventListener("dispose", () => disposed++);
  }
  release();
  release();
  assert.equal(disposed, 4);
  for (const { panel, source } of panels) assert.equal(panel.geometry, source);
});
