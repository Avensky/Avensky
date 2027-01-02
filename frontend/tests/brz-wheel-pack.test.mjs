import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { loadVehicleGeometry } from '../scripts/load-vehicle-geometry.mjs';
import { splitBrz, restoreBrz } from '../scripts/brz-progressive.mjs';
import { instanceBrzWheels, removeBrzHubEmblem } from '../scripts/brz-wheel-instances.mjs';
import { applyStockRubber, hasStockRubber } from '../src/vehicles/tools/stockRubber.ts';
import { packBrzWheels } from '../scripts/brz-wheel-pack.mjs';

const corners = ['FL', 'FR', 'RL', 'RR'];
function fixture() {
  const car = new Group();
  car.position.set(-3, 1, 0);
  car.rotation.y = 0.4;
  car.scale.setScalar(1.7);
  const parts = Array.from({ length: 4 }, () => new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  for (const id of corners) {
    const group = new Group();
    group.name = 'WHEEL_' + id + '_Detail';
    group.position.set(id[1] === 'L' ? 1 : -1, 0.3, id[0] === 'F' ? 1 : -1);
    group.rotation.set(0.03, id[1] === 'L' ? Math.PI : 0, -0.02);
    group.add(...parts.map(p => p.clone()));
    car.add(group);
  }
  car.updateMatrixWorld(true);
  return car;
}

test('four static batches preserve all wheel poses under a transformed car and release their instance buffers', () => {
  const car = fixture(), groups = car.children.slice();
  const expected = groups.map(g => g.children.map(m => m.matrixWorld.clone()));
  const { counts, dispose } = instanceBrzWheels(car);
  assert.deepEqual(counts, { corners: 4, before: 16, after: 4 });
  const batches = car.children.filter(c => c.isInstancedMesh);
  assert.equal(batches.length, 4);
  car.updateMatrixWorld(true);
  let disposed = 0;
  batches.forEach((batch, slot) => {
    batch.addEventListener('dispose', () => disposed++);
    assert.equal(batch.count, 4);
    for (let i = 0; i < 4; i++) {
      const pose = new Matrix4();
      batch.getMatrixAt(i, pose);
      assert.ok(pose.determinant() > 0);
      pose.premultiply(batch.matrixWorld);
      assert.ok(pose.elements.every((v, j) => Math.abs(v - expected[i][slot].elements[j]) < 1e-6));
    }
  });
  assert.ok(groups.every(group => group.children.length === 0));
  dispose();
  assert.equal(disposed, 4);
  assert.ok(groups.every(group => group.children.length === 4));
  assert.equal(car.children.length, 4);
});

test('rejects unmeasured exports, incompatible components and reflections before detaching anything', () => {
  assert.throws(() => packBrzWheels(Buffer.from('other')), /measured BRZ/);
  for (const key of ['material', 'geometry', 'reflection']) {
    const car = fixture(), mesh = car.children[3].children[3];
    if (key === 'reflection') mesh.scale.x = -1;
    else mesh[key] = mesh[key].clone();
    assert.throws(() => instanceBrzWheels(car), /BRZ wheel/);
    assert.ok(car.children.every(g => g.children.length === 4));
  }
});

// The left and right tire meshes use different sidewall triangulation. Measure
// distance to the opposing surface, including vertices along subdivided edges.
function deviation(source, target) {
  const tree = new MeshBVH(target.geometry, { indirect: true });
  const transform = target.matrixWorld.clone().invert().multiply(source.matrixWorld);
  const points = source.geometry.attributes.position, p = new Vector3(), hit = {};
  let max = 0;
  for (let i = 0; i < points.count; i++) {
    p.fromBufferAttribute(points, i).applyMatrix4(transform);
    max = Math.max(max, tree.closestPointToPoint(p, hit).distance);
  }
  return max;
}

test('measured BRZ preserves brake placement and detailed wheel surfaces while shrinking only the exterior', async t => {
  const path = process.env.AVENSKY_BRZ_GLB || new URL('../public/models/vehicles/land/sports-cars/brz/model.glb', import.meta.url);
  const source = await readFile(path);
  if (source.toString('ascii', 0, 4) !== 'glTF' && !process.env.AVENSKY_BRZ_GLB && !process.env.REQUIRE_GARAGE_GLB)
    return t.skip('Hydrate the BRZ hero or set AVENSKY_BRZ_GLB to test the private source.');
  const baseline = splitBrz(source);
  const packed = packBrzWheels(source), parts = splitBrz(packed);
  assert.ok(source.equals(restoreBrz(baseline)));
  assert.ok(packed.equals(restoreBrz(parts)));
  assert.ok(parts[0].length < 0.6 * baseline[0].length);
  assert.ok(packed.length < 0.75 * source.length);
  assert.deepEqual(parts.slice(1), baseline.slice(1));
  const { scene: original } = await loadVehicleGeometry(source);
  const { scene: optimized } = await loadVehicleGeometry(packed);
  original.updateMatrixWorld(true);
  optimized.updateMatrixWorld(true);
  let brakes = 0, maxTire = 0, maxRim = 0;
  for (const id of corners) {
    const group = 'WHEEL_' + id;
    const before = original.getObjectByName(group);
    const after = optimized.getObjectByName(group);
    const byMaterial = new Map();
    after.traverse(m => { if (m.isMesh) byMaterial.set(m.material.name, m); });
    assert.equal(byMaterial.size, before.children.length - 1);
    for (const part of before.children) {
      const name = part.material.name, fitted = byMaterial.get(name);
      if (name.endsWith('_logo')) {
        assert.equal(fitted, undefined);
      } else if (name.includes('_Disc')) {
        assert.deepEqual(part.matrixWorld.elements, fitted.matrixWorld.elements);
        assert.deepEqual(part.geometry.attributes.position.array, fitted.geometry.attributes.position.array);
        brakes++;
      } else {
        const error = Math.max(deviation(part, fitted), deviation(fitted, part));
        if (name.endsWith('_Tyre')) maxTire = Math.max(maxTire, error);
        else maxRim = Math.max(maxRim, error);
      }
    }
  }
  assert.equal(brakes, 6);
  // Allow the two extra FR sidewall triangles to refine the left tire arc by
  // less than half a millimeter. Rims have the same topology on both sides.
  t.diagnostic('Largest vertex-to-surface deviations in mm, rims ' + maxRim * 1000 + ', tires ' + maxTire * 1000);
  assert.ok(maxRim < 0.00005);
  assert.ok(maxTire < 0.0005);
  const releaseRubber = applyStockRubber(optimized, 'brz');
  removeBrzHubEmblem(optimized);
  for (const id of corners) {
    const chrome = optimized.getObjectByName('WHEEL_' + id + '_Detail').children.find(m => m.material.name.endsWith('_rim_chrome'));
    assert.equal(chrome.geometry.index.count, 4467 * 3);
  }
  const wheels = instanceBrzWheels(optimized);
  assert.deepEqual(wheels.counts, { corners: 4, before: 16, after: 4 });
  const tires = optimized.children.filter(m => m.isInstancedMesh && hasStockRubber(m));
  assert.equal(tires.length, 1);
  assert.equal(tires[0].count, 4);
  wheels.dispose();
  releaseRubber();
  for (const id of corners) {
    const detail = optimized.getObjectByName('WHEEL_' + id + '_Detail');
    assert.equal(detail.children.length, 4);
    assert.ok(detail.children.every(part => !hasStockRubber(part)));
  }
});
