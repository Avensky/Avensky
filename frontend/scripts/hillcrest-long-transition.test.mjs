import assert from 'node:assert/strict';
import test from 'node:test';
import { longTransition } from './hillcrest-long-transition.mjs';
import { faces } from './i5-sr905-receiver-fit.mjs';

const result = longTransition();

test('two-piece elevation fit covers the tangent footprint and all four independently pinned wheel sites', () => {
  assert.deepEqual(result.wheelResiduals.map(v => [v.axle,v.lateralM]), [
    ['front',-.84],['front',.84],['rear',-.89],['rear',.89],
  ]);
  assert.ok(result.wheelResiduals.every(v => Math.abs(v.residualM)<.001));
  assert.ok(Math.abs(result.overlapM2-40.67191555)<.00001);
  assert.ok(result.maxOverlapErrorM<.001);
  assert.ok(result.maxUncoveredM2<1e-7);
});

test('saved overlay triangles face up and join on the same mitered edge', () => {
  const patches = JSON.parse(JSON.stringify(result.patches));
  assert.deepEqual(patches.map(o => o.id), ['bin-hillcrest-approach-0','bin-hillcrest-approach-1']);
  for (const patch of patches) for (const {plan:[a,b,c]} of faces(patch)) {
    assert.ok((b[1]-a[1])*(c[0]-a[0])-(b[0]-a[0])*(c[1]-a[1])>0);
  }
  assert.ok(result.jointErrorM<1e-7);
});

test('the outgoing overlap retains its control mismatch and the steepest edge stays visible', () => {
  assert.ok(Math.abs(result.outletControl.areaM2-result.outletCandidate.areaM2)<.00001);
  assert.ok(Math.abs(result.outletControl.maxGapM-result.outletCandidate.maxGapM)<.00001);
  assert.ok(Math.abs(result.outletCandidate.maxGapM-.114767)<.00001);
  assert.ok(Math.abs(result.peakEdgeGrade-.255473)<.00001);
});
