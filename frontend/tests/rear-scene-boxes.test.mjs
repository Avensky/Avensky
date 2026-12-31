import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial,
  PerspectiveCamera, Scene, Vector3 } from "three";
import { registerRearBoxes, withRearSceneView } from "../src/world/rearSceneView.ts";
import { commitInstanceTransforms } from "../src/worldBuilder/scene/instanceVisibility.ts";

function fixture(t, rail) {
  const scene = new Scene(), parent = new Group(), camera = new PerspectiveCamera(60, 1, .1, 50);
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 5);
  scene.add(parent, camera); parent.add(mesh);
  // A rejected first slot must not move a later visible slot or its color.
  const positions = [[30, 0, -5], [0, 0, -5], [15, 0, -5], [0, 0, 8], [0, 0, 10]];
  positions.forEach((xyz, i) => {
    mesh.setMatrixAt(i, new Matrix4().makeTranslation(...xyz));
    mesh.setColorAt(i, new Color(i / 5, .5, 1));
  });
  mesh.instanceColor.needsUpdate = true;
  if (rail) mesh.setMatrixAt(3, rail);
  const damage = commitInstanceTransforms(mesh, ["a", "b", "c", "rail", "e"]);
  t.after(() => { mesh.dispose(); mesh.material.dispose(); mesh.geometry.dispose(); });
  const capture = (render = () => mesh.visible ? mesh.count : 0) => {
    scene.updateMatrixWorld(true);
    return withRearSceneView(scene, camera, render);
  };
  return { scene, parent, camera, mesh, damage, capture };
}

test("rear view trims only the unseen suffix and restores the authored draw after failure", t => {
  const { scene, parent, camera, mesh, capture } = fixture(t);
  assert.equal(capture(), 5, "unregistered batches remain untouched");
  const release = registerRearBoxes(scene, mesh);
  const attributes = [mesh.instanceMatrix, mesh.instanceColor];
  const values = attributes.map(a => a.array.slice()), versions = attributes.map(a => a.version);
  const unchanged = () => {
    assert.equal(mesh.instanceMatrix, attributes[0]);
    assert.equal(mesh.instanceColor, attributes[1]);
    attributes.forEach((a, i) => {
      assert.deepEqual(a.array, values[i]);
      assert.equal(a.version, versions[i]);
    });
  };
  assert.throws(() => capture(() => {
    assert.equal(mesh.count, 2); unchanged();
    throw Error("interrupted capture");
  }), /interrupted capture/);
  assert.equal(mesh.count, 5); unchanged();
  camera.rotation.y = Math.PI;
  assert.equal(capture(), 5);
  parent.rotation.y = Math.PI;
  assert.equal(capture(), 2, "the camera and tile both turned");
  parent.position.x = 80;
  assert.equal(capture(), 0);
  assert.ok(mesh.visible && mesh.count === 5);
  camera.position.x = 80;
  assert.equal(capture(), 2);
  release();
  assert.equal(capture(), 5);
});

test("a raised rail corner, collapsed damage slots and same-size edits follow live transforms", t => {
  const rail = new Matrix4().makeTranslation(0, 7, -5);
  rail.elements[1] = 8; // LayoutMeshes applies rise along local X.
  const { scene, mesh, camera, capture, damage } = fixture(t, rail);
  t.after(registerRearBoxes(scene, mesh));
  assert.equal(capture(), 4);
  const corner = new Vector3(-.5, -.5, -.5).applyMatrix4(rail).project(camera);
  assert.ok(corner.toArray().every(value => Math.abs(value) < 1));
  damage.setHidden(new Set(["rail"]));
  assert.equal(capture(), 2);
  damage.setHidden();
  assert.equal(capture(), 4);
  mesh.setMatrixAt(4, new Matrix4().makeTranslation(0, 0, -10));
  mesh.instanceMatrix.needsUpdate = true;
  assert.equal(capture(), 5);
});

test("unsupported surfaces and hidden batches retain their authored state", t => {
  const { scene, mesh, capture } = fixture(t);
  t.after(registerRearBoxes(scene, mesh));
  assert.equal(capture(), 2);
  mesh.material.transparent = true;
  assert.equal(capture(), 5);
  mesh.material.transparent = false;
  mesh.material.onBeforeCompile = () => {};
  assert.equal(capture(), 5);
  delete mesh.material.onBeforeCompile;
  mesh.visible = false;
  capture(() => { assert.equal(mesh.visible, false); assert.equal(mesh.count, 5); });
  assert.equal(mesh.visible, false);
});

function harborBatch(t) {
  const scene = new Scene(), camera = new PerspectiveCamera(60, 1, .1, 50);
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 3101);
  scene.add(mesh, camera);
  const rail = new Matrix4().makeTranslation(0, 7, -5);
  rail.elements[1] = 8; // Only a raised corner crosses the top plane.
  const offscreen = new Matrix4().makeTranslation(40, 0, -5);
  for (let i = 0; i < mesh.count; i++) {
    mesh.setMatrixAt(i, offscreen);
    mesh.setColorAt(i, new Color(i / mesh.count, .2, 1));
  }
  mesh.setMatrixAt(15, new Matrix4().makeTranslation(1, 0, -4));
  mesh.setMatrixAt(16, rail);
  for (const i of [100, 200, 300]) mesh.setMatrixAt(i, new Matrix4().makeTranslation(0, 0, 5));
  mesh.setMatrixAt(3099, new Matrix4().makeTranslation(-1, 0, -5));
  mesh.instanceColor.needsUpdate = true;
  const damage = commitInstanceTransforms(mesh, Array.from({ length: mesh.count }, (_, i) => String(i)));
  let unregister = registerRearBoxes(scene, mesh);
  const release = () => { unregister?.(); unregister = null; };
  t.after(() => { release(); mesh.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); });
  const versions = m => [m.instanceMatrix.version, m.instanceColor.version];
  const draw = () => mesh.children.find(c => c.isInstancedMesh && c.visible && c.layers.test(camera.layers));
  const capture = render => {
    scene.updateMatrixWorld(true);
    return withRearSceneView(scene, camera, render);
  };
  const check = ids => capture(() => {
    const proxy = draw();
    assert.ok(proxy && mesh.layers.mask === 0);
    assert.equal(proxy.count, ids.length);
    assert.equal(proxy.geometry, mesh.geometry);
    assert.equal(proxy.material, mesh.material);
    ids.forEach((id, slot) => {
      for (const key of ["instanceMatrix", "instanceColor"]) {
        const attr = mesh[key], n = attr.itemSize;
        assert.deepEqual(proxy[key].array.subarray(slot * n, (slot + 1) * n), attr.array.subarray(id * n, (id + 1) * n));
      }
    });
    return proxy;
  });
  return { mesh, camera, check, capture, draw, damage, versions, release };
}

test("sparse rear slots retain authored order and reuse uploads until the selection or source changes", t => {
  const { mesh, camera, check, damage, versions } = harborBatch(t);
  const source = versions(mesh), ids = [15, 16, 3099];
  const proxy = check(ids), uploaded = versions(proxy);
  assert.equal(check(ids), proxy);
  assert.deepEqual(versions(proxy), uploaded);
  camera.rotation.y = Math.PI;
  check([100, 200, 300]); // Same count, entirely different source slots.
  camera.rotation.y = 0;
  check(ids);
  assert.deepEqual(versions(mesh), source);
  const colorVersion = proxy.instanceColor.version;
  mesh.setColorAt(15, new Color(.8, .1, .3));
  mesh.instanceColor.needsUpdate = true;
  check(ids);
  assert.ok(proxy.instanceColor.version > colorVersion);
  const matrixVersion = proxy.instanceMatrix.version;
  mesh.setMatrixAt(3099, new Matrix4().makeTranslation(-2, 0, -7));
  mesh.instanceMatrix.needsUpdate = true;
  check(ids);
  assert.ok(proxy.instanceMatrix.version > matrixVersion);
  damage.setHidden(new Set(["16"]));
  check([15, 3099]);
  damage.setHidden();
  check(ids);
  // A previously empty block gains a visible member in a same-size edit.
  mesh.setMatrixAt(1024, new Matrix4().makeTranslation(0, 0, -6));
  mesh.instanceMatrix.needsUpdate = true;
  check([15, 16, 1024, 3099]);
});

test("overflow keeps the source draw, interrupted captures unwind and only the rear buffers are released", t => {
  const { mesh, check, capture, draw, release } = harborBatch(t);
  const mask = mesh.layers.mask, count = mesh.count;
  const proxy = check([15, 16, 3099]);
  const freed = [];
  for (const [name, owner] of Object.entries({ mesh, geometry: mesh.geometry, material: mesh.material, proxy }))
    owner.addEventListener("dispose", () => freed.push(name));
  assert.throws(() => capture(() => {
    assert.equal(draw(), proxy);
    throw Error("interrupted rear draw");
  }), /interrupted rear draw/);
  assert.equal(mesh.layers.mask, mask);
  assert.equal(mesh.count, count);
  assert.equal(draw(), undefined);
  const visible = new Matrix4().makeTranslation(0, 0, -5);
  for (let i = 0; i < 1025; i++) mesh.setMatrixAt(i, visible);
  mesh.instanceMatrix.needsUpdate = true;
  capture(() => {
    assert.equal(draw(), undefined);
    assert.equal(mesh.layers.mask, mask);
    assert.equal(mesh.count, 3100, "the last visible slot survives the fallback");
  });
  release();
  assert.deepEqual(freed, ["proxy"]);
  assert.equal(proxy.parent, null);
  capture(() => assert.equal(mesh.count, count));
});
