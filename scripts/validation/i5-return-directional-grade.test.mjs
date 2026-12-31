import assert from 'node:assert/strict';
import test from 'node:test';
import { faceSlope } from './i5-return-directional-grade.mjs';

test('both triangles recover the same signed slopes on a skewed banked strip', () => {
  // Rotate the cross-row and forward axes onto opposite diagonals.
  const point = (u,v) => [(u-v)/Math.SQRT2, 1+.04*u-.08*v, (u+v)/Math.SQRT2];
  const a=point(0,0), b=point(3,0), c=point(.5,2), d=point(3.5,2);
  for (const slope of [faceSlope(a,b,c,1),faceSlope(c,d,b,-1)]) {
    assert.ok(Math.abs(slope.crossPct-4)<1e-9);
    assert.ok(Math.abs(slope.alongPct+8)<1e-9);
    assert.ok(Math.abs(slope.gradePct-Math.hypot(4,8))<1e-9);
  }
  assert.throws(() => faceSlope(a,a,d,1), /collapsed/);
  assert.throws(() => faceSlope(a,b,a,1), /zero face area/);
});
