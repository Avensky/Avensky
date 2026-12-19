import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { suspensionRig } from "../src/game/preview/suspensionRig.ts";
import { previewSuspension, hopSuspension, suspensionView } from "../src/game/preview/suspensionPreview.ts";
import { kits, suspensionSettings, settingIds } from "../src/net/suspensionKits.ts";
import {
  saveRide,
  stockRide,
  installSuspension,
  ridePayload,
  fittedSetting,
  saveBuild,
} from "../src/net/rideSetup.ts";

test("road payload stays within the six existing bounded detents, distinct from display height", () => {
  for (const id of settingIds) {
    const { ride } = suspensionSettings[id];
    assert.deepEqual(Object.keys(ride).sort(), Object.keys(stockRide).sort());
    assert.ok(Object.values(ride).every((x) => Number.isInteger(x) && Math.abs(x) <= 2));
    installSuspension("brz", id);
    assert.deepEqual(ridePayload("brz"), id === "stock" ? {} : { ride });
    assert.equal(fittedSetting("brz"), id);
  }
  for (const kit of kits) assert.equal(suspensionSettings[kit.first].kit, kit.id);
  installSuspension("brz", "stock");
});
test("draft rollback, shop teardown and a fresh install never leak to other cars, stages or gearing", () => {
  saveBuild("ae86", { stages: { turbo: 2 }, gearbox: "sport" });
  installSuspension("ae86", "sport");
  const before = ridePayload("ae86");
  const clear = previewSuspension("ae86", "front");
  hopSuspension("ae86");
  assert.ok(suspensionView("ae86").hop > 0);
  assert.equal(suspensionView("ae86").stance.front, 145);
  assert.deepEqual(ridePayload("ae86"), before);
  assert.deepEqual(ridePayload("brz"), {});
  const next = previewSuspension("ae86", "aired");
  clear();
  assert.equal(suspensionView("ae86").stance.front, -55);
  hopSuspension("ae86");
  assert.equal(suspensionView("ae86").hop, 0);
  next();
  assert.equal(suspensionView("ae86").stance.front, -20);
  installSuspension("ae86", "lift");
  assert.equal(ridePayload("ae86").ride.gearbox, "sport");
  assert.equal(ridePayload("ae86").ride.stages.turbo, 2);
  assert.equal(suspensionView("ae86").stance.front, 20);
  saveRide("ae86", { ...stockRide, compression: 1 });
  assert.equal(fittedSetting("ae86"), null);
});
test("saved stance is validated against the static road tuning and survives a reload", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (k) => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  try {
    assert.equal(installSuspension("camaro", "rear"), true);
    const reloaded = await import("../src/net/rideSetup.ts?restore");
    assert.equal(reloaded.fittedSetting("camaro"), "rear");
    assert.deepEqual(reloaded.ridePayload("camaro"), { ride: suspensionSettings.rear.ride });
    storage.set("avensky.suspension.v1.camaro", "__proto__");
    const bad = await import("../src/net/rideSetup.ts?invalid");
    assert.equal(bad.fittedSetting("camaro"), null);
    assert.equal(bad.ridePayload("camaro").ride.height, -1);
    storage.set("avensky.suspension.v1.camaro", "sport");
    const stale = await import("../src/net/rideSetup.ts?stale");
    assert.equal(stale.fittedSetting("camaro"), null);
    bad.installSuspension("camaro", "stock");
    assert.deepEqual(bad.ridePayload("camaro"), {});
  } finally {
    delete globalThis.localStorage;
  }
});
function mockCar() {
  const car = new Group(),
    axles = new Group(),
    points = [];
  const g = new BoxGeometry(0.19, 0.65, 0.65),
    m = new MeshStandardMaterial();
  axles.rotation.y = 0.17;
  car.add(axles);
  for (const [i, name] of ["FL", "FR", "RL", "RR"].entries()) {
    const tire = new Mesh(g, m);
    tire.name = "WHEEL_" + name;
    tire.position
      .set(i % 2 ? -0.8 : 0.8, 0.32, i < 2 ? 1.25 : -1.25)
      .applyAxisAngle(new Vector3(0, 1, 0), -0.17);
    axles.add(tire);
    const anchor = new Group();
    anchor.position.copy(tire.position);
    axles.add(anchor);
    const caliper = new Group();
    caliper.position.copy(tire.position);
    caliper.name = "Caliper_" + name;
    axles.add(caliper);
    points.push({ tire, anchor, caliper, base: tire.getWorldPosition(new Vector3()) });
  }
  return {
    car,
    points,
    dispose() {
      g.dispose();
      m.dispose();
    },
  };
}
test("show poses rotate the chassis about the axles while all contact patches and separate calipers stay fixed", () => {
  const { car, points, dispose } = mockCar();
  const rig = suspensionRig(car);
  assert.ok(rig);
  for (const id of [...settingIds, ...settingIds]) {
    const { stance } = suspensionSettings[id];
    rig.set(stance);
    assert.equal(rig.step(0.04, true), false);
    for (const [i, { tire, caliper, anchor, base }] of points.entries()) {
      const dy = (i < 2 ? stance.front : stance.rear) + (i % 2 ? -stance.lean : stance.lean);
      assert.ok(Math.abs(anchor.getWorldPosition(new Vector3()).y - base.y - dy / 1000) < 0.001, id);
      for (const p of [tire, caliper]) assert.ok(p.getWorldPosition(new Vector3()).distanceTo(base) < 1e-6);
    }
  }
  rig.reset();
  assert.ok(car.matrixAutoUpdate && points.every((p) => p.tire.matrixAutoUpdate));
  assert.equal(suspensionRig(new Group()), null);
  dispose();
});
test("one pulse lifts only front tires then settles and ends frame requests, including reduced motion", () => {
  const { car, points, dispose } = mockCar();
  let front = 0,
    peak = 0;
  const rig = suspensionRig(car, (h) => {
    front = h;
  });
  rig.set(suspensionSettings.level.stance, 1);
  for (let i = 0; i < 150; i++) {
    rig.step(1 / 90);
    for (const [k, { tire, base }] of points.entries()) {
      const dy = tire.getWorldPosition(new Vector3()).y - base.y;
      assert.ok(Math.abs(dy - (k < 2 ? front : 0)) < 1e-6);
      peak = Math.max(peak, dy);
    }
  }
  assert.ok(peak > 0.105 && peak < 0.112);
  assert.equal(front, 0);
  assert.equal(rig.step(0.016), false);
  rig.set(suspensionSettings.front.stance, 2);
  assert.equal(rig.step(0.01, true), false);
  assert.equal(front, 0);
  rig.reset();
  dispose();
});
