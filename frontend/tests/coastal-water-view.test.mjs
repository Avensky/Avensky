import assert from 'node:assert/strict';
import test from 'node:test';
import { Frustum, InstancedMesh, Matrix4, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3 } from 'three';
import harbor from '../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json' with { type: 'json' };
import cycle from '../../avenlab-server/src/assets/weather-cycle.json' with { type: 'json' };
import { swells } from '../src/world/coastalWaves.ts';
import { registerCoastalWater, withRearSceneView } from '../src/world/rearSceneView.ts';

function fixture(t, segments = 80) {
  const tiles = harbor.authored_layout.objects.filter(o => o.piece === 'coastal-water-visual');
  const scene = new Scene(), geometry = new PlaneGeometry(1, 1, segments, segments);
  const mesh = new InstancedMesh(geometry, new ShaderMaterial(), tiles.length);
  tiles.forEach(({ position: [x, y, z], size: [w, h, d], yaw }, i) => {
    mesh.setMatrixAt(i, new Matrix4().makeRotationY(yaw * Math.PI / 180)
      .scale(new Vector3(w, 1, d)).setPosition(x, y + h, z));
  });
  mesh.instanceMatrix.needsUpdate = true;
  const camera = new PerspectiveCamera(2 * Math.atan(Math.tan(75 * Math.PI / 360) / 3.2) * 180 / Math.PI, 3.2, .025, 200);
  camera.position.set(-57.19, 1.21, -272.07);
  camera.rotation.y = -.0034442;
  scene.add(mesh, camera); scene.updateMatrixWorld(true);
  t.after(() => { mesh.dispose(); geometry.dispose(); mesh.material.dispose(); });
  const state = () => [mesh.count, mesh.geometry.drawRange.start, mesh.geometry.drawRange.count];
  return { scene, mesh, camera, geometry, state, capture: fn => withRearSceneView(scene, camera, fn) };
}

test('Harbor rear view keeps one tile and nine full rows without rewriting any buffers', t => {
  const { scene, mesh, geometry, state, capture } = fixture(t);
  const attrs = [mesh.instanceMatrix, geometry.index, geometry.attributes.position];
  const snapshots = attrs.map(a => [a.version, a.array.slice()]);
  const full = [4, 0, Infinity], rear = [1, 0, 9 * 80 * 6];
  assert.deepEqual(capture(state), full);
  const release = registerCoastalWater(scene, mesh);
  assert.deepEqual(capture(state), rear);
  assert.deepEqual(state(), full);
  assert.throws(() => capture(() => { assert.deepEqual(state(), rear); throw Error('interrupted'); }), /interrupted/);
  assert.deepEqual(state(), full);
  assert.equal(mesh.visible, true);
  assert.equal(mesh.geometry, geometry);
  [mesh.instanceMatrix, geometry.index, geometry.attributes.position].forEach((a, i) => {
    assert.equal(a, attrs[i]);
    assert.deepEqual([a.version, a.array], snapshots[i]);
  });
  release();
  assert.deepEqual(capture(state), full);
});

test('unrecognized geometry and existing draw ranges keep their original submissions', t => {
  const { scene, mesh, geometry, state, capture } = fixture(t);
  t.after(registerCoastalWater(scene, mesh));
  geometry.setDrawRange(12, 900);
  assert.deepEqual(capture(state), [4, 12, 900]);
  geometry.setDrawRange(0, Infinity);
  mesh.geometry = geometry.clone();
  try { assert.deepEqual(capture(state), [4, 0, Infinity]); }
  finally { mesh.geometry.dispose(); mesh.geometry = geometry; }
});

test('omitted triangles stay outside the moving sensor even at the maximum weather swell', t => {
  const { scene, mesh, camera, geometry, capture } = fixture(t, 12);
  const height = swells.reduce((sum, w) => sum + Math.abs(w.amplitude), 0) * Math.max(
    ...[...cycle.phases, ...cycle.regions].map(w => w.swell), cycle.cyclone.eyeSwell, cycle.cyclone.wallSwell);
  mesh.rotation.set(.02, -.29, .04);
  mesh.position.set(25, 2, -8);
  const m = new Matrix4();
  mesh.getMatrixAt(1, m); mesh.setMatrixAt(1, m.multiply(new Matrix4().makeRotationY(.51)));
  mesh.instanceMatrix.needsUpdate = true;
  scene.updateMatrixWorld(true);
  t.after(registerCoastalWater(scene, mesh));
  // Independently evaluate the shader's x, 0, -y mapping on the actual indexed vertices.
  const positions = geometry.attributes.position, indices = geometry.index;
  const tiles = Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld);
    return Array.from({ length: positions.count }, (_, j) =>
      new Vector3(positions.getX(j), 0, -positions.getY(j)).applyMatrix4(m));
  });
  let rejected = 0, drawn = 0;
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 12;
    camera.position.set(240 * Math.sin(angle), 12 * Math.cos(angle), 250 * Math.cos(angle));
    camera.rotation.set(.3 * Math.sin(angle), angle * 1.5, .1 * Math.cos(angle));
    camera.updateMatrixWorld(true);
    const { planes } = new Frustum().setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    capture(() => {
      const { start, count } = geometry.drawRange;
      for (const [tile, vertices] of tiles.entries()) for (let j = 0; j < indices.count; j += 3) {
        if (mesh.visible && tile < mesh.count && j >= start && j < start + count) { drawn++; continue; }
        rejected++;
        assert.ok(planes.some(p => [0, 1, 2].every(k =>
          p.distanceToPoint(vertices[indices.getX(j + k)]) + height * Math.abs(p.normal.y) < 0)),
        `pose ${i}, tile ${tile}, triangle ${j / 3} lacks a separating plane`);
      }
    });
  }
  assert.ok(rejected > 0 && drawn > 0);
});
