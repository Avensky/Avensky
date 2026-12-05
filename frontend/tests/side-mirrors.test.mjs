import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFile } from "node:fs/promises";
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from "three";
import { createServer } from "vite";

let vite, prepareBrzSideMirrors, createRearCameraSurface, readSecondaryVehicleViews, readCockpitKeepouts;
before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error" });
  ({ prepareBrzSideMirrors } = await vite.ssrLoadModule("/src/vehicles/cockpit/sideMirrors.ts"));
  ({ createRearCameraSurface } = await vite.ssrLoadModule("/src/vehicles/cockpit/rearViewMirror.ts"));
  ({ readSecondaryVehicleViews } = await vite.ssrLoadModule("/src/vehicles/drivers/secondaryVehicleViews.ts"));
  ({ readCockpitKeepouts } = await vite.ssrLoadModule("/src/vehicles/cockpit/cockpitKeepouts.ts"));
});
after(async () => { await vite?.close(); });

const size = { width: 844, height: 390 };
const eye = [.360000209, .988067689, -.105361969];

function fixture(t, root = new Group()) {
  const scene = new Scene(), view = new PerspectiveCamera(75, size.width / size.height, .05, 2000);
  scene.add(root);
  root.add(view);
  root.position.set(-57.2, .43, -270);
  root.rotation.set(.07, .21, -.11);
  view.position.fromArray(eye);
  view.quaternion.fromArray([-.0125103811, .9868804459, .1299252755, .0950257788]);
  scene.updateMatrixWorld(true);
  const rig = prepareBrzSideMirrors(root);
  const update = (elapsedSeconds, active = true, compact = true) => {
    scene.updateMatrixWorld(true);
    rig.update(view, { elapsedSeconds, active, compact, eye }, size);
  };
  t.after(() => {
    rig.dispose();
    root.traverse(o => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    });
  });
  return { scene, view, root, rig, update };
}

function face(name, x) {
  const mesh = new Mesh(new PlaneGeometry(.16, .12), new MeshStandardMaterial());
  mesh.rotation.y = Math.PI;
  mesh.position.set(x, .88, .28);
  mesh.name = name;
  return mesh;
}

test("side views follow glass visibility, restore the source and release their fleet and UI reservations", t => {
  const root = new Group().add(face("Mesh142_mirror_0", .918), face("Mesh154_mirror_0", -.912));
  const { rig, view, update } = fixture(t, root);
  for (const side of [rig.left, rig.right]) {
    view.lookAt(side.mirror.getWorldPosition(new Vector3()));
    update(1);
    assert.equal(side.mirror.visible, true);
    assert.equal(side.source.visible, false);
    assert.deepEqual(readSecondaryVehicleViews().map(v => [v.camera.name, v.width, v.height]), [[side.camera.name, 160, 120]]);
    assert.equal(readCockpitKeepouts().length, 1);
    update(1.1, true, false);
    assert.deepEqual(readSecondaryVehicleViews().map(v => [v.width, v.height]), [[256, 192]]);
    view.lookAt(root.localToWorld(new Vector3(.36, .9, -5)));
    update(1.2);
    assert.equal(side.mirror.visible, false);
    assert.equal(side.source.visible, true);
    assert.equal(readSecondaryVehicleViews().length, 0);
    assert.equal(readCockpitKeepouts().length, 0);
  }
  view.lookAt(rig.left.mirror.getWorldPosition(new Vector3()));
  update(2);
  update(2.1, false);
  assert.equal(readSecondaryVehicleViews().length, 0);
  update(2.2);
  const { mirror, camera, source } = rig.left;
  let released = 0;
  mirror.getRenderTarget().addEventListener("dispose", () => ++released);
  rig.dispose(); rig.dispose(); update(2.3);
  assert.equal(released, 1);
  assert.equal(camera.parent, null);
  assert.equal(mirror.parent, null);
  assert.equal(source.visible, true);
  assert.equal(readSecondaryVehicleViews().length, 0);
  assert.equal(readCockpitKeepouts().length, 0);
});

test("wide views keep center cadence, prime each exposed side and share subsequent side passes without recursion", t => {
  const root = new Group().add(face("Mesh142_mirror_0", .918), face("Mesh154_mirror_0", -.912), face("center", 0));
  const { rig, scene, view, update } = fixture(t, root);
  const rear = createRearCameraSurface(root.getObjectByName("center"), new PerspectiveCamera());
  t.after(() => rear.dispose());
  view.fov = 115;
  view.updateProjectionMatrix();
  view.lookAt(root.localToWorld(new Vector3(0, .9, 2)));
  const displays = [rear.mirror, rig.left.mirror, rig.right.mirror];
  const captures = [];
  let target = null, fail = false;
  const render = () => displays.forEach(m => m.onBeforeRender(renderer, scene, view));
  const renderer = {
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: next => { target = next; }, xr: { enabled: true }, shadowMap: { autoUpdate: true },
    getScissorTest: () => false, setScissorTest() {}, getScissor() {}, getViewport() {}, setViewport() {}, setScissor() {},
    state: { buffers: { depth: { setMask() {} } } }, autoClear: true,
    render(_, camera) {
      const i = displays.findIndex(m => m.camera === camera);
      assert.equal(target, displays[i].getRenderTarget());
      assert.equal(displays[i].visible, false);
      captures.push(i);
      render(); // Nested displays cannot re-enter any of the three cameras.
      if (fail && i === 1) throw Error("capture interrupted");
    },
  };
  function frame(time) {
    update(time);
    rear.update({ active: true, compact: true, elapsedSeconds: time, eye });
    render();
    assert.equal(target, null);
  }
  frame(1);
  assert.deepEqual(captures, [0, 1, 2]);
  assert.equal(rig.left.mirror.getRenderTarget().width, 160);
  frame(1.05);
  assert.deepEqual(captures, [0, 1, 2, 0]);
  frame(1.10); frame(1.20);
  assert.deepEqual(captures.slice(4), [0, 1, 0, 2]);
  update(1.21, false);
  fail = true;
  assert.throws(() => frame(1.22), /capture interrupted/);
  assert.equal(target, null);
  assert.equal(rig.left.mirror.visible, true);
  assert.equal(renderer.xr.enabled, true);
  assert.equal(renderer.shadowMap.autoUpdate, true);
  fail = false;
  frame(1.22);
  assert.deepEqual(captures.slice(-2), [1, 2], "re-entering never waits on a stale throttle");
});

const brz = process.env.AVENSKY_BRZ_GLB;
test("installed BRZ keeps the parked view idle and looks down the correct adjacent lane on each swipe",
  { skip: !brz && "Set AVENSKY_BRZ_GLB to verify the authored mirror faces." }, async t => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { scene } = await loadVehicleGeometry(new Uint8Array(await readFile(brz)));
    const { rig, view, root, update } = fixture(t, scene.getObjectByName("VEHICLE_ROOT"));
    update(0);
    assert.equal(readSecondaryVehicleViews().length, 0, "a sliver of curved glass cannot trigger a forward capture");
    for (const [sign, side] of [[1, rig.left], [-1, rig.right]]) {
      assert.equal(side.mirror.geometry.getAttribute("position").count, 42);
      assert.equal(Math.sign(side.camera.position.x), sign);
      view.lookAt(side.mirror.getWorldPosition(new Vector3()));
      update(1);
      assert.equal(readSecondaryVehicleViews().length, 1);
      assert.equal(readSecondaryVehicleViews()[0].camera, side.camera);
      const adjacent = root.localToWorld(new Vector3(sign * 3.6, .75, -10)).project(side.camera);
      const opposite = root.localToWorld(new Vector3(-sign * 3.6, .75, -10)).project(side.camera);
      assert(Math.abs(adjacent.x) < .15 && Math.abs(adjacent.y) < .25 && Math.abs(adjacent.z) < 1);
      assert(Math.abs(opposite.x) > 1);
    }
  });
