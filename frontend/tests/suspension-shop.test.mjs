import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { suspensionRig } from "../src/game/preview/suspensionRig.ts";
import { prepareSocketAxis } from "../src/vehicles/tools/wheelAxis.ts";
import { fitFactoryWheels, fitMovingHub, seatSupraHub } from "../src/vehicles/tools/factoryWheelFit.ts";
import { readings } from "../src/game/preview/workshopTuning.ts";
import { zero } from "../src/vehicles/tuning/geometry.ts";
import { previewSuspension, hopSuspension, suspensionView } from "../src/game/preview/suspensionPreview.ts";
import { hydraulicModes, hydraulicPresetFor, kits, suspensionSettings, settingIds } from "../src/net/suspensionKits.ts";
import {
  saveRide,
  stockRide,
  installSuspension,
  ridePayload,
  fleetSuspension,
  fittedSetting,
  saveBuild,
  saveTires,
} from "../src/net/rideSetup.ts";
import { stockTires } from "../src/net/tireSetup.ts";

test("only eligible cars add a named air or hydraulic preset to the six bounded ride detents", () => {
  for (const id of settingIds) {
    const { ride } = suspensionSettings[id];
    assert.deepEqual(Object.keys(ride).sort(), Object.keys(stockRide).sort());
    assert.ok(Object.values(ride).every((x) => Number.isInteger(x) && Math.abs(x) <= 2));
    installSuspension("brz", id);
    const { kit } = suspensionSettings[id];
    const wire = kit === "air" ? { ...ride, air_preset: id }
      : kit === "hydraulic" ? { ...ride, hydraulic_preset: id } : ride;
    assert.deepEqual(ridePayload("brz"), id === "stock" ? {} : { ride: wire });
    assert.equal(fittedSetting("brz"), id);
    installSuspension("gt86", id);
    assert.deepEqual(ridePayload("gt86"), id === "stock" ? {} : { ride });
  }
  for (const kit of kits) assert.equal(suspensionSettings[kit.first].kit, kit.id);
  installSuspension("brz", "stock");
  installSuspension("gt86", "stock");
});
test("factory mounts fit the BRZ wheel openings across kits without rewriting user offsets", () => {
  const factory = readings("brz", zero);
  const other = readings("camaro", zero);
  assert.deepEqual([factory.front.width, factory.rear.width], [215, 215]);
  assert.deepEqual([other.front.width, other.rear.width], [245, 275]);
  const skyline = readings("skyline34", zero), patrol = readings("interceptor", zero);
  assert.deepEqual([skyline.front.width, skyline.rear.width], [274, 274]);
  assert.deepEqual([patrol.front.width, patrol.rear.width], [281, 362]);
  const custom = { ...zero, rear: { ...zero.rear, offset: 7 } };
  for (const mode of hydraulicModes) {
    const close = previewSuspension("brz", mode);
    const fitted = readings("brz", zero);
    for (const [actual, target] of [[fitted.front.z, 1.313], [fitted.rear.z, -1.299],
      [fitted.front.track, 1.600], [fitted.rear.track, 1.684]]) {
      assert.ok(Math.abs(actual - target) < 0.0005, mode);
    }
    assert.ok(Math.abs(readings("brz", custom).rear.track - fitted.rear.track - 0.014) < 1e-6);
    assert.equal(custom.rear.offset, 7);
    close();
    assert.deepEqual(readings("brz", zero), factory);
    const cancel = previewSuspension("camaro", mode);
    assert.deepEqual(readings("camaro", zero).front, other.front);
    assert.deepEqual(readings("camaro", zero).rear, other.rear);
    cancel();
  }
});
test("hydraulic fits keep the resting pose and level to the same driving height without saving hops", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const tires = { compound: "track", front: -1, rear: -2 };
  const detents = { height: -1, spring: 1, compression: 2, rebound: 1, front: -1, rear: -1 };
  const poses = {
    level: [-10, -10, 0],
    front: [145, -15, 0],
    rear: [-15, 126, 0],
    left: [38, 38, -68],
    right: [38, 38, 68],
  };
  assert.deepEqual(hydraulicModes, Object.keys(poses));
  try {
    for (const car of ["brz", "camaro"]) {
      installSuspension(car, "lift");
      saveTires(car, tires);
      saveBuild(car, { stages: { brakes: 2 }, gearbox: "sport" });
      for (const id of hydraulicModes) {
        const [front, rear, lean] = poses[id];
        const stance = { front, rear, lean };
        const before = ridePayload(car);
        const preview = previewSuspension(car, id);
        hopSuspension(car);
        assert.equal(suspensionView(car).hop > 0, id === "level");
        assert.deepEqual(suspensionView(car).stance, stance);
        assert.deepEqual(ridePayload(car), before);
        assert.equal(installSuspension(car, id), true);
        preview();
        assert.deepEqual(suspensionView(car), { stance, road: detents, roadMM: -10, hop: 0 });
        const expected = { ride: { ...detents, hydraulic_preset: id, tire_setup: tires,
          stages: { brakes: 2 }, gearbox: "sport" } };
        assert.deepEqual(ridePayload(car), expected);
        const reload = await import(`../src/net/rideSetup.ts?hydraulic-${car}-${id}`);
        assert.equal(hydraulicPresetFor(car, reload.fittedSetting(car)), id);
        assert.deepEqual(reload.ridePayload(car), expected);
        const cancel = previewSuspension(car, "stock");
        assert.equal(suspensionView(car).roadMM, 0);
        cancel();
        assert.deepEqual(suspensionView(car).stance, stance);
        assert.deepEqual(ridePayload(car === "brz" ? "camaro" : "brz"), {});
      }
      installSuspension(car, "cruise");
      assert.equal(ridePayload(car).ride.air_preset, "cruise");
      assert.equal(ridePayload(car).ride.hydraulic_preset, undefined);
      saveRide(car, { ...detents });
      assert.equal(ridePayload(car).ride.hydraulic_preset, undefined);
      assert.deepEqual(suspensionView(car).stance, { front: -10, rear: -10, lean: 0 });
      installSuspension(car, "stock");
      saveTires(car, stockTires);
      saveBuild(car, { stages: {}, gearbox: "stock" });
      assert.deepEqual(ridePayload(car), {});
    }
  } finally {
    delete globalThis.localStorage;
  }
});
test("air heights survive preview, install, closing the shop, reload and mixed upgrades", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const tires = { compound: "rain", front: -2, rear: -1 };
  try {
    for (const car of ["brz", "camaro"]) {
      for (const [id, mm] of [["aired", car === "brz" ? -15 : -55], ["low", car === "brz" ? -10 : -20], ["cruise", 0], ["lift", 46]]) {
        const before = ridePayload(car);
        const close = previewSuspension(car, id);
        assert.equal(suspensionView(car).roadMM, mm);
        assert.deepEqual(ridePayload(car), before);
        assert.equal(installSuspension(car, id), true);
        close();
        assert.deepEqual(suspensionView(car).stance, { front: mm, rear: mm, lean: 0 });
        assert.equal(suspensionView(car).roadMM, mm);
        saveBuild(car, { stages: { suspension: 3, brakes: 2 }, gearbox: "sport" });
        saveTires(car, tires);
        const expected = { ...suspensionSettings[id].ride, air_preset: id, tire_setup: tires,
          stages: { suspension: 3, brakes: 2 }, gearbox: "sport" };
        assert.deepEqual(ridePayload(car), { ride: expected });
        const reload = await import(`../src/net/rideSetup.ts?${car}-${id}`);
        assert.equal(reload.fittedSetting(car), id);
        assert.deepEqual(reload.ridePayload(car), { ride: expected });
        const discard = previewSuspension(car, "stock");
        assert.equal(suspensionView(car).roadMM, 0);
        discard();
        assert.equal(suspensionView(car).roadMM, mm);
      }
      // A stale kit key cannot turn an identical manual tune into extended lift.
      storage.set("avensky.suspension.v1." + car, "aired");
      const stale = await import(`../src/net/rideSetup.ts?stale-${car}`);
      assert.equal(stale.ridePayload(car).ride.air_preset, undefined);
      saveRide(car, { ...suspensionSettings.lift.ride });
      assert.equal(suspensionView(car).roadMM, 20);
      assert.equal(ridePayload(car).ride.air_preset, undefined);
      installSuspension(car, "stock");
      assert.equal(suspensionView(car).roadMM, 0);
      assert.deepEqual(ridePayload(car).ride.tire_setup, tires);
      saveTires(car, stockTires);
      saveBuild(car, { stages: {}, gearbox: "stock" });
      assert.deepEqual(ridePayload(car), {});
    }
  } finally {
    delete globalThis.localStorage;
  }
});
test("draft rollback, shop teardown and a fresh install never leak to other cars, stages or gearing", (t) => {
  t.after(() => {
    saveBuild("ae86", { stages: {}, gearbox: "stock" });
    installSuspension("ae86", "stock");
  });
  saveBuild("ae86", { stages: { turbo: 2 }, gearbox: "sport" });
  installSuspension("ae86", "sport");
  const before = ridePayload("ae86");
  const clear = previewSuspension("ae86", "front");
  hopSuspension("ae86");
  assert.equal(suspensionView("ae86").hop, 0);
  assert.equal(suspensionView("ae86").stance.front, 35);
  assert.deepEqual(ridePayload("ae86"), before);
  assert.deepEqual(ridePayload("brz"), {});
  const next = previewSuspension("ae86", "aired");
  clear();
  assert.equal(suspensionView("ae86").stance.front, -15);
  hopSuspension("ae86");
  assert.equal(suspensionView("ae86").hop, 0);
  next();
  assert.equal(suspensionView("ae86").stance.front, -15);
  installSuspension("ae86", "lift");
  assert.equal(ridePayload("ae86").ride.gearbox, "sport");
  assert.equal(ridePayload("ae86").ride.stages.turbo, 2);
  assert.equal(suspensionView("ae86").stance.front, 46);
  assert.equal(ridePayload("ae86").ride.air_preset, "lift");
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
    assert.deepEqual(reloaded.ridePayload("camaro"), { ride: { ...suspensionSettings.rear.ride, hydraulic_preset: "rear" } });
    storage.set("avensky.suspension.v1.camaro", "__proto__");
    const bad = await import("../src/net/rideSetup.ts?invalid");
    assert.equal(bad.fittedSetting("camaro"), null);
    assert.equal(bad.ridePayload("camaro").ride.height, -1);
    assert.equal(bad.ridePayload("camaro").ride.hydraulic_preset, undefined);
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
test("shallow arches bound spring and custom height without downgrading the saved tune", () => {
  for (const [car, limit] of Object.entries({brz:15, interceptor:15, enforcer:14, ae86:15, charger70:15,
    timecar:15, supra:20, skyline34:20, "stage-supra-1998":20, camaro:20})) {
    for (const [id, step, mm] of [["street", 1, -10], ["sport", 2, -limit]]) {
      const close = previewSuspension(car, id);
      assert.deepEqual(suspensionView(car).stance, {front:mm, rear:mm, lean:0});
      close();
      installSuspension(car, id);
      assert.equal(suspensionView(car).roadMM, mm);
      const ride = {height:-step, spring:step, compression:1, rebound:2, front:1, rear:0};
      assert.deepEqual(ridePayload(car), {ride});
      saveRide(car, {...ride, rebound:0});
      assert.equal(suspensionView(car).stance.front, mm);
    }
    installSuspension(car, "stock");
  }
});

test("road presets and manual settings stay per car, including fresh 1998 Supra launches", async () => {
  const {applyRoadSetup, checkRoadSetup, rideFor, saveTires} = await import("../src/net/rideSetup.ts");
  const {tiresFor, supportsCamber, supportsTires, stockTires} = await import("../src/net/tireSetup.ts");
  const previous = globalThis.localStorage;
  const storage = new Map();
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  try {
    for (const id of ["brz","camaro","mini","cx30","fortuner","landcruiser","sierra","supra",
      "skyline34","interceptor","enforcer","charger70","ae86","timecar","stage-supra-1998","frs"]) {
      const trial = id === "stage-supra-1998";
      const launch = () => trial ? fleetSuspension(id).suspension : ridePayload(id).ride;
      assert.ok(supportsTires(id));
      assert.equal(supportsCamber(id),["brz","camaro","frs"].includes(id));
      saveBuild(id,{stages:trial ? {turbo:2} : {}, gearbox:trial ? "sport" : "stock"});
      for (const mode of ["wet","sport"]) {
        assert.equal(applyRoadSetup(id,mode),true);
        const ride = launch();
        const expected = mode === "wet" ? stockRide : suspensionSettings.sport.ride;
        const tires = {...stockTires,compound:mode === "wet" ? "rain" : "track"};
        assert.deepEqual(ride, {...expected,tire_setup:tires,...(!trial && {gearbox:"stock"})});
        assert.equal(checkRoadSetup(rideFor(id),tiresFor(id),{}).preset,mode);
        if (!supportsCamber(id)) {
          assert.equal(saveTires(id,{...tires,front:-1}),false);
          assert.deepEqual(launch().tire_setup,tires);
        }
        assert.equal(saveRide(id,{...expected,height:3}),false);
        assert.deepEqual(rideFor(id),expected);
        installSuspension(id,"left");
        assert.equal(launch().hydraulic_preset,"left");
        assert.deepEqual(launch().tire_setup,tires);
        assert.equal(checkRoadSetup(rideFor(id),tiresFor(id),{}).preset,undefined);
        assert.equal(applyRoadSetup(id,"factory"),true);
        assert.equal(launch(),undefined);
        assert.equal(fittedSetting(id),"stock");
        assert.equal(tiresFor(id),stockTires);
      }
      saveBuild(id,{stages:{},gearbox:"stock"});
    }
    for (const id of ["gt86","supra-1998","stage-nissan-gt-r-black-edition","tank"]) {
      assert.equal(applyRoadSetup(id,"sport"),false);
      assert.deepEqual(fleetSuspension(id),{});
    }
    storage.set("avensky.tires.v1.mini-cooper",JSON.stringify({...stockTires,front:-1}));
    storage.set("avensky.ride.v1.mini-cooper",JSON.stringify({...stockRide,spring:3}));
    assert.equal(tiresFor("mini-cooper"),stockTires);
    assert.deepEqual(rideFor("mini-cooper"),stockRide);
    applyRoadSetup("a90","wet");
    assert.equal(tiresFor("stage-supra-1998"),stockTires);
    const fresh = await import("../src/net/tireSetup.ts?factory-check");
    assert.equal(fresh.tiresFor("a90").compound,"rain");
    applyRoadSetup("a90","factory");
    assert.equal(storage.has("avensky.tires.v1.a90"),false);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test("the 1998 fleet trial sends only its own suspension on fresh launch", () => {
  const id = "stage-supra-1998";
  saveBuild(id, {stages:{turbo:2}, gearbox:"sport"});
  for (const key of settingIds) {
    installSuspension(id, key);
    const {kit, ride} = suspensionSettings[key];
    const preset = kit === "air" || kit === "hydraulic" ? {[kit + "_preset"]:key} : {};
    assert.deepEqual(fleetSuspension(id), key === "stock" ? {} : {suspension:{...ride, ...preset}});
    for (const other of ["supra", "supra-1998", "stage-nissan-gt-r-black-edition"]) {
      assert.deepEqual(fleetSuspension(other), {});
    }
  }
  saveBuild(id, {stages:{}, gearbox:"stock"});
  installSuspension(id, "stock");
});

test("active kits round-trip eligible modes and isolate saved settings across the fleet", async () => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  const drops = { mini: -30, cx30: -55, fortuner: -55, landcruiser: -55,
    sierra: -30, supra: -20, skyline34: -20, interceptor: -15, enforcer: -14, charger70: -15, ae86: -15, timecar: -15, "stage-supra-1998": -20 };
  const cars = Object.keys(drops);
  try {
    for (const car of cars) {
      for (const id of ["aired", "low", "cruise", "lift", ...hydraulicModes]) {
        const { kit, ride } = suspensionSettings[id];
        const wire = { ride: { ...ride, [kit + "_preset"]: id } };
        assert.ok(installSuspension(car, id));
        if (id === "aired") assert.equal(suspensionView(car).roadMM, drops[car]);
        if (id === "low") assert.equal(suspensionView(car).roadMM, Math.max(-20, drops[car] + 5));
        if (kit === "hydraulic") assert.equal(hydraulicPresetFor(car, id), id);
        const reload = await import(`../src/net/rideSetup.ts?fleet-${car}-${id}`);
        assert.equal(reload.fittedSetting(car), id);
        assert.deepEqual(reload.ridePayload(car), wire);
        for (const other of cars) if (other !== car) assert.deepEqual(reload.ridePayload(other), {});
      }
      installSuspension(car, "stock");
      assert.deepEqual(ridePayload(car), {});
    }
  } finally {
    delete globalThis.localStorage;
  }
});
test("compact fits keep all four corners in range and ignore hop requests even at Level", () => {
  for (const car of ["enforcer", "charger70", "ae86", "timecar", "stage-supra-1998"]) {
    const { points, car: root, dispose } = mockCar();
    const rig = suspensionRig(root);
    rig.fit(car, zero, 0, 1.55);
    for (const [id, heights] of Object.entries({
      front: [35, 35, -10, -10], rear: [-10, -10, 35, 35],
      left: [-15, 35, -15, 35], right: [35, -15, 35, -15], level: [-10, -10, -10, -10],
    })) {
      const close = previewSuspension(car, id);
      hopSuspension(car);
      const view = suspensionView(car);
      assert.equal(view.hop, 0);
      assert.equal(view.roadMM, -10);
      rig.set(view.stance);
      rig.step(1/60, true);
      rig.set(view.stance, 1);
      for (let tick=0; tick<60; tick++) {
        rig.step(1/60);
        for (const [i, {anchor, base}] of points.entries()) {
          const rise = anchor.getWorldPosition(new Vector3()).y - base.y;
          assert.ok(Math.abs(rise - heights[i]/1000) < .001);
        }
      }
      close();
    }
    rig.reset();
    dispose();
  }
});
test("short travel clears the rear arches and limits front preload before a single hop", () => {
  for (const car of ["skyline34", "interceptor", "supra"]) {
    const { points, car: root, dispose } = mockCar();
    const rig = suspensionRig(root);
    rig.fit(car, zero, 0, 1.55);
    for (const [id, heights] of Object.entries({
      front: [55, 55, -10, -10], rear: [-10, -10, 55, 55],
      left: [-15, 55, -15, 55], right: [55, -15, 55, -15], level: [-10, -10, -10, -10],
    })) {
      const close = previewSuspension(car, id);
      const { stance, roadMM } = suspensionView(car);
      assert.equal(roadMM, -10);
      rig.set(stance);
      rig.step(1/60, true);
      for (const [i, {anchor, base}] of points.entries()) {
        const rise = anchor.getWorldPosition(new Vector3()).y - base.y;
        assert.ok(Math.abs(rise - heights[i]/1000) < .001);
      }
      close();
    }
    rig.set(suspensionSettings.level.stance, 1);
    const { anchor, base } = points[0];
    for (let i=0; i<13; i++) rig.step(.01);
    assert.ok(Math.abs(anchor.getWorldPosition(new Vector3()).y - base.y + .015) < .001);
    rig.reset();
    dispose();
  }
});
test("factory hubs keep height and brake alignment under rotated parents and never stack", () => {
  const { car, points, dispose } = mockCar();
  for (const { tire, caliper } of points) caliper.name = tire.name.slice(-2) + "_BRAKE_CALIPER";
  for (let pass = 0; pass < 2; pass++) {
    fitFactoryWheels(car, "brz");
    for (const [i, { tire, caliper }] of points.entries()) {
      const target = new Vector3((i % 2 ? -1 : 1) * (i < 2 ? .8 : .842), .32, i < 2 ? 1.313 : -1.299);
      for (const part of [tire, caliper]) assert.ok(part.getWorldPosition(new Vector3()).distanceTo(target) < 1e-6);
    }
  }
  dispose();
});
test("the GR Supra keeps the imported rear track centered in both arches", () => {
  const stock = readings("supra", zero);
  assert.deepEqual([stock.front.width, stock.rear.width], [241, 224]);
  const left = new Vector3(-.8427575, .324, -1.2271);
  const right = new Vector3(.8875862, .3279, -1.2271);
  const span = right.x - left.x;
  for (const p of [left, right]) {
    seatSupraHub(p);
    seatSupraHub(p);
  }
  assert.equal(left.x, -right.x);
  assert.ok(Math.abs(right.x - left.x - span) < 1e-6);
  assert.equal(left.z, right.z);
});
test("Charger preserves signed sides, rear fit and rolling diameter on both setup paths", () => {
  const profile = readings("charger70", zero);
  assert.equal(profile.front.width, 225);
  assert.equal(profile.rear.width, 350);
  for (const sign of [-1, 1]) for (const front of [true, false]) {
    const hub = new Group();
    const corner = (front ? "F" : "R") + (sign < 0 ? "L" : "R");
    hub.position.set(sign * (front ? .77045 : .76755), -.1296, front ? 1.6319 : -1.2921);
    for (const label of [corner, corner.toLowerCase()]) {
      prepareSocketAxis(hub, "charger70", label);
      assert.ok(Math.abs(hub.position.x - sign*(front ? .74045 : .76755)) < 1e-6);
      assert.deepEqual(hub.scale.toArray(), [front ? 225/280 : 1, 1, 1]);
    }
  }
});
test("moving hubs follow the body including roll, droop and an already fitted hydraulic axle", () => {
  const body = new Group();
  body.rotation.set(.28, 2, Math.PI);
  body.position.set(127, 42, -350);
  for (const sign of [1, -1]) {
    const hub = body.localToWorld(new Vector3(sign * .675, -.4, 1.27));
    fitMovingHub("ae86", sign > 0 ? "fl" : "fr", body, hub);
    const target = body.localToWorld(new Vector3(sign * .72 - .02925, -.445, 1.26));
    assert.ok(hub.distanceTo(target) < 1e-6);
    assert.equal(readings("ae86", zero).front.width, 185);
  }
  for (const [model, x, z, fittedX, fittedZ] of [
    ["charger70", .77045, 1.6319, .74045, 1.6319],
    ["brz", .84, 1.38, .8, 1.313], ["brz", .89, -1.22, .842, -1.299],
    ["camaro", .8, 1.485, .71, 1.419], ["camaro", .8, -1.325, .74, -1.396],
    ["supra", .849, 1.239, .875, 1.239], ["supra", .889, -1.227, .865172, -1.2271],
  ]) for (const sign of [1, -1]) for (const y of [-.6, -.3, -.15]) {
    const corner = (z > 0 ? "f" : "r") + (sign > 0 ? "l" : "r");
    const center = body.localToWorld(new Vector3(sign*x, y, z));
    const expected = body.localToWorld(new Vector3(sign*fittedX + (model === "camaro" ? -.0229 : 0), y, fittedZ));
    for (let pass = 0; pass < 2; pass++) {
      fitMovingHub(model, corner, body, center);
      assert.ok(center.distanceTo(expected) < 1e-6);
    }
  }
});
test("left lean compresses the positive X side even when the exporter swapped side labels", () => {
  const { car, points, dispose } = mockCar();
  for (const { tire, caliper } of points) for (const part of [tire, caliper])
    part.name = part.name.slice(0,-1) + (part.name.endsWith("L") ? "R" : "L");
  const rig = suspensionRig(car);
  rig.set(suspensionSettings.left.stance);
  rig.step(1/60, true);
  for (const { anchor, base } of points) {
    const rise = anchor.getWorldPosition(new Vector3()).y - base.y;
    assert.ok(Math.abs(rise - (base.x > 0 ? -.030 : .106)) < .001);
  }
  rig.reset();
  dispose();
});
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
