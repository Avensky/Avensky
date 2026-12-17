import assert from 'node:assert/strict';
import test from 'node:test';
import { seatTank } from '../scripts/seat-downtown-tanks.mjs';

function fixture() {
  const gltf = { nodes: [{ name: 'Tank_cell', mesh: 0, translation: [17, 8, 12] }], scenes: [{ nodes: [0] }] };
  const placements = [{ family: 'WaterTank', source: 'Tank_01', batch: 'Tank_cell', sourceCenter: [25, 30, 35] }];
  const feet = Array.from({ length: 4 }, () => ({ samples: 7, missingSamples: 0, gapRange: [-4, -4],
    surfaces: ['Downtown_block'], materials: ['Roof_02'] }));
  return { gltf, placements, record: { id: 'Tank_01', status: 'surface-above-feet', tolerance: .1, feet } };
}

test('seating a tank moves only its vertical position and corresponding placement centre', () => {
  const { gltf, placements, record } = fixture();
  assert.equal(seatTank(gltf, placements, record).verticalOffsetSourceUnits, 4);
  assert.deepEqual(gltf.nodes[0].translation, [17, 12, 12]);
  assert.deepEqual(placements[0].sourceCenter, [25, 34, 35]);
});

test('seating refuses mixed evidence, shared cells, attached nodes and sloped supports', () => {
  for (const edit of [
    ({ record }) => { record.status = 'outside-excerpt'; },
    ({ record }) => { record.feet[0].materials = ['Paving']; },
    ({ record }) => { record.feet[1].gapRange = [-4.1, -3.5]; },
    ({ record }) => { record.feet[0].missingSamples = 2; },
    ({ placements }) => { placements.push({ ...placements[0], source: 'Tank_02' }); },
    ({ gltf }) => { gltf.nodes.push({ children: [0] }); },
  ]) {
    const data = fixture();
    edit(data);
    const saved = structuredClone(data);
    assert.throws(() => seatTank(data.gltf, data.placements, data.record));
    assert.deepEqual(data, saved);
  }
});
