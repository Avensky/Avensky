import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, PropertyBinding, Scene } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { mountLicensePlate } from "../src/vehicles/cosmetics/licensePlate.ts";
import { mountPartPaint } from "../src/vehicles/cosmetics/partFinish.ts";
import { pilotRoadParts } from "../src/vehicles/damage/pilotRoadParts.ts";
import { fitSupra1998 } from "../src/vehicles/damage/supra1998Fits.ts";
import { stagingModelScale } from "../src/vehicles/stagingModelScale.ts";
import { supra98Ground } from "../src/vehicles/tools/factoryWheelFit.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const model = "supra-1998";
const car = stagingTestVehicle("stage-supra-1998");
const bytes = await readFile(new URL("../public" + car.url, import.meta.url));
const skip = bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1";
const asset = skip ? undefined : (await loadVehicleGeometry(bytes)).scene;

function stagingCar(t) {
  const root = asset.clone(true), steering = new Group();
  root.updateMatrixWorld(true);
  for (const { name } of car.wheels) {
    const wheel = root.getObjectByName(PropertyBinding.sanitizeNodeName(name));
    steering.attach(wheel);
  }
  const body = new Group().add(root, steering);
  const scale = stagingModelScale(car.id);
  body.scale.setScalar(scale);
  body.position.y = -car.originY - supra98Ground * scale;
  const world = new Scene().add(body);
  t.after(prepareTrialSurfaces(car.id, root, steering));
  return { root, world };
}

function visible(root) {
  const meshes = [];
  root.traverseVisible(m => { if (m.isMesh) meshes.push(m); });
  return meshes;
}

function triangles(root) {
  return visible(root).reduce((n, m) => n + m.geometry.index.count / 3, 0);
}

function registration(root) {
  // Exercise the actual plate geometry and mount without a browser canvas.
  const noop = () => {}, canvas = {};
  canvas.getContext = () => ({
    canvas, beginPath: noop, roundRect: noop, fillRect: noop, arc: noop, clearRect: noop,
    clip: noop, fill: noop, stroke: noop, save: noop, restore: noop, fillText: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  });
  const original = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  try {
    return mountLicensePlate(root, model, { plateText: "A80" });
  } finally {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  }
}

test("A80 mirror caps and doors preserve the independent garage colors and all indices", { skip }, t => {
  const { root } = stagingCar(t);
  const before = visible(root), count = triangles(root);
  const fit = fitSupra1998(root);
  const paint = mountPartPaint(root, model);
  paint.update({ leftDoorColor: "#00ff00", rightDoorColor: "#0000ff", mirrorCapsColor: "#ff0000" });
  fit.sync();
  assert.equal(visible(root).length, before.length + 3);
  assert.equal(triangles(root), count);
  for (const [side, name] of [["left", "door_lf_ok001_3"], ["right", "door_rf_ok001_3"]]) {
    const source = root.getObjectByName(name);
    const painted = m => m.geometry.attributes === source.geometry.attributes;
    const mirror = fit.bindings[side].find(painted), door = fit.bindings[side + "Door"].find(painted);
    assert.ok(source.material.customProgramCacheKey().includes("part-coat-supra-1998"));
    assert.equal(mirror.material, source.material);
    assert.equal(door.material, source.material);
    const cap = mirror.geometry.index.array, skin = door.geometry.index.array;
    assert.ok(cap.every(i => i < 515) && skin.every(i => i >= 515));
    assert.deepEqual([...cap, ...skin], [...source.geometry.index.array]);
  }
  fit.dispose();
  paint.dispose();
  assert.deepEqual(visible(root), before);

  const changed = root.getObjectByName("door_rf_ok001_3");
  changed.geometry = changed.geometry.clone();
  changed.geometry.index.array.reverse();
  const invalid = fitSupra1998(root);
  assert.deepEqual(invalid.bindings, {}, "changed topology must never produce a partial fit");
  assert.deepEqual(visible(root), before);
  invalid.dispose();
  changed.geometry.dispose();
});

test("A80 releases seven assemblies, keeps fixed parts and restores the original scene", { skip }, t => {
  const { root, world } = stagingCar(t);
  const plate = registration(root);
  t.after(() => plate.dispose());
  const parts = pilotRoadParts(model);
  const tick = n => parts.update(root, world, n, .025);
  const before = visible(root), total = triangles(root);
  const glass = root.getObjectByName("stiv_r34_doorglass_L");
  assert.equal(glass.material.opacity, .32);
  const keys = ["left", "right", "front", "rear", "leftDoor", "rightDoor", "hood"];
  const counts = [834, 789, 3707, 1590 + 2, 1428 + 834, 1415 + 789, 1172];
  for (const [i, key] of keys.entries()) {
    const mask = 1 << (2 * i);
    tick(0);
    assert.deepEqual(visible(root), before, "intact model needs no extra draw ranges");
    tick(mask);
    tick(2 * mask);
    tick(3 * mask);
    const debris = world.getObjectByName("road-debris-" + key);
    assert.ok(debris, key);
    assert.equal(triangles(debris), counts[i], key);
    assert.equal(triangles(root), total - counts[i], key);
    if (key === "rear") {
      const original = root.getObjectByName("custom-rear-plate");
      assert.equal(debris.getObjectByName(original.name).material, original.material);
    }
    if (key === "leftDoor") {
      assert.equal(debris.getObjectByName(glass.name).material, glass.material);
      assert.ok(debris.getObjectByName("door_lf_ok001_2"), "mirror travels with door");
    }
    for (const fixed of ["bonnet_ok001_2", "bumper_r0001_1", "bumper_f0001_4", "bumper_r0001_4",
      "head_light001", "stiv_r34_windshield", "stiv_r34_tailgateglass", "int_2"]) {
      assert.ok(visible(root).includes(root.getObjectByName(fixed)), fixed);
    }
    parts.reset();
    tick(3 * mask);
    assert.equal(world.children.length, 1, "reconnect must not replay debris");
    assert.equal(triangles(root), total - counts[i]);
    tick(0);
    assert.deepEqual(visible(root), before);
  }
  tick(3);
  tick(3 | (3 << 8));
  assert.equal(triangles(world.getObjectByName("road-debris-leftDoor")), 1428, "no duplicate mirror");
  assert.equal(triangles(root), total - 1428 - 834);
  parts.reset();
  assert.deepEqual(visible(root), before);
  assert.equal(world.children.length, 1);
});


import { supra98DialGeometry, supra98Readings } from "../src/vehicles/cockpit/supra98Instruments.ts";
test("archive A80 dial faces follow the measured source dashboard and reject other geometry", {skip}, () => {
  const root=asset.clone(true), dash=root.getObjectByName("int");
  const original=dash.geometry, material=dash.material;
  const faces=supra98DialGeometry(root);
  assert.equal(faces?.length,2);
  for (const [i,face] of faces.entries()) {
    assert.equal(face.attributes.position.count,97);
    assert.equal(face.index.count,480);
    const p=face.attributes.position;
    assert.ok(Math.abs(p.getX(0)-[-.3216,-.2104][i])<1e-6);
    for(let j=0;j<p.count;j++) assert.ok(p.getZ(j)>.278&&p.getZ(j)<.40);
    face.dispose();
  }
  assert.equal(dash.geometry,original);assert.equal(dash.material,material);
  assert.equal(supra98DialGeometry(new Group()),undefined);
});
test("archive A80 gauges show actual mph and rpm, not stale or another vehicle's data",()=>{
  const sample={signal:"live",vehicleId:"STAGE-SUPRA-1998",speedKph:100,rpm:5500};
  assert.deepEqual(supra98Readings(sample),[62,5500]);
  assert.deepEqual(supra98Readings({...sample,signal:"stale"}),[null,null]);
  assert.deepEqual(supra98Readings({...sample,vehicleId:"BRZ"}),[null,null]);
  assert.deepEqual(supra98Readings({...sample,rpm:null,speedKph:NaN}),[null,null]);
  assert.deepEqual(supra98Readings({...sample,rpm:0,speedKph:0}),[0,0]);
});
