import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Scene, Vector3 } from "three";
import { createRoadParts, isRoadPartDetached } from "../src/vehicles/damage/roadParts.ts";

const pos = node => node.getWorldPosition(new Vector3());
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-6, [a.toArray(), b.toArray()].join(" vs "));
const loose = scene => scene.children.filter(node => node.name.startsWith("road-debris-"));
function car(scene = new Scene()) {
  const root = new Group(), door = new Group();
  const left = new Mesh(new BoxGeometry(.2, .16, .18));
  left.position.set(.91, .86, .32);
  const right = left.clone();
  right.position.x *= -1;
  const front = new Mesh(new BoxGeometry(1.82, .54, .64));
  front.position.set(0, .36, 1.91);
  const rear = front.clone();
  rear.position.z *= -1;
  scene.add(root);
  root.add(door, right, front, rear);
  door.add(left);
  const rig = createRoadParts(root, { left: [left], right: [right], front: [front], rear: [rear] }, scene);
  return { root, scene, door, left, right, front, rear, rig };
}

test("two-bit slots are independent and initial snapshots, LOD swaps and reconnects never replay", () => {
  for (const [i, name] of ["left", "right", "front", "rear", "leftDoor", "rightDoor", "hood"].entries()) {
    for (let bits = 0; bits < 0x4000; ++bits) {
      const off = index => ((bits >> (2 * index)) & 3) === 3;
      assert.equal(isRoadPartDetached(bits, name), off(i) || (i < 2 && off(4 + i)));
    }
    for (const value of [undefined, null, NaN, Infinity, -1, 255.1, 0x4000])
      assert.equal(isRoadPartDetached(value, name), false);
  }
  const { scene, rig, left, right, front, rear } = car();
  rig.update(undefined, .1);
  rig.update(3 | (1 << 2) | (2 << 4) | (3 << 6), .1);
  assert.ok(!left.visible && !rear.visible && right.visible && front.visible);
  assert.equal(right.matrixAutoUpdate, true, "expired flex does not replay");
  assert.equal(front.matrixAutoUpdate, false, "a loose panel retains its offset");
  assert.equal(loose(scene).length, 0);
  rig.update(undefined, .1);
  rig.update(255, .1);
  assert.equal(loose(scene).length, 0);
  rig.dispose();
  const rebound = createRoadParts(scene.children[0], { left: [left] }, scene);
  rebound.update(255, .1);
  assert.equal(left.visible, false);
  assert.equal(loose(scene).length, 0);
  rebound.dispose();
  assert.ok(left.visible && right.visible && front.visible && rear.visible);
});

test("a brush folds both mirrors towards the tail without taking ownership of a moving door", () => {
  const { rig, door, left, right, scene } = car();
  const start = pos(left), other = pos(right);
  right.matrixAutoUpdate = false;
  rig.update(0, .1);
  rig.update(1 | (1 << 2), .09);
  assert.ok(pos(left).z < start.z - .03);
  assert.ok(pos(right).z < other.z - .03);
  assert.equal(left.parent, door);
  const folded = pos(left);
  door.rotation.y = 1;
  near(pos(left), folded.applyQuaternion(door.quaternion));
  rig.update(0, .03);
  near(pos(left), start.applyQuaternion(door.quaternion));
  near(pos(right), other);
  assert.equal(left.matrixAutoUpdate, true);
  assert.equal(right.matrixAutoUpdate, false);
  assert.equal(loose(scene).length, 0);
  rig.dispose();
});

test("a loose cover swings with one attached plate, then drops in world space as one assembly", () => {
  const { scene, root, rear, rig } = car();
  root.position.set(58, 13, -79);
  root.rotation.y = Math.PI / 2;
  const plate = new Mesh(new BoxGeometry(.31, .16, .01));
  plate.name = "custom-rear-plate";
  plate.position.set(.18, .09, -.325);
  rear.add(plate, new PerspectiveCamera());
  const home = pos(rear), plateRest = pos(plate);
  rig.update(0, .1);
  rig.update(2 << 6, .08);
  assert.ok(pos(rear).y < home.y - .02);
  assert.equal(plate.matrixAutoUpdate, true);
  const location = pos(plate);
  near(location, rear.localToWorld(plate.position.clone()));
  rig.update(3 << 6, 0);
  const [debris] = loose(scene);
  assert.equal(debris.children.length, 2, "camera is never cloned");
  const dropped = debris.getObjectByName("custom-rear-plate");
  near(pos(dropped), location);
  assert.equal(dropped.geometry, plate.geometry);
  assert.equal(dropped.material, plate.material);
  assert.equal(rear.visible, false);
  root.position.set(-540, 40, -220);
  for (let i = 0; i < 120; ++i) rig.update(3 << 6, 1/60);
  assert.ok(pos(debris).x < home.x - .7 && pos(debris).x > home.x - 4);
  assert.ok(pos(debris).y > 13 && pos(debris).y < 13.6);
  const settled = pos(debris);
  rig.update(3 << 6, .2);
  near(pos(debris), settled);
  rig.update(3 << 6, 6);
  assert.equal(loose(scene).length, 0);
  assert.ok(!rear.visible);
  rig.update(3 << 6, .05);
  assert.equal(loose(scene).length, 0);
  root.position.set(58, 13, -79);
  rig.update(0, .1);
  near(pos(plate), plateRest);
  assert.ok(rear.visible && rear.matrixAutoUpdate);
  rig.dispose();
});

test("a released mirror only uses its indexed faces, bounces at the supplied height and expires", () => {
  const { scene, rig, left } = car();
  // Leave one extreme vertex unused in the shared attribute.
  const shape = new BoxGeometry(.2, .2, .2);
  const index = shape.index.array;
  const last = shape.attributes.position.count - 1;
  for (let i = 0; i < index.length; i++) if (index[i] === last) index[i] = 0;
  shape.attributes.position.setXYZ(last, 999, 999, 999);
  left.geometry = shape;
  rig.update(0, .1);
  rig.update(3, 0, -.5);
  const [piece] = loose(scene);
  near(pos(piece), left.position);
  const heights = [];
  for (let i = 0; i < 90; ++i) {
    rig.update(3, 1/60, 550);
    assert.equal(loose(scene).length, 1);
    heights.push(piece.position.y);
  }
  assert.ok(Math.min(...heights) >= -.401);
  assert.ok(heights.some((y, i) => i > 20 && y < -.15 && y > heights[i-1]), "ground bounce");
  rig.update(3, 3);
  assert.equal(loose(scene).length, 0);
  rig.dispose();
});

test("panels land on the original incline or bank after the vehicle drives away", () => {
  for (const [pitch, roll, count, side] of [[-.29, 0, 4, .8], [0, .32, 3, .8], [.14, -.17, 4, -.8]]) {
    const { scene, root, right, front } = car();
    const parent = new Group();
    parent.position.set(82, 15, -103);
    parent.rotation.set(pitch, 1.2, roll, "YXZ");
    scene.add(parent);
    parent.add(root);
    root.position.y = .12; // Visual origin above the road under suspension travel.
    const normal = new Vector3(0, 1, 0).applyQuaternion(parent.quaternion);
    const origin = pos(parent);
    const wheels = ["fr", "rl", "fl", "rr"].map((id, i) => ({
      id, grounded: i < count, radius: .32,
      position: parent.localToWorld(new Vector3(id[1] === "l" ? side : -side, i < count ? .32 : 1,
        id[0] === "f" ? 1.32 : -1.32)).toArray(),
    }));
    const hood = new Mesh(new BoxGeometry(1.5, .1, 1.14));
    hood.position.set(0, .77, 1.38);
    const door = new Mesh(new BoxGeometry(.16, .93, 1.35));
    door.position.set(.78, .67, .05);
    root.add(hood, door);
    const rig = createRoadParts(root, { right: [right], front: [front], leftDoor: [door], hood: [hood] }, scene);
    const bits = (3 << 2) | (3 << 4) | (3 << 8) | (3 << 12);
    rig.update(0, 0);
    rig.update(bits, 0, wheels);
    parent.position.set(-200, 80, 37);
    parent.rotation.set(0, 0, 0);
    for (const wheel of wheels) wheel.position.fill(NaN);
    const flying = scene.getObjectByName("road-debris-hood").children[0];
    const vertices = flying.geometry.attributes.position;
    for (let i = 0; i < 180; ++i) {
      rig.update(bits, 1/60, wheels);
      flying.updateWorldMatrix(true, false);
      for (let k = 0; k < vertices.count; ++k) {
        const point = new Vector3().fromBufferAttribute(vertices, k).applyMatrix4(flying.matrixWorld);
        assert.ok(point.sub(origin).dot(normal) >= -1e-6, "the hood never clips through the slope");
      }
    }
    for (const [key, thickness] of [["right", .16], ["front", .64], ["leftDoor", .16], ["hood", .1]]) {
      const part = scene.getObjectByName("road-debris-" + key);
      const settled = pos(part);
      assert.ok(Math.abs(pos(part).sub(origin).dot(normal) - thickness/2) < .01, key);
      rig.update(bits, .1);
      near(pos(part), settled);
    }
    rig.dispose();
    assert.equal(loose(scene).length, 0);
  }
});

test("grounded skid contacts supply a plane, invalid contacts and rollovers fall back to level", () => {
  const normal = new Vector3(.25, 1, -.21).normalize();
  const hit = [0, 7.8, 0, ...normal.toArray(), .4];
  for (const [grounded, roll, contact, valid] of [
    [true, 0, hit, true], [false, .3, hit, false], [true, Math.PI, hit, false],
    [true, .3, [0, 7.8, 0, 1, 0, 0, .5], false], [true, .3, hit.with(1, NaN), false],
    [true, .3, hit.with(3, Infinity), false], [true, .3, hit.with(0, 550), false],
  ]) {
    const { scene, root, rig } = car();
    root.position.y = 8;
    root.rotation.z = roll;
    rig.update(0, 0);
    rig.update(3, 0, [{ id: "fl", grounded, tire_contact: contact }]);
    for (let i = 0; i < 130; ++i) rig.update(3, 1/60);
    const [piece] = loose(scene);
    const expectedUp = valid ? normal : new Vector3(0, 1, 0);
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(piece.quaternion).dot(expectedUp) > .9999);
    const height = pos(piece).sub(new Vector3(0, valid ? 7.8 : 8, 0)).dot(expectedUp);
    assert.ok(Math.abs(height - .08) < .002);
    rig.dispose();
  }
});

test("scene cap is shared by cars, cleanup releases slots and respects source visibility and ownership", () => {
  const scene = new Scene();
  const cars = Array.from({ length: 4 }, () => car(scene));
  for (const { rig } of cars) {
    rig.update(0, .05);
    rig.update(255, .05);
  }
  assert.equal(loose(scene).length, 8);
  assert.ok(cars.every(car => !car.front.visible && !car.left.visible));
  cars[0].rig.dispose();
  assert.equal(loose(scene).length, 4);
  cars[0].rig.update(255, .1);
  assert.ok(cars[0].left.visible);
  cars[3].rig.update(0, .1);
  cars[3].rig.update(255, .1);
  assert.equal(loose(scene).length, 8);
  for (const { rig } of cars) rig.dispose();
  assert.equal(loose(scene).length, 0);
  const mesh = new Mesh(new BoxGeometry());
  mesh.visible = false;
  scene.add(mesh);
  const rig = createRoadParts(scene, { right: [mesh] }, scene);
  rig.update(0, .1);
  rig.update(255, .1);
  rig.dispose(); rig.dispose();
  assert.equal(mesh.visible, false);
  assert.equal(loose(scene).length, 0);
});

test("doors swing outwards, carrying the attached mirror and leaving an independently missing one behind", () => {
  const { root, scene, left, right } = car();
  const driver = new Mesh(new BoxGeometry(.16, .93, 1.35));
  driver.position.set(.78, .67, .05);
  const passenger = driver.clone();
  passenger.position.x *= -1;
  root.add(driver, passenger);
  const rig = createRoadParts(root, {
    left: [left], right: [right], leftDoor: [driver], rightDoor: [passenger],
  }, scene);
  const driverHome = pos(driver), passengerHome = pos(passenger), mirrorHome = pos(left);
  const pair = (2 << 8) | (2 << 10);
  const lostDoor = (3 << 8) | (3 << 10);
  assert.ok(isRoadPartDetached(lostDoor, "leftDoor") && isRoadPartDetached(lostDoor, "left"));
  assert.ok(!isRoadPartDetached(pair, "left") && !isRoadPartDetached(pair, "rightDoor"));
  rig.update(3 << 2, 0); // passenger mirror had already broken before joining
  rig.update(pair | (3 << 2), .08);
  assert.ok(pos(driver).x > driverHome.x + .2 && pos(passenger).x < passengerHome.x - .2);
  assert.ok(pos(left).x > mirrorHome.x + .1 && !right.visible);
  assert.ok(Math.abs(pos(left).distanceTo(pos(driver)) - mirrorHome.distanceTo(driverHome)) < 1e-6);
  rig.update(pair | (3 << 2) | 2, .1); // loose mirror on a loose door
  const before = pos(left);
  rig.update(lostDoor | (3 << 2) | 2, 0);
  assert.ok(!left.visible && !right.visible && !driver.visible && !passenger.visible);
  assert.equal(loose(scene).length, 2);
  const carrying = scene.getObjectByName("road-debris-leftDoor");
  const other = scene.getObjectByName("road-debris-rightDoor");
  assert.equal(carrying.children.length, 2);
  assert.equal(other.children.length, 1);
  near(pos(carrying.children[1]), before);
  rig.update(lostDoor | 15, .1);
  assert.equal(loose(scene).length, 2, "no separate debris for a mirror already gone with a door");
  assert.ok(carrying.position.x > driverHome.x && other.position.x < passengerHome.x);
  rig.update(0, .1);
  assert.equal(loose(scene).length, 0);
  near(pos(left), mirrorHome);
  near(pos(driver), driverHome);
  assert.ok(right.visible && passenger.visible);
  rig.dispose();
});

test("hood hinges at the cowl, clears the cabin in flight and leaves no stale mesh after a reset", () => {
  const { root, scene } = car();
  const hood = new Mesh(new BoxGeometry(1.5, .1, 1.14));
  hood.position.set(0, .77, 1.38);
  root.add(hood);
  const rig = createRoadParts(root, { hood: [hood] }, scene);
  const hinge = () => hood.localToWorld(new Vector3(0, 0, -.57));
  const rest = pos(hood), cowl = hinge();
  rig.update(0, .016);
  rig.update(1 << 12, .1);
  near(hinge(), cowl);
  assert.ok(pos(hood).y > rest.y + .1);
  rig.update(2 << 12, .1);
  near(hinge(), cowl);
  const lifted = pos(hood);
  rig.update(3 << 12, 0);
  assert.ok(!hood.visible);
  const [flying] = loose(scene);
  near(pos(flying.children[0]), lifted);
  for (let i = 0; i < 30; i++) rig.update(3 << 12, 1/60);
  assert.ok(pos(flying).y > 2 && pos(flying).z < 0, "flies up and back");
  for (let i = 0; i < 100; i++) rig.update(3 << 12, 1/60);
  assert.ok(pos(flying).y < .065 && pos(flying).z < -2.2, "lands flat behind the car");
  rig.update(undefined, .1);
  near(pos(hood), rest);
  assert.ok(hood.visible && hood.matrixAutoUpdate);
  assert.equal(loose(scene).length, 0);
  rig.update(3 << 12, .016);
  assert.ok(!hood.visible);
  assert.equal(loose(scene).length, 0);
  rig.dispose();
});


test("a loose low splitter can sag without clipping the road", () => {
  const { rig, front } = car();
  front.position.y = .305;
  rig.update(0, .016);
  for (let i = 0; i < 60; i++) {
    rig.update(2 << 4, 1 / 60);
    const lip = front.localToWorld(new Vector3(.91, -.27, .32));
    assert.ok(lip.y >= 0 && lip.y < .035);
  }
  rig.dispose();
  assert.ok(front.matrixAutoUpdate);
});
