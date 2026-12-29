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
    ...await load("cockpit/brzDashShortcuts"),
    ...await load("tools/staticVehicleBatches"),
    ...await load("cockpit/sideMirrors"),
    ...await load("cosmetics/mountBodyKit"),
    ...await load("cosmetics/bodyKits"),
    ...await load("cosmetics/fleetPanelFits"),
    ...await vite.ssrLoadModule("/src/game/hub/hubVehicleRig.ts"),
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

// Compare transformed points in the vehicle frame, even when the whole car
// is parked at a nonzero yaw. A moving pivot alone cannot prove that the
// real pane, handle, mirror and camera stayed attached.
test("installed BRZ keeps both doors and live mirrors registered after coupe kit swaps",
  { skip: !brz && "Set AVENSKY_BRZ_GLB for the full coupe." }, async t => {
    const { prepareBrzDoors, prepareBrzSideMirrors, batchStaticVehicleMeshes,
      mountBodyKit, panelMeshNames, coastBuilds, createHubVehicleRig } = await modules(t);
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const bytes = await readFile(brz);
    const sides = ["left", "right"];
    const styles = [coastBuilds.base, coastBuilds.wide, {}];
    const up = new Vector3(0, 1, 0);
    const names = {
      left: ["Mesh140_body_0", "Mesh141_body_0", "Mesh142_mirror_0", "Mesh143_body_0"],
      right: ["Mesh155_body_0", "Mesh156_body_0", "Mesh154_mirror_0", "Mesh151_body_0"],
    };
    function observations(root, mirrors) {
      root.updateWorldMatrix(true, true);
      const result = [];
      for (const side of sides) {
        const label = side.toUpperCase();
        const parts = ["WINDOW_" + label, "WINDOW_" + label + "_TINT", "WINDOW_FRONT_" + label,
          ...(mirrors ? [] : names[side])].map(name => {
          const object = root.getObjectByName(name);
          assert.ok(object?.isMesh, name);
          return object;
        });
        if (mirrors) parts.push(mirrors[side].mirror, mirrors[side].camera);
        for (const part of parts) {
          const point = part.isMesh
            ? new Vector3().fromBufferAttribute(part.geometry.attributes.position, 0)
            : new Vector3();
          const sample = () => root.worldToLocal(part.localToWorld(point.clone()));
          result.push({ side, name: part.name, sample, start: sample() });
        }
      }
      return result;
    }
    function verify(samples, active, hinge, angle) {
      for (const { side, name, start, sample } of samples) {
        const expected = start.clone();
        if (side === active) expected.sub(hinge).applyAxisAngle(up, angle).add(hinge);
        assert.ok(sample().distanceTo(expected) < .00001, name + " drifted during " + active);
      }
    }
    function cycle(root, operateDoor) {
      const arch = root.getObjectByName("Mesh73_body_0");
      const original = arch.geometry;
      const kit = mountBodyKit(root, "brz");
      try {
        for (const style of styles) {
          kit.update(style);
          const fitted = arch.geometry;
          assert.equal(fitted === original, !style.coupeBody);
          for (const side of sides) {
            operateDoor(side);
            assert.ok(arch.geometry === fitted, "door release preserved the fitted arch");
          }
        }
      } finally { kit.dispose(); }
    }
    const hub = createHubVehicleRig((await loadVehicleGeometry(new Uint8Array(bytes))).scene, "brz");
    try {
      cycle(hub.root, side => {
        const sign = side === "left" ? 1 : -1;
        const door = hub.door(sign);
        assert.ok(Math.abs(door.open + sign * Math.PI / 3) < 1e-7);
        const parts = observations(hub.root);
        for (const fraction of [.75, 1, 0]) {
          const angle = door.open * fraction;
          door.pivot.rotation.y = angle;
          verify(parts, side, door.pivot.position, angle);
        }
      });
    } finally { hub.dispose(); }

    const root = (await loadVehicleGeometry(new Uint8Array(bytes))).scene.getObjectByName("VEHICLE_ROOT");
    root.removeFromParent();
    root.position.set(12, 3, -5);
    root.rotation.y = 1.3;
    const batches = batchStaticVehicleMeshes(root, { protectedNames: panelMeshNames("brz") });
    const mirrors = prepareBrzSideMirrors(root);
    const doors = prepareBrzDoors(root);
    try {
      doors.update(parked, .1, true, false);
      cycle(root, side => {
        const samples = observations(root, mirrors);
        const order = root.children.slice();
        const act = operate(doors);
        act("door-" + side);
        for (let i = 0; i < 5; i++) doors.update(parked, .1, true, false);
        const pivot = root.getObjectByName("brz-door-" + side);
        const angle = side === "left" ? -.87 : .87;
        assert.ok(Math.abs(pivot.rotation.y - angle) < 1e-7);
        verify(samples, side, pivot.position, angle);
        const pane = root.getObjectByName("WINDOW_" + side.toUpperCase());
        const glass = pane.geometry;
        act("window-" + side);
        doors.update(parked, .1, true, false);
        assert.ok(pane.geometry !== glass);
        act("window-" + side);
        doors.update(parked, .1, true, true);
        assert.ok(pane.geometry === glass);
        doors.update({ ...parked, speedKph: 8 }, .1, true, false);
        doors.update({ ...parked, speedKph: 8 }, .1, true, false);
        assert.ok(!root.getObjectByName("brz-door-" + side));
        verify(samples, side, pivot.position, 0);
        assert.ok(root.children.length === order.length && order.every((m, i) => root.children[i] === m));
        doors.update(parked, .1, true, false);
      });
    } finally {
      doors.dispose();
      mirrors.dispose();
      batches.dispose();
    }
  });

function shortcutCanvas(t) {
  const ctx = { fill(){}, stroke(){}, roundRect(){}, fillRect(){}, beginPath(){}, save(){}, restore(){}, translate(){},
    createLinearGradient: () => ({ addColorStop(){} }) };
  for (const [name, value] of Object.entries({
    document: { createElement: () => ({ getContext: () => ctx }) },
    Path2D: class {},
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else delete globalThis[name]; });
  }
}

test("passenger dash shares both door handles, locks, windows and the wiper page", async t => {
  const { prepareBrzDoors, prepareBrzDashShortcuts } = await modules(t);
  const root = new Group();
  for (const name of ["WINDOW_LEFT", "WINDOW_LEFT_TINT", "WINDOW_RIGHT", "WINDOW_RIGHT_TINT"]) {
    const pane = new Mesh(new BoxGeometry(.1, .32, .8), new MeshStandardMaterial());
    pane.name = name;
    root.add(pane);
  }
  const doors = prepareBrzDoors(root);
  let opens = 0;
  const setup = () => prepareBrzDashShortcuts(root, doors.actions, () => opens++);
  assert.equal(setup(), undefined, "missing dashboard cannot create invisible hit targets");
  shortcutCanvas(t);
  const trim = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  trim.name = "Mesh119__Color_B06_2_0";
  root.add(trim);
  const bank = setup();
  const mesh = root.getObjectByName("brz-dash-shortcuts");
  const texture = mesh.material.map, version = texture.version;
  const { position, uv } = mesh.geometry.attributes;
  const step = (speedKph, time, active = true, reduced = false, mask = 192) => {
    const data = { ...parked, speedKph, cockpitMask: mask, config: { cockpitVersion: 7 } };
    doors.update(data, .1, active, reduced);
    bank.update(data, time, active, reduced);
  };
  const [wipe, win, lock, door] = bank.actions;
  const physical = id => doors.actions.find(a => a.id === id);
  const start = door.point.clone();
  assert.ok(bank.actions.every(a => !a.enabled() && a.minimum === 44));
  step(0, 1);
  assert.ok(bank.actions.every(a => a.enabled()));
  const z = position.getZ(8), initial = uv.getY(8);
  win.activateHeld(); step(0, 1.05);
  assert.equal(physical("window-right").pressed(), true);
  assert.equal(win.pressed(), false);
  assert.ok(position.getZ(8) > z + .002);
  assert.ok(Math.abs(initial - uv.getY(8) - .5) < 1e-6);
  win.activate(); step(0, 1.4, true, true);
  assert.equal(physical("window-left").pressed(), true);
  assert.equal(position.getZ(8), z);
  physical("window-left").activate();
  assert.equal(win.pressed(), false);
  physical("lock-doors").activate();
  assert.ok(lock.pressed());
  door.activate(); assert.equal(doors.status, "locked");
  lock.activate(); assert.ok(physical("unlock-doors").pressed());
  step(25, 2); door.activate(); assert.equal(doors.status, "moving");
  step(0, 3); door.activate(); door.activateHeld(); step(0, 3.3, true, true);
  assert.ok(physical("door-right").pressed() && physical("door-left").pressed());
  assert.ok(door.point.equals(start) && physical("door-left").point.distanceTo(start) > .4);
  lock.activate();
  assert.ok(!physical("door-right").pressed() && !physical("door-left").pressed());
  wipe.activate(); assert.equal(opens, 1);
  const off = uv.getY(0);
  step(0, 4, true, false, 196);
  assert.notEqual(uv.getY(0), off);
  const steady = uv.version;
  step(0, 5, true, false, 196);
  assert.equal(uv.version, steady);
  assert.equal(texture.version, version, "no repaint on interaction or idle");
  step(0, 6, false); wipe.activate(); assert.equal(opens, 1);
  assert.ok(!mesh.visible && bank.actions.every(a => !a.enabled()));
  step(0, 7); bank.dispose(); bank.dispose(); wipe.activate(); assert.equal(opens, 1);
  assert.equal(mesh.parent, null);
  doors.dispose();
});

test("installed BRZ exposes all four dashboard keys above the passenger trim after batching",
  { skip: !brz && "Set AVENSKY_BRZ_GLB to check passenger trim." }, async t => {
    const { prepareBrzDoors, prepareBrzDashShortcuts, batchStaticVehicleMeshes } = await modules(t);
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(brz)));
    const root = scene.getObjectByName("VEHICLE_ROOT");
    root.removeFromParent();
    const batches = batchStaticVehicleMeshes(root);
    const doors = prepareBrzDoors(root);
    shortcutCanvas(t);
    const bank = prepareBrzDashShortcuts(root, doors.actions, () => {});
    const panel = root.getObjectByName("brz-dash-shortcuts");
    const eye = new Vector3(.36, .98806769, -.10536);
    const data = { ...parked, cockpitMask: 192, config: { cockpitVersion: 7 } };
    doors.update(data, .1, true, false);
    bank.update(data, 1, true, false);
    root.updateWorldMatrix(true, true);
    for (const action of bank.actions) {
      const ray = new Raycaster(eye, action.point.clone().sub(eye).normalize(), .03);
      const hit = ray.intersectObject(root, true)[0];
      assert.equal(hit?.object.name, panel.name, action.id);
      assert.ok(hit.point.distanceTo(action.point) < .002);
      action.activate();
      bank.update(data, 1.05, true, false);
      assert.equal(ray.intersectObject(root, true)[0]?.object.name, panel.name, action.id + " depressed");
    }
    bank.dispose(); doors.dispose(); batches.dispose();
  });
