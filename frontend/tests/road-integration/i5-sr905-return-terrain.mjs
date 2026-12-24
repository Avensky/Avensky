import assert from 'node:assert/strict';
import test from 'node:test';
import {returnTerrain, terrainOffsets} from '../../scripts/i5-sr905-return-terrain.mjs';

test('a rotated interior terrain patch exposes a raised corner between return-surface vertices', () => {
  const face = [[0,1,0], [10,1,0], [0,1,10]];
  const patch = {id: 'interior', piece: 'terrain-grid', yaw: 90, solid: true,
    position: [3,1,3], size: [2,1,2], terrain: {columns: 2,
      points: [[-.5,0,-.5],[.5,0,-.5],[-.5,0,.5],[.5,.5,.5]]}};
  const rows = terrainOffsets([face], [patch, {...patch, solid: false},
    {...patch, position: [20,1,20]}]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].facePairs, 2);
  assert.equal(rows[0].lowest.deltaM, 0);
  assert.equal(rows[0].highest.deltaM, .5);
  assert.deepEqual(rows[0].highest.plan, [4,2]);
});

test('the complete I-5 return strip stays above the overlapping ground tile', () => {
  const result = returnTerrain();
  assert.equal(result.world, 'binational_practice');
  assert.deepEqual(result.lanes, [4291, 3608]);
  const supports = result.offsets.filter(row => result.namedSupport.includes(row.id));
  assert.deepEqual(supports.map(row => row.sourceIndex), [192,193,208,214]);
  for (const row of supports) {
    assert.ok(Math.max(-row.lowest.deltaM, row.highest.deltaM) < 1e-6, row.id);
  }
  const others = result.offsets.filter(row => !result.namedSupport.includes(row.id));
  assert.deepEqual(others.map(row => row.id), ['binational-land-16-38']);
  const [ground] = others;
  assert.equal(ground.sourceIndex, 1215);
  assert.equal(ground.surfaceFaceCount, 82);
  assert.ok(Math.abs(ground.overlapAreaM2 - 78.205166491) < 1e-6);
  assert.ok(Math.abs(ground.highest.deltaM + 2.619547641) < 1e-6);
  assert.ok(Math.abs(ground.lowest.deltaM + 2.955013807) < 1e-6);
  assert.equal(result.activation, 'inactive');
});
