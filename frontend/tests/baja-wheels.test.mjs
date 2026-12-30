import assert from "node:assert/strict";
import test from "node:test";
import { CylinderGeometry, Group, Mesh, Vector3 } from "three";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { bajaHubHeight, fitBajaCoilovers, updateBajaSuspension } from "../src/vehicles/tools/bajaWheels.ts";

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
  const partial = fixture(), untouched = new Group();
  partial.getObjectByName("RL_Halfshaft").removeFromParent();
  assert.equal(normalizedWheels(partial, baja, untouched).length, 0);
  assert.equal(untouched.children.length, 0);
  assert.equal(partial.getObjectByName("FR_Roll").parent.name, "Tire_Empty_Front_Right");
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

test("TT27 follows the server rest plane with independent bump and droop on either chassis revision", () => {
  const root = fixture(), hubs = normalizedWheels(root, baja, new Group());
  const travel = [-.125, .145, .155, -.029];
  const rest = .47 - baja.originY;
  for (const [i, { pivot, definition }] of hubs.entries()) {
    const y = definition.center[1], d = travel[i];
    const target = bajaHubHeight(y, rest + d, baja.originY, baja.wheelRadius, rest);
    updateBajaSuspension(pivot, target);
    for (const r of [baja.wheelRadius, .47]) {
      assert.ok(Math.abs(bajaHubHeight(y, r - baja.originY + d, baja.originY, r) - target) < 1e-8);
    }
    assert.equal(bajaHubHeight(y, -10, baja.originY, .47), y - .125);
    assert.equal(bajaHubHeight(y, 10, baja.originY, .47), y + .155);
    assert.equal(bajaHubHeight(y, NaN, baja.originY, .47), y);
  }
  hubs.forEach(({ pivot, definition }, i) => {
    assert.ok(Math.abs(pivot.position.y - definition.center[1] - travel[i]) < 1e-8);
  });
});

// Run on a private host with the registered derivative. No model data in Git.
const detailFile = process.env.AVENSKY_BAJA_DETAIL_GLB;
test("mounted TT27 shock seats, cross pins and wishbones stay connected throughout 280 mm of travel",
  { skip: !detailFile }, async () => {
  const { readFile } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const [receipt] = JSON.parse(await readFile(new URL("../scripts/staging-baja-detail.json", import.meta.url)));
  const bytes = await readFile(detailFile);
  assert.equal(bytes.length, receipt.size);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), receipt.sha256);
  const { scene } = await loadVehicleGeometry(bytes);
  scene.updateMatrixWorld(true);
  const original = new Map();
  scene.traverse(o => original.set(o, o.matrix.clone()));
  const undo = fitBajaCoilovers(scene);
  assert.equal(typeof undo, "function");
  assert.equal(fitBajaCoilovers(scene), undefined);
  undo();
  scene.updateMatrixWorld(true);
  for (const [node, matrix] of original) assert.ok(matrix.equals(node.matrix));

  const root = scene.clone(true), steering = new Group();
  assert.ok(fitBajaCoilovers(root));
  root.updateMatrixWorld(true);
  const hubs = normalizedWheels(root, baja, steering);
  assert.equal(hubs.length, 4);
  for (const { definition, pivot } of hubs) {
    const tag = (definition.steers ? "F" : "R") + (definition.left ? "R_" : "L_");
    const part = name => root.getObjectByName(tag + name);
    const pin = part("Mount0128"), rod = part("Rod"), coil = part("Coil");
    const top = point(pin).lerp(tip(pin), .460 / pin.scale.y);
    const shaftOffset = tip(part("Halfshaft")).sub(point(pivot));
    const armOffset = tip(part("Upper0")).sub(point(part("Knuckle")));
    let length = Infinity;
    for (let mm = -125; mm <= 155; mm++) {
      const y = .47 + mm / 1000;
      updateBajaSuspension(pivot, y);
      assert.ok(Math.abs(pivot.position.y - y) < 1e-7);
      assert.ok(rod.scale.y < length && coil.scale.y > 0);
      length = rod.scale.y;
      near(point(rod), point(part("Lower1")).lerp(tip(part("Lower1")), .5));
      near(tip(rod), top);
      near(tip(part("Bypass")), top);
      near(tip(part("Foot")), point(coil));
      near(tip(coil), point(part("Hat")));
      near(tip(part("Upper1")), tip(part("Upper0")));
      near(tip(part("Upper0")).sub(point(part("Knuckle"))), armOffset);
      near(tip(part("Halfshaft")).sub(point(pivot)), shaftOffset);
    }
  }
});
