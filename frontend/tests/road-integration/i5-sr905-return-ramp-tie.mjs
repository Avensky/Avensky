import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {returnRampTie} from '../../scripts/i5-sr905-return-ramp-tie.mjs';
import {faceGradePct} from '../../scripts/i5-sr905-protected-cut-blend.mjs';
import {terrainOffsets} from '../../scripts/i5-sr905-return-terrain.mjs';

test('I-5 return cannot clear its source ramp with the fixed footprint and 3% grade', () => {
  const fit = returnRampTie();
  assert.deepEqual(fit.sourceAdjacency, [4291, 3608]);
  assert.equal(fit.fixtureId, 'south-bay-i5-return-ramp-tie-v1');
  assert.equal(fit.status, 'inactive-blocked-ramp-intrusion');
  assert.equal(fit.rampConstraintCount, 290);
  const coordinates = Buffer.alloc(101 * 9 * 8);
  assert.equal(fit.triangles.length, 101);
  fit.triangles.flat(2).forEach((value, i) => coordinates.writeDoubleLE(value, i * 8));
  assert.equal(createHash('sha256').update(coordinates).digest('hex'), fit.triangleFloat64LeSha256);
  for (const face of fit.triangles) assert.ok(faceGradePct(face) <= 3);
  assert.ok(Math.abs(fit.rampIntrusionLowerBoundM - 0.106638368) < 1e-7);
  assert.ok(fit.rampIntrusionLowerBoundM <= fit.innerPolygonOptimumM);
  const bytes = execFileSync('git', ['show', fit.worldRevision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer: 64e6});
  const objects = JSON.parse(bytes).authored_layout.objects;
  const offsets = terrainOffsets(fit.triangles, [objects[214], objects[193], objects[208]]);
  const peak = id => offsets.find(row => row.id === id).highest.deltaM;
  assert.ok(Math.abs(peak('bi-i5-905-ramp-0') - fit.innerPolygonOptimumM) < 1e-8);
  assert.ok(Math.abs(peak('bi-i5-905-ramp-0') - 0.108450842) < 1e-7);
  assert.ok(Math.abs(peak('bi-i5-1-0')) < 1e-8);
  assert.ok(Math.abs(peak('bi-sr905-west-0') - 0.285971010) < 1e-7);
});
