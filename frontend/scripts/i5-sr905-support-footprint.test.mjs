import assert from 'node:assert/strict';
import test from 'node:test';
import { footprint, intersectionArea } from './i5-sr905-support-footprint.mjs';

test('clipping preserves partial overlap under reversed winding and gives zero on a shared edge', () => {
  const t = [[0,0],[2,0],[0,2]];
  const shifted = [[1,0],[3,0],[1,2]];
  assert.equal(intersectionArea(t, shifted), 0.5);
  assert.equal(intersectionArea(t, shifted.toReversed()), 0.5);
  assert.equal(intersectionArea(t, [[0,0],[2,0],[0,-2]]), 0);
});

test('the west ribbon alone misses part of the pinned ramp at the SR-905 junction', () => {
  const result = footprint('f786ff72879b2acc134aae3755ae703cfd0e4f34');
  assert.ok(Math.abs(result.rampAreaM2 - 761.602250) < 0.000001);
  assert.ok(Math.abs(result.outsideWestM2 - 0.239498) < 0.000001);
  assert.ok(Math.abs(result.eastOnlyM2 - 0.239492) < 0.000001);
  assert.ok(result.outsideBothM2 > 0 && result.outsideBothM2 < 0.00001);
});
