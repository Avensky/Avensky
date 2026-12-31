import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3, Group } from "three";
import { buildFor, saveBuild, ridePayload } from "../src/net/rideSetup.ts";
import {
  chooseKit,
  editPart,
  engineStats,
  installEngine,
  installedEngine,
  projectBuild,
  sameEngine,
} from "../src/vehicles/engine/engineBuild.ts";
import { bindEngine, currentEngine, presentEngine } from "../src/vehicles/engine/enginePreview.ts";
import { enginePose } from "../src/vehicles/engine/enginePose.ts";
import { vehicleDetailViews } from "../src/game/preview/vehicleDetailViews.ts";
const bounds = new Box3(new Vector3(-1, 0, -2.3), new Vector3(1, 1.3, 2.3));
const stock = { kit: "factory", stages: {} };
test("hardware alternatives keep one boost stage, preserve installed parts, and stay local until applied", () => {
  saveBuild("brz", { stages: { tires: 1, aero: 2 }, gearbox: "sport" });
  const original = structuredClone(ridePayload("brz"));
  const single = chooseKit(installedEngine("brz"), "single");
  const twin = chooseKit(single, "twin");
  const blower = chooseKit(twin, "blower");
  assert.equal(engineStats("brz", twin).gain, 12);
  assert.deepEqual(engineStats("brz", single), engineStats("brz", blower));
  assert.deepEqual(ridePayload("brz"), original);
  assert.equal(sameEngine(single, twin), false);
  const setup = editPart("brz", twin, "intercooler", 2);
  assert.equal(engineStats("brz", setup).cooling, 20);
  installEngine("brz", setup);
  assert.equal(installedEngine("brz").kit, "twin");
  assert.equal(buildFor("brz").gearbox, "sport");
  assert.deepEqual(ridePayload("brz"), {
    ride: { ...original.ride, stages: { tires: 1, aero: 2, turbo: 1, intercooler: 2 } },
  });
  assert.equal(installedEngine("ae86").kit, "factory");
  installEngine("brz", chooseKit(setup, "factory"));
  assert.deepEqual(ridePayload("brz").ride.stages, { tires: 1, aero: 2, intercooler: 2 });
  assert.equal(buildFor("brz").induction, undefined);
});
test("legacy turbo stage and Performance reset agree with Engine", () => {
  saveBuild("ae86", { stages: { turbo: 2 } });
  assert.equal(installedEngine("ae86").kit, "single");
  const blower = chooseKit(installedEngine("ae86"), "blower");
  assert.equal(blower.stages.turbo, 2);
  installEngine("ae86", blower);
  saveBuild("ae86", { stages: { turbo: 1 } });
  assert.equal(installedEngine("ae86").kit, "blower");
  saveBuild("ae86", { stages: { turbo: 0 } });
  assert.equal(installedEngine("ae86").kit, "factory");
  assert.deepEqual(ridePayload("ae86"), {});
});
test("class limits, cooling and non-road exclusions apply even to programmatic edits", () => {
  const boost = chooseKit(stock, "twin");
  for (const [v, max, cap] of [
    ["cx30", 2, 32],
    ["brz", 3, 45],
  ]) {
    const stages = { turbo: max, nitrous: max, exhaust: max, intake: max, radiator: max, intercooler: max };
    const stats = engineStats(v, { kit: "twin", stages });
    assert.equal(stats.gain, cap);
    assert.equal(stats.capped, true);
    assert.equal(stats.cooling, max * 10);
    for (const n of [-1, max + 1, 1.5, NaN, Infinity]) {
      assert.throws(() => editPart(v, boost, "turbo", n));
      assert.throws(() => installEngine(v, { kit: "twin", stages: { turbo: n } }));
    }
  }
  assert.throws(() => installEngine("cx30", { kit: "factory", stages: { turbo: 1 } }));
  assert.throws(() => installEngine("cx30", { kit: "unknown", stages: { turbo: 1 } }));
  assert.throws(() => installEngine("louisiana", boost));
  assert.deepEqual(projectBuild("louisiana", { turbo: 3, intake: 2 }), projectBuild("louisiana", {}));
});
test("inspection uses an audited hinge or an in-body hood aperture, with matching camera targets", () => {
  for (const [v, hinge, stand] of [
    ["brz", true, false],
    ["camaro", true, false],
    ["supra", true, false],
    ["supra-1998", true, true],
    ["brz", false, true],
    ["ae86", false, true],
  ]) {
    const pose = enginePose(v, bounds, hinge),
      views = vehicleDetailViews(bounds, bounds, v, hinge);
    assert.equal(pose.mount === "cutaway", stand);
    assert.ok(bounds.containsPoint(pose.center));
    assert.equal(views.induction.at.z, pose.center.z);
    assert.ok(views.induction.span > views.compressor.span);
    assert.ok(views.compressor.eye.z > bounds.max.z);
  }
});
test("hardware stays scoped to the preview, reuses geometry, spins briefly and releases resources", () => {
  const vehicle = "brz",
    root = new Group();
  let frames = 0;
  const rig = bindEngine(root, vehicle, bounds, true, () => frames++);
  const publish = (setup, shot = "bay", pulse = 0) => presentEngine({ vehicle, shot, pulse, setup });
  const twin = chooseKit(stock, "twin");
  const old = publish(twin);
  assert.equal(rig.open, true);
  assert.equal(currentEngine("ae86"), null);
  const hardware = root.children.find(m=>m.name.startsWith("Inspection ·")),
    rotors = hardware.children.filter((m) => m.name === "Compressor wheel");
  assert.equal(rotors.length, 2);
  let disposed = 0;
  hardware.traverse((m) => {
    if (m.isMesh) m.geometry.addEventListener("dispose", () => disposed++);
  });
  publish(editPart(vehicle, twin, "turbo", 2), "detail", 1);
  old();
  assert.equal(root.children.find(m=>m.name.startsWith("Inspection ·")), hardware);
  assert.equal(rig.step(0.016, false), true);
  assert.notEqual(rotors[0].children[0].rotation.z, 0);
  for (let i = 0; i < 150; i++) rig.step(0.02, false);
  assert.equal(rig.step(0.016, false), false);
  publish(twin, "detail", 2);
  assert.equal(rig.step(0.02, true), false);
  publish(twin, "car");
  assert.equal(rig.open, false);
  assert.equal(hardware.visible, false);
  const release = publish(chooseKit(twin, "blower"));
  assert.ok(disposed > 0);
  assert.equal(root.children.length, 2);
  assert.ok(root.getObjectByName("Hood support"));
  assert.equal(root.children.find(m=>m.name.startsWith("Inspection ·")).children.filter((m) => m.name === "Drive pulley").length, 2);
  release();
  assert.equal(root.children.length, 0);
  rig.dispose();
  const count = frames;
  publish(twin)();
  assert.equal(frames, count);
});
test("opening the hood outside the shop shows the saved kit with no forced camera or stand", () => {
  const root = new Group(),
    rig = bindEngine(root, "brz", bounds, true, () => {});
  const closed = new Group(),
    stand = bindEngine(closed, "ae86", bounds, false, () => {});
  installEngine("brz", chooseKit(stock, "blower"));
  assert.equal(root.children.length, 0);
  rig.showInstalled(true);
  stand.showInstalled(true);
  assert.equal(closed.children.length, 0);
  assert.equal(root.children.find(m=>m.name.startsWith("Inspection ·")).name, "Inspection · blower");
  assert.equal(rig.open, false);
  const leave = presentEngine({ vehicle: "brz", setup: chooseKit(stock, "twin"), shot: "detail", pulse: 0 });
  assert.equal(root.children.find(m=>m.name.startsWith("Inspection ·")).name, "Inspection · twin");
  assert.equal(rig.open, true);
  leave();
  assert.equal(root.children.find(m=>m.name.startsWith("Inspection ·")).name, "Inspection · blower");
  rig.showInstalled(false);
  assert.equal(root.children.length, 0);
  stand.dispose();
  rig.dispose();
});

test("an authored hood prop never receives a second support",()=>{
  const root=new Group();
  const binding=bindEngine(root,"brz",bounds,true,()=>{},true);
  binding.showInstalled(true,true);
  assert.equal(root.getObjectByName("Hood support"),undefined);
  assert.equal(root.children.length,1);
  binding.dispose();
  assert.equal(root.children.length,0);
});
