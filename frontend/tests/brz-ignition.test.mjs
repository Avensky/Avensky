import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DoubleSide, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import {
  BRZ_IGNITION, BRZ_IGNITION_FACE, BRZ_IGNITION_NORMAL,
  clearIgnitionGesture, readIgnitionGesture, setIgnitionGesture,
} from "../src/vehicles/cockpit/brzIgnition.ts";
import { prepareBrzIgnition } from "../src/vehicles/cockpit/brzIgnitionHardware.ts";

const off = { signal: "live", engineOn: false, resourceMask: 0, cabinMask: 4100 };
function fixture(t, push = false) {
  const before = Object.getOwnPropertyDescriptor(globalThis, "document");
  const colors = [], labels = [];
  const context = {
    save(){}, restore(){}, translate(){}, rotate(){}, arc(){}, beginPath(){}, fillRect(){},
    fill() { colors.push(this.fillStyle); },
    fillText(text) { labels.push(text); },
  };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const car = new Group(), rig = prepareBrzIgnition(car, push);
  const mount = car.children[0], [, face, key] = mount.children;
  const owner = Symbol("driver");
  t.after(() => {
    clearIgnitionGesture(owner);
    rig.dispose();
    assert.equal(car.children.length, 0);
    if (before) Object.defineProperty(globalThis, "document", before);
    else delete globalThis.document;
  });
  function frame(data = off, snap = false) {
    colors.length = labels.length = 0;
    rig.update(data, 1 / 60, true, snap);
    car.updateWorldMatrix(true, true);
  }
  return { car, rig, mount, face, key, frame, owner, colors, labels };
}

test("the fitted grip turns independently of confirmed starter power and springs back on release", t => {
  const { car, rig, mount, face, key, frame, owner, colors, labels } = fixture(t);
  assert.equal(mount.visible, false);
  frame();
  assert.ok(key.visible);
  assert.deepEqual(labels, ["OFF", "ACC", "ON", "START", "ENGINE"]);
  const ray = new Raycaster(BRZ_IGNITION.clone().addScaledVector(BRZ_IGNITION_NORMAL, .06),
    BRZ_IGNITION_NORMAL.clone().negate());
  assert.ok(ray.intersectObject(car)[0].point.distanceTo(BRZ_IGNITION) < .001);
  const initial = key.rotation.z;
  assert.equal(initial, Math.PI * .75);
  setIgnitionGesture(owner, 1);
  frame();
  assert.ok(key.rotation.z < initial && key.rotation.z > Math.PI * .5);
  const version = face.material.map.version;
  for (let i = 0; i < 20; i++) frame();
  assert.equal(face.material.map.version, version, "motion does not repaint the labels");
  setIgnitionGesture(owner, 3);
  frame(off, true);
  assert.equal(key.rotation.z, 0);
  assert.ok(!colors.includes("#91eab6"));
  frame({ ...off, resourceMask: 1 });
  assert.ok(colors.includes("#fff2cd"));
  clearIgnitionGesture(owner);
  frame({ ...off, resourceMask: 1, engineOn: true, cabinMask: 4100 | (2 << 10) }, true);
  assert.equal(key.rotation.z, Math.PI * .25);
  assert.ok(colors.includes("#91eab6"));
  frame({ ...off, cabinMask: 4 });
  assert.equal(key.visible, false);
  rig.update(off, 0, false, false);
  assert.equal(mount.visible, false);
});

test("a push starter depresses the cap and ignores stale releases without showing a key", t => {
  const { face, key, frame, owner } = fixture(t, true);
  const previous = Symbol("old UI");
  assert.equal(key, undefined);
  frame();
  const start = face.position.z;
  setIgnitionGesture(previous, 1);
  setIgnitionGesture(owner, 3, true);
  clearIgnitionGesture(previous);
  assert.deepEqual(readIgnitionGesture(), { held: true, phase: 3, push: true });
  frame(off, true);
  assert.ok(face.position.z < start - .002);
  clearIgnitionGesture(owner);
  frame(off, true);
  assert.ok(Math.abs(face.position.z - start) < 1e-7);
  assert.equal(readIgnitionGesture().held, false);
});

const source = process.env.AVENSKY_BRZ_GLB;
test("the bezel seats against the installed trim to the right of the hazard lamp", {
  skip: !source && "Set AVENSKY_BRZ_GLB for the installed center stack",
}, async () => {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(source)));
  const root = scene.getObjectByName("VEHICLE_ROOT");
  root.updateWorldMatrix(true, true);
  const original = root.getObjectByName("Mesh116_black1_0");
  const shell = new Mesh(original.geometry, new MeshBasicMaterial({ side: DoubleSide }));
  shell.matrixWorld.copy(root.matrixWorld).invert().multiply(original.matrixWorld);
  const right = new Vector3(0, 1, 0).cross(BRZ_IGNITION_NORMAL).normalize();
  const up = BRZ_IGNITION_NORMAL.clone().cross(right);
  const direction = BRZ_IGNITION_NORMAL.clone().negate();
  for (let i = 0; i < 32; i++) {
    const a = 2 * Math.PI * i / 32;
    const point = BRZ_IGNITION_FACE.clone().addScaledVector(right, Math.cos(a) * .021)
      .addScaledVector(up, Math.sin(a) * .021);
    const hit = new Raycaster(point, direction).intersectObject(shell)[0];
    assert.ok(hit && hit.distance < .014, "bezel misses the faceplate at sample " + i);
  }
  shell.material.dispose();
});
