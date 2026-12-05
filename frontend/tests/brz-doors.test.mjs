import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { createServer } from "vite";

async function modules(t) {
  const vite = await createServer({ appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] } });
  t.after(() => vite.close());
  const load = file => vite.ssrLoadModule("/src/vehicles/" + file + ".ts");
  return {
    ...await load("cockpit/brzDoors"),
    ...await load("tools/staticVehicleBatches"),
    ...await load("cockpit/sideMirrors"),
  };
}

const parked = { signal: "live", speedKph: 0 };
const operate = doors => id => {
  const control = doors.actions.find(item => item.id === id);
  assert.ok(control, id);
  control.activate();
  return control;
};

test("dashboard doors are local to a live stationary driver and fail closed on lost telemetry", async t => {
  const { prepareBrzDoors } = await modules(t);
  const root = new Group();
  assert.equal(prepareBrzDoors(root), undefined);
  for (const name of ["WINDOW_LEFT", "WINDOW_LEFT_TINT", "WINDOW_RIGHT", "WINDOW_RIGHT_TINT"]) {
    const pane = new Mesh(new BoxGeometry(.1, .32, .8), new MeshStandardMaterial());
    pane.name = name;
    pane.position.set(name.includes("LEFT") ? .7 : -.7, .96, -.2);
    root.add(pane);
  }
  const source = root.children.slice(), doors = prepareBrzDoors(root), act = operate(doors);
  const rightGlass = root.getObjectByName("WINDOW_RIGHT").geometry;
  const handle = act("door-left");
  assert.equal(handle.pressed(), false, "no door before live telemetry");
  for (const speedKph of [10, -8, null, NaN]) {
    doors.update({ ...parked, speedKph }, .1, true, false);
    act("door-left");
    assert.equal(doors.status, "moving");
    assert.equal(handle.pressed(), false);
  }
  doors.update(parked, .1, true, false);
  act("lock-doors"); act("door-left");
  assert.equal(doors.status, "locked");
  assert.equal(handle.pressed(), false);
  act("unlock-doors");
  assert.equal(doors.status, "unlocked");
  act("door-left");
  const closed = handle.point.clone();
  doors.update(parked, .05, true, true);
  assert.equal(doors.status, "open");
  assert.ok(handle.point.x > closed.x + .36);
  act("door-right"); doors.update(parked, .05, true, true);
  assert.ok(root.getObjectByName("brz-door-right").rotation.y > .8);
  doors.update({ ...parked, speedKph: 8 }, .1, true, false);
  doors.update({ ...parked, speedKph: 8 }, .1, true, false);
  assert.equal(doors.status, undefined, "motion closes both doors");
  assert.ok(handle.point.distanceTo(closed) < 1e-6);
  doors.update(parked, .1, true, false);
  act("door-left"); act("window-right");
  doors.update(parked, .1, true, false);
  assert.notEqual(root.getObjectByName("WINDOW_RIGHT").geometry, rightGlass);
  doors.update({ ...parked, signal: "stale" }, .1, true, false);
  assert.equal(handle.pressed(), false);
  assert.equal(doors.status, undefined);
  assert.ok(!root.getObjectByName("brz-door-left"));
  assert.equal(root.getObjectByName("WINDOW_RIGHT").geometry, rightGlass);
  doors.dispose(); doors.dispose();
  assert.deepEqual(root.children, source);
  act("door-right");
  assert.equal(doors.status, undefined);
});

const brz = process.env.AVENSKY_BRZ_GLB;
test("installed BRZ slides both panes, swings the real trim, latch, mirrors and side camera, then restores batches",
  { skip: !brz && "Set AVENSKY_BRZ_GLB to check the measured BRZ geometry." }, async t => {
    const { prepareBrzDoors, prepareBrzSideMirrors, batchStaticVehicleMeshes } = await modules(t);
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(brz)));
    const root = scene.getObjectByName("VEHICLE_ROOT");
    root.removeFromParent();
    root.position.set(100, 3, -20); root.rotation.y = 1.7;
    const stock = root.children.slice();
    const batches = batchStaticVehicleMeshes(root);
    const mirrors = prepareBrzSideMirrors(root);
    const order = root.children.slice();
    const originals = new Map(order.filter(x => x.geometry).map(x => [x, x.geometry]));
    const left = root.getObjectByName("WINDOW_LEFT"), right = root.getObjectByName("WINDOW_RIGHT");
    const quarter = root.getObjectByName("WINDOW_FRONT_LEFT");
    const local = o => root.worldToLocal(o.getWorldPosition(new Vector3()));
    const sensor = local(mirrors.left.camera), glass = local(mirrors.left.mirror);
    const doors = prepareBrzDoors(root), act = operate(doors);
    doors.update(parked, .1, true, false);
    const keys = root.getObjectByName("brz-door-switches"), faces = keys.geometry.getAttribute("position");
    root.updateWorldMatrix(true, true);
    const eye = root.localToWorld(new Vector3(.36, .98806769, -.10536));
    for (const action of doors.actions) {
      const target = root.localToWorld(action.point.clone());
      const hit = new Raycaster(eye, target.clone().sub(eye).normalize(), .03).intersectObject(root, true)[0];
      assert.ok(hit && hit.point.distanceTo(target) < .003, action.id + " is exposed to the driver's eye");
      if (!action.id.startsWith("door-")) assert.equal(hit.object, keys);
    }
    const key = faces.getZ(16);
    act("window-left");
    doors.update(parked, .1, true, false);
    assert.ok(faces.getZ(16) < key - .002);
    assert.notEqual(left.geometry, originals.get(left));
    assert.equal(right.geometry, originals.get(right));
    for (let i = 0; i < 7; i++) doors.update(parked, .1, true, false);
    assert.equal(left.visible, false);
    assert.equal(root.getObjectByName("WINDOW_LEFT_TINT").visible, false);
    assert.ok(quarter.visible && right.visible);
    act("window-right"); doors.update(parked, .1, true, true);
    assert.equal(right.visible, false);
    act("window-left"); act("window-right");
    doors.update(parked, .1, true, true);
    assert.ok(left.visible && right.visible);
    assert.equal(left.geometry, originals.get(left));
    const handle = act("door-left"), switchPoint = doors.actions[2].point.clone();
    doors.update(parked, .1, true, false);
    let borrowed = 0;
    for (const [mesh, source] of originals) {
      if (!mesh.userData.staticVehicleParts || mesh.geometry === source) continue;
      borrowed++;
      assert.equal(mesh.geometry.attributes, source.attributes, "the entire body keeps its uploaded vertices");
      assert.ok(mesh.geometry.index.count < source.index.count);
      assert.ok(!mesh.geometry.index.array.some(i => i >= source.attributes.position.count));
    }
    assert.ok(borrowed > 0);
    const grip = root.getObjectByName("brz-interior-release-pivot");
    assert.ok(grip && Math.abs(grip.rotation.y) > .2, "pull the original interior latch");
    for (let i = 0; i < 5; i++) doors.update(parked, .1, true, false);
    assert.ok(local(mirrors.left.camera).distanceTo(sensor) > .3);
    assert.ok(local(mirrors.left.mirror).distanceTo(glass) > .3);
    assert.ok(doors.actions[2].point.distanceTo(switchPoint) > .42);
    assert.ok(root.getObjectByName("Mesh139_black1_0"));
    const release = root.getObjectByName("brz-interior-release");
    assert.ok(local(release).distanceTo(handle.point) < .01);
    assert.ok(Math.abs(grip.rotation.y) < 1e-6);
    act("lock-doors");
    for (let i = 0; i < 5; i++) doors.update(parked, .1, true, false);
    assert.ok(local(mirrors.left.camera).distanceTo(sensor) < .00001);
    assert.ok(local(mirrors.left.mirror).distanceTo(glass) < .00001);
    assert.ok(doors.actions[2].point.distanceTo(switchPoint) < .00001);
    act("unlock-doors"); act("door-right");
    doors.update(parked, .1, true, false);
    doors.dispose();
    assert.equal(root.children.length, order.length);
    assert.ok(order.every((o, i) => o === root.children[i]));
    for (const [mesh, geometry] of originals) assert.equal(mesh.geometry, geometry);
    mirrors.dispose(); batches.dispose();
    assert.ok(stock.every((o, i) => root.children[i] === o));
  });
