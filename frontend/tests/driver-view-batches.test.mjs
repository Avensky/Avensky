import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  BufferGeometry, Float32BufferAttribute, Frustum, Matrix4, Mesh, MeshStandardMaterial,
  Object3D, PerspectiveCamera, Scene, Vector3, Vector4,
} from "three";
import { prepareDriverViewBatches } from "../src/vehicles/cockpit/driverViewBatches.ts";

const renderer = { getRenderTarget: () => null, xr: { isPresenting: false } };

function draw(mesh, scene, camera, gl = renderer) {
  const { geometry, material } = mesh, original = geometry.drawRange;
  mesh.onBeforeRender(gl, scene, camera, geometry, material);
  const range = { ...geometry.drawRange };
  mesh.onAfterRender(gl, scene, camera, geometry, material);
  assert.equal(geometry.drawRange, original);
  assert(mesh.visible);
  return range;
}

function strip() {
  const geometry = new BufferGeometry(), indices = [], positions = [];
  for (const x of [-30, 0, 30, 0, 30]) {
    const n = positions.length / 3;
    positions.push(x, 0, -5, x + .2, 0, -5, x, .2, -5);
    for (let i = 0; i < (n === 12 ? 1 : 16); i++) indices.push(n, n + 1, n + 2);
  }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, new MeshStandardMaterial());
  mesh.userData.staticVehicleParts = [{ name: "roof" }, { name: "bumper" }];
  return mesh;
}

test("driver clips only offscreen ends, keeps internal gaps, and restores the full shared geometry", () => {
  const scene = new Scene(), camera = new PerspectiveCamera(75, 1, .05, 200);
  const rig = prepareDriverViewBatches(scene);
  rig.update(camera);
  const mesh = strip(), remote = mesh.clone();
  scene.add(mesh);
  rig.update(camera);
  const { geometry } = mesh, original = geometry.drawRange;
  const visible = { start: 48, count: 144 };
  assert.deepEqual(draw(mesh, scene, camera), visible);
  assert.equal(remote.geometry, geometry);
  assert.deepEqual(draw(remote, scene, camera), original);
  assert.deepEqual(draw(mesh, scene, camera.clone()), original);
  assert.deepEqual(draw(mesh, scene, camera, { ...renderer, getRenderTarget: () => ({}) }), original);
  assert.deepEqual(draw(mesh, scene, camera, { ...renderer, xr: { isPresenting: true } }), original);
  scene.overrideMaterial = mesh.material;
  assert.deepEqual(draw(mesh, scene, camera), original);
  scene.overrideMaterial = null;
  mesh.material.displacementMap = {};
  assert.deepEqual(draw(mesh, scene, camera), original);
  mesh.material.displacementMap = null;
  camera.position.x = 30;
  camera.updateMatrixWorld();
  assert.deepEqual(draw(mesh, scene, camera), { start: 96, count: 99 }, "keep the partial last run");
  camera.position.x = 12;
  camera.updateMatrixWorld();
  const omitted = draw(mesh, scene, camera);
  assert(omitted.start > geometry.index.count && omitted.count === 0);
  camera.position.x = 0;
  camera.updateMatrixWorld();
  mesh.onBeforeRender(renderer, scene, camera, geometry, mesh.material);
  assert.notEqual(geometry.drawRange, original);
  rig.update(null);
  assert.equal(geometry.drawRange, original, "an interrupted render cannot affect the next frame");
  assert.deepEqual(draw(mesh, scene, camera), original);
  scene.remove(mesh);
  const next = strip();
  scene.add(next);
  rig.update(camera);
  assert.equal(mesh.onBeforeRender, Object3D.prototype.onBeforeRender);
  assert.deepEqual(draw(next, scene, camera), visible);
  next.geometry.attributes.position.needsUpdate = true;
  assert.deepEqual(draw(next, scene, camera), original);
  rig.dispose();
  assert.equal(next.onBeforeRender, Object3D.prototype.onBeforeRender);
  assert.equal(next.onAfterRender, Object3D.prototype.onAfterRender);
});

const path = process.env.AVENSKY_BRZ_GLB ?? process.env.AVENSKY_BRZ_MODEL_PATH;
test("installed BRZ keeps every potentially visible triangle through driver look and FOV changes",
  { skip: !path && "Set AVENSKY_BRZ_GLB to exercise the installed BRZ." }, async t => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { batchStaticVehicleMeshes } = await import("../src/vehicles/tools/staticVehicleBatches.ts");
    const { GARAGE_STATIONS } = await import("../src/game/preview/garageStations.ts");
    const { scene, animations } = await loadVehicleGeometry(new Uint8Array(await readFile(path)));
    const root = scene.getObjectByName("VEHICLE_ROOT");
    const batches = batchStaticVehicleMeshes(root, {
      protectedNames: [...GARAGE_STATIONS.brz.steeringParts, "Mesh117_black1_0"], animations,
    });
    const rig = prepareDriverViewBatches(root);
    try {
      root.position.set(13, -2, 205);
      root.rotation.set(.08, -.4, .02);
      scene.updateMatrixWorld(true);
      const camera = new PerspectiveCamera(75, 844 / 390, .05, 2000);
      camera.up.transformDirection(root.matrixWorld);
      rig.update(camera);
      assert(root.getObjectByName("Mesh117_black1_0"), "shift lever remains independent");
      for (const [yaw, fov] of [[-11, 75], [62, 65], [-70, 95], [140, 47], [-11, 75]]) {
        const eye = new Vector3(.360000209, .988067689, -.105361969), turn = yaw * Math.PI / 180;
        camera.position.copy(root.localToWorld(eye.clone()));
        camera.lookAt(root.localToWorld(eye.add(new Vector3(Math.sin(turn), -Math.tan(Math.PI / 12), Math.cos(turn)))));
        camera.fov = fov;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const frustum = new Frustum().setFromProjectionMatrix(projection), point = new Vector4();
        let saved = 0, skipped = 0;
        for (const mesh of root.children) {
          if (!mesh.userData.staticVehicleParts || !frustum.intersectsObject(mesh)) continue;
          const { index, attributes: { position } } = mesh.geometry;
          const { start, count } = draw(mesh, scene, camera);
          if (count === Infinity) continue;
          if (!count) skipped++;
          saved += (index.count - count) / 3;
          // Check every omitted triangle independently in homogeneous clip
          // coordinates. Its vertices must agree on an excluding plane.
          const clip = projection.clone().multiply(mesh.matrixWorld);
          for (let i = 0; i < index.count; i += 3) {
            if (i >= start && i < start + count) continue;
            let outside = 63;
            for (let j = i; j < i + 3; j++) {
              const k = index.getX(j);
              const { x, y, z, w } = point.set(position.getX(k), position.getY(k), position.getZ(k), 1).applyMatrix4(clip);
              outside &= (x < -w ? 1 : 0) | (x > w ? 2 : 0) | (y < -w ? 4 : 0) |
                (y > w ? 8 : 0) | (z < -w ? 16 : 0) | (z > w ? 32 : 0);
            }
            assert(outside, "retained all triangles crossing the viewing volume");
          }
        }
        if (yaw === -11) {
          t.diagnostic(`Parked BRZ skipped ${saved} triangles and ${skipped} complete draws`);
          assert(saved > 8000 && skipped >= 2);
        }
      }
    } finally {
      rig.dispose();
      batches.dispose();
    }
  });
