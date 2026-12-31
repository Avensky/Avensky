import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, BoxGeometry, MeshStandardMaterial, Vector3 } from "three";
import { zero, profile, validTune, evaluate, settle } from "../src/vehicles/tuning/geometry.ts";
import { commitTune, previewTune, currentTune } from "../src/vehicles/tuning/store.ts";
import { surfaceController } from "../src/vehicles/tuning/surfaces.ts";
import { prepareWorkshopHubs } from "../src/vehicles/tools/workshopHubs.ts";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { suspensionRig } from "../src/game/preview/suspensionRig.ts";
import { ridePayload } from "../src/net/rideSetup.ts";
const tune = () => structuredClone(zero);
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.000001, a + " vs " + b);
test("independent fitment edits have the right sign and keep the mass reference fixed", () => {
  const inputs = { mass: 1280, brake_force: 7600, mu_base: 0.85, roadMM: 0 };
  const stats = (t) => evaluate("brz", t, inputs);
  const a = stats(zero),
    t = tune();
  t.front.travel = 50;
  t.rear.travel = -20;
  t.front.offset = 12;
  t.rear.width = 18;
  t.front.height = 25;
  const b = stats(t);
  near(b.span - a.span, 0.07);
  near(b.front.track - a.front.track, 0.024);
  near(b.rear.track, a.rear.track);
  near(b.rear.width - a.rear.width, 18);
  near(b.cgZ, a.cgZ);
  near(b.cg - a.cg, 0.025 * b.load);
  assert.ok(b.brakingLoad > b.load);
  t.speed = 120;
  near(stats(t).drag, b.drag * 4);
  near(stats(t).dragHP, b.dragHP * 8);
  t.brakes = 60;
  const long = stats(t);
  t.brakes = 160;
  assert.ok(stats(t).stop < long.stop);
  t.bias = 45;
  assert.equal(stats(t).limiting, "Rear grip");
  assert.ok(stats(t).stop > 0);
  assert.throws(() => profile("invalid"));
});
test("settling response is finite at and around critical damping", () => {
  for (const ratio of [0.2, 0.6, 0.99999, 1, 1.00001, 1.2]) {
    near(settle(0, 1.55, ratio), -32);
    assert.ok(Math.abs(settle(4, 1.55, ratio)) < 0.03);
  }
});
test("validated per-car previews restore cleanly and never change the network ride", () => {
  const config = tune();
  config.front.offset = 21;
  const prior = ridePayload("brz");
  const clear = previewTune("brz", config);
  assert.equal(currentTune("brz").front.offset, 21);
  assert.equal(currentTune("camaro").front.offset, 0);
  clear();
  assert.equal(currentTune("brz").front.offset, 0);
  commitTune("brz", config);
  const off = previewTune("brz", zero);
  off();
  assert.deepEqual(currentTune("brz"), config);
  assert.deepEqual(ridePayload("brz"), prior);
  for (const bad of [
    { ...config, speed: Infinity },
    { ...config, front: { ...config.front, travel: 100 } },
    { ...config, damping: 0 },
    { ...config, surface: "other" },
    null,
  ]) {
    assert.equal(validTune(bad), false);
    assert.throws(() => commitTune("brz", bad));
  }
});
for (const model of ["supra", "supra-1998"])
  test(model + " workshop recovers off-origin wheels, preserves every mesh and moves mirrored pairs", () => {
    const car = new Group(),
      hub = new Group(),
      parts = [];
    car.add(hub);
    hub.name = model === "supra" ? "Wheel1A_Alpha" : "wheel.001";
    hub.rotation.y = 0.06;
    for (const x of [-0.81, 0.81])
      for (const z of [1.2, -1.2]) {
        const mesh = new Mesh(
          new BoxGeometry(0.235, 0.6, 0.6).translate(x, 0.3, z),
          new MeshStandardMaterial(),
        );
        mesh.material.name = model === "supra" ? "TireBlur_Material1" : "wheel.0";
        hub.add(mesh);
        parts.push(mesh);
      }
    car.updateMatrixWorld(true);
    // Installation applies the same stock offsets as the road rig once.
    // Keep checking the full matrix, including the off-axis donor rotation.
    const installed = parts.map((mesh, i) => {
      const expected = mesh.matrixWorld.clone();
      if (model === "supra-1998") {
        expected.elements[12] += i < 2 ? -.017 : .017;
        expected.elements[13] -= .050;
      } else {
        expected.elements[13] -= .028;
      }
      return expected;
    });
    prepareWorkshopHubs(car, model);
    prepareWorkshopHubs(car, model);
    assert.equal(car.children.length, 5);
    parts.forEach((m, i) => m.matrixWorld.elements.forEach((v, j) => near(v, installed[i].elements[j])));
    const rig = suspensionRig(car);
    assert.ok(rig);
    const front = car.getObjectByName("WHEEL_FL"),
      other = car.getObjectByName("WHEEL_FR"),
      rear = car.getObjectByName("WHEEL_RL");
    const world = (o) => o.getWorldPosition(new Vector3());
    const start = [front, other, rear].map(world);
    const edit = tune();
    edit.front = { travel: 34, offset: 18, width: 40, height: -35 };
    rig.fit(model, edit, 0, 1.55);
    rig.set({ front: -35, rear: 0, lean: 0 });
    rig.step(0.05, true);
    near(world(front).x, start[0].x - 0.018);
    near(world(other).x, start[1].x + 0.018);
    near(world(front).z, start[0].z + 0.034);
    near(world(rear).distanceTo(start[2]), 0);
    near(front.getWorldScale(new Vector3()).x, 1 + 40 / profile(model).front.width);
    rig.reset();
    near(world(front).distanceTo(start[0]), 0);
  });
test("tire data channels are opaque while glazing, lamp covers and badges retain their own roles", () => {
  const root = new Group();
  for (const name of [
    "A_TireBlur_Material1",
    "ToyotaWindow_Material1",
    "red_glass.001",
    "BadgeG_Material1",
  ]) {
    const mat = new MeshStandardMaterial({ transparent: true, opacity: 0.4 });
    mat.name = name;
    root.add(new Mesh(new BoxGeometry(), mat));
  }
  const fixed = prepareVehicleVisual(root, "supra");
  assert.deepEqual(
    fixed.root.children.map((m) => m.material.transparent),
    [false, true, true, true],
  );
  assert.equal(root.children[0].material.transparent, true);
  fixed.dispose();
});
test("appearance texture overlays share a single tile and undo cleanly without altering glazing", () => {
  const m = new MeshStandardMaterial();
  m.name = "body";
  const windowMat = new MeshStandardMaterial();
  windowMat.name = "window";
  const root = new Group();
  root.add(new Mesh(new BoxGeometry(), [m, windowMat]));
  const initial = m.onBeforeCompile,
    other = windowMat.onBeforeCompile,
    key = m.customProgramCacheKey();
  const ctrl = surfaceController(root, "brz");
  assert.equal(ctrl.count, 1);
  ctrl.set("Carbon");
  assert.notEqual(m.onBeforeCompile, initial);
  const shader = {
    vertexShader: "#include <begin_vertex>",
    fragmentShader: "#include <color_fragment>",
    uniforms: {},
  };
  m.onBeforeCompile(shader, {});
  assert.ok(shader.uniforms.avSurface.value.isDataTexture);
  ctrl.clear();
  assert.equal(m.onBeforeCompile, initial);
  assert.equal(m.customProgramCacheKey(), key);
  assert.equal(windowMat.onBeforeCompile, other);
});
test("archive Supra supplies missing rubber, trim and paint only on the placeholder slots", () => {
  const root = new Group();
  for (const name of ["wheel.0", "wigeon", "plastic", "wigeon_glass", "wigeon", "wigeon"]) {
    const m = new MeshStandardMaterial();
    m.name = name;
    m.color.setRGB(0.8, 0.8, 0.8);
    root.add(new Mesh(new BoxGeometry(), m));
  }
  root.children[4].material.color.set("#007889");
  root.children[5].material.map = { name: "authored" };
  const fixed = prepareVehicleVisual(root, "supra-1998");
  const [rubber, paint, trim, glass, color, mapped] = fixed.root.children.map((m) => m.material);
  assert.equal(rubber.color.getHexString(), "222327");
  assert.equal(paint.color.getHexString(), "c41b24");
  assert.equal(trim.color.getHexString(), "212227");
  assert.equal(glass.transparent, true);
  assert.equal(color.color.getHexString(), "007889");
  assert.equal(mapped.color.r, 0.8);
  assert.equal(root.children[0].material.color.r, 0.8);
  fixed.dispose();
});

test("Camaro wheels write depth while the badge cutout and a thin lamp keep their alpha", () => {
  const scene = new Group();
  for (const name of ["tyre.001", "badges.001", "red_glass.001"]) {
    const mat = new MeshStandardMaterial({ transparent: true, opacity: 0.2, depthWrite: false });
    mat.name = name;
    scene.add(new Mesh(new BoxGeometry(), mat));
  }
  const fixed = prepareVehicleVisual(scene, "camaro");
  const [tire, badge, lens] = fixed.root.children.map((m) => m.material);
  assert.equal(tire.depthWrite, true);
  assert.equal(tire.transparent, false);
  assert.equal(badge.transparent, true);
  assert.equal(badge.opacity, 0.2);
  assert.equal(lens.opacity, 0.2);
  fixed.dispose();
});
