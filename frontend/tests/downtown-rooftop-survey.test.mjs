import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Vector3 } from 'three';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { survey, surveyFiles } from '../scripts/survey-downtown-rooftops.mjs';

function tank(x, name, y = 0) {
  const vertices = [new Vector3(x, y - 0.1, 0), new Vector3(x, y + 8, 0)];
  for (const dx of [-2, 2]) {
    for (const z of [-2, 2]) {
      for (const [a, b] of [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]]) {
        vertices.push(new Vector3(x + dx + a, y, z + b));
      }
    }
  }
  const bounds = new Box3().setFromPoints(vertices);
  return { placement: { batch: 'Tank_cell', source: name, sourceCenter: bounds.getCenter(new Vector3()).toArray() }, vertices };
}

function deck(lo, hi, y, zMin = -5, zMax = 5) {
  const vertices = [new Vector3(lo, y, zMin), new Vector3(hi, y, zMin), new Vector3(hi, y, zMax), new Vector3(lo, y, zMax)];
  return { name: 'FlatDeck', material: 'Roof_01', vertices, bounds: new Box3().setFromPoints(vertices), indices: [0, 1, 2, 0, 2, 3] };
}

function result(tanks, surfaces) {
  return survey(tanks.map(t => t.placement), [{ name: 'Tank_cell', vertices: tanks.flatMap(t => t.vertices) }], surfaces, 0.05).records;
}

test('surveys separate tanks within one material batch and excludes outside placements', () => {
  const records = result([tank(0, 'flush'), tank(12, 'embedded'), tank(30, 'unmapped')], [deck(-6, 5, 0), deck(7, 17, 1.25)]);
  assert.deepEqual(records.map(r => r.status), ['contact', 'surface-above-feet', 'outside-excerpt']);
  assert.ok(records[0].feet.every(f => f.contactSamples === 5 && f.gapRange.every(g => Math.abs(g) === 0)));
  assert.ok(records[1].feet.every(f => f.gapRange.every(g => g === -1.25)));
});

test('distinguishes a gap, missing rendered roof triangles and an excerpt clipped across the feet', () => {
  const [floating] = result([tank(0, 'high', 3)], [deck(-4, 4, 0)]);
  assert.equal(floating.status, 'gap');
  assert.deepEqual(floating.feet[0].gapRange, [3, 3]);
  const [voided] = result([tank(0, 'hole')], [deck(-8, -4, 0), deck(4, 8, 0)]);
  assert.equal(voided.status, 'no-surface-in-export');
  const [clipped] = result([tank(0, 'edge')], [deck(-1, 5, 0)]);
  assert.equal(clipped.status, 'excerpt-edge');
});

test('reports partial pad contact on the edge of a roof and rejects unmatched base geometry', () => {
  const [partial] = result([tank(0, 'overhang')], [deck(-5, 2.05, 0), deck(3, 6, -5)]);
  assert.equal(partial.status, 'mixed-support');
  assert.ok(partial.feet.some(f => f.contactSamples > 0 && f.missingSamples > 0));
  const unknown = tank(0, 'different');
  unknown.vertices = unknown.vertices.slice(0, 2);
  assert.equal(result([unknown], [deck(-5, 5, 0)])[0].status, 'unresolved-base-or-index');
});

test('records material roles and keeps unrelated horizontal geometry out of rooftop repairs', () => {
  const pavement = { ...deck(-5, 5, 0), material: 'Asphalt' };
  const [record] = result([tank(0, 'street')], [pavement]);
  assert.equal(record.status, 'unverified-surface-role');
  assert.deepEqual(record.feet[0].materials, ['Asphalt']);
});

test('reads original-frame GLBs with transformed parents and retains coverage beyond shortlisted geometry', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'downtown-survey-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const io = new NodeIO();
  async function writeScene(file, entries) {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const parent = doc.createNode().setTranslation([70, 15, -8]).setScale([2, 2, 2]);
    doc.createScene().addChild(parent);
    for (const { name, material, vertices, indices } of entries) {
      const positions = doc.createAccessor().setType('VEC3').setBuffer(buffer)
        .setArray(Float32Array.from(vertices.flatMap(v => v.toArray())));
      const primitive = doc.createPrimitive().setAttribute('POSITION', positions);
      if (indices) primitive.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Uint32Array.from(indices)));
      if (material) primitive.setMaterial(doc.createMaterial(material));
      parent.addChild(doc.createNode(name).setMesh(doc.createMesh().addPrimitive(primitive)));
    }
    await io.write(file, doc);
  }
  const tankFixture = tank(0, 'surveyed');
  const farTank = tank(20, 'alley');
  const buildingPath = join(folder, 'buildings.glb');
  const propsPath = join(folder, 'props.glb');
  await writeScene(propsPath, [{ name: 'Tank_cell', vertices: [...tankFixture.vertices, ...farTank.vertices] }]);
  await writeScene(buildingPath, [deck(-4, 4, -0.5), deck(30, 34, -1)]);
  const placements = [tankFixture, farTank].map(({ placement }) => ({
    ...placement, family: 'WaterTank',
    sourceCenter: new Vector3(...placement.sourceCenter).multiplyScalar(2).add(new Vector3(70, 15, -8)).toArray(),
  }));
  const { records } = await surveyFiles(propsPath, buildingPath, placements);
  assert.deepEqual(records.map(r => r.status), ['gap', 'no-surface-in-export']);
  assert.deepEqual(records[0].feet[0].gapRange, [1, 1]);
});
