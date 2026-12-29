import assert from "node:assert/strict";
import test from "node:test";
import { CylinderGeometry, Group, Mesh, Vector3 } from "three";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { updateBajaSuspension } from "../src/vehicles/tools/bajaWheels.ts";

const baja = stagingTestVehicle("review-tacoma-baja");
const group = name => Object.assign(new Group(), { name });
const point = node => node.getWorldPosition(new Vector3());
const tip = node => node.localToWorld(new Vector3(0, 1, 0));
const near = (a, b) => assert.ok(a.distanceTo(b) < 1e-7, `${a.toArray()} vs ${b.toArray()}`);

function fixture() {
  const root = group("TT27_Sprung").add(group("SPARE_L"), group("SPARE_R"));
  root.position.y = .25;
  for (const axle of ["Front", "Rear"]) for (const side of ["Left", "Right"]) {
    const sign = side === "Left" ? 1 : -1, z = axle === "Front" ? 1.5 : -1.5;
    const tag = axle[0] + side[0] + "_";
    const wheel = group("Tire_Empty_" + axle + "_" + side);
    wheel.position.set(sign, .25, z);
    wheel.add(group("Wheel_" + axle + "_" + side + "_Brake"),
      group(tag + "Roll").add(group(tag + "Wheel"), group(tag + "Rally_blocks")));
    const parts = group(tag + "Suspension");
    const link = (name, x, y, length, horizontal = false) => {
      const node = group(tag + name);
      node.position.set(sign * x, y, z);
      node.scale.y = length;
      if (horizontal) node.rotation.z = -sign * Math.PI / 2;
      parts.add(node);
    };
    for (const n of [0, 1]) {
      link("Lower" + n, .2, .15, .6, true);
      link("Upper" + n, .2, .35, .6, true);
    }
    link("Knuckle", .8, .15, .2);
    link("Halfshaft", .2, .25, .8, true);
    link("Rod", .7, .15, .8);
    link("Coil", .7, .2, .7);
    link("Foot", .7, .15, .05);
    link("Bypass", .7, .55, .4);
    link("Hat", .7, .9, .05);
    root.add(wheel, parts);
  }
  return root;
}

test("Baja steers the brakes, rolls both tire layers and articulates each corner independently", () => {
  const root = fixture(), steering = new Group();
  const hubs = normalizedWheels(root, baja, steering);
  assert.equal(hubs.length, 4);
  for (const { definition, pivot, spin } of hubs) {
    const { steers, left } = definition;
    const axle = steers ? "Front" : "Rear", side = left ? "Right" : "Left";
    const tag = axle[0] + side[0] + "_";
    const rest = new Vector3(left ? -1 : 1, .5, steers ? 1.5 : -1.5);
    near(point(pivot), rest);
    const brake = pivot.getObjectByName(`Wheel_${axle}_${side}_Brake`);
    pivot.rotation.y = steers ? .3 : 0;
    spin.rotation.x = 1;
    steering.updateMatrixWorld(true);
    assert.ok(brake.matrixWorld.equals(pivot.matrixWorld));
    for (const name of ["Wheel", "Rally_blocks"]) {
      assert.ok(spin.getObjectByName(tag + name).matrixWorld.equals(spin.matrixWorld));
    }
    const part = name => root.getObjectByName(tag + name);
    const top = tip(part("Rod"));
    for (const [target, y] of [[.6, .6], [5, .73], [-5, .22], [.5, .5]]) {
      updateBajaSuspension(pivot, target);
      assert.ok(Math.abs(pivot.position.y - y) < 1e-7);
      near(tip(part("Lower0")), point(part("Knuckle")));
      near(tip(part("Upper1")), tip(part("Knuckle")));
      near(tip(part("Halfshaft")), point(pivot));
      near(tip(part("Rod")), top);
      near(tip(part("Bypass")), top);
      near(tip(part("Foot")), point(part("Coil")));
      near(tip(part("Coil")), point(part("Hat")));
    }
    near(point(pivot), rest);
  }
  for (const name of ["SPARE_L", "SPARE_R"]) assert.equal(root.getObjectByName(name).parent, root);
});

test("Baja falls back atomically on incomplete rigs and leaves unrelated vehicles alone", () => {
  for (const vehicle of [baja, stagingTestVehicle("review-tacoma-trd-pro-2024")]) {
    const root = fixture(), steering = new Group();
    if (vehicle === baja) root.getObjectByName("RL_Roll").removeFromParent();
    assert.equal(normalizedWheels(root, vehicle, steering).length, 0);
    assert.equal(steering.children.length, 0);
    assert.ok(root.getObjectByName("FL_Roll"));
  }
  const legacy = new Group(), steering = new Group();
  const geometry = new CylinderGeometry(baja.wheelRadius, baja.wheelRadius, .24, 32).rotateZ(Math.PI / 2);
  for (const axle of ["front", "rear"]) for (const side of [-1, 1]) {
    const tire = new Mesh(geometry);
    tire.position.set(side * baja[axle + "Track"] / 2, baja.wheelRadius, baja[axle + "Axle"]);
    legacy.add(tire);
  }
  legacy.updateMatrixWorld(true);
  const hubs = normalizedWheels(legacy, baja, steering);
  assert.equal(hubs.length, 4);
  for (const { pivot, definition } of hubs) {
    updateBajaSuspension(pivot, .7);
    near(pivot.position, new Vector3(...definition.center));
  }
});
