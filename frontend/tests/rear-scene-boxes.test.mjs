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
