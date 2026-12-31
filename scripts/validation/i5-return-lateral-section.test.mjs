import assert from 'node:assert/strict';
import test from 'node:test';
import { lateralSection } from './i5-return-lateral-section.mjs';

test('the first exit sets the run and interpolated height in the outward direction', () => {
  // Synthetic diagonal cross-section, plus an earlier-listed distant island
  // and an edge behind the start. Both must be irrelevant to the result.
  const inner = [-3, 7, -4], outer = [0, 7, 0];
  const near = [[1, 4, 5.5], [9, 12, -0.5]];
  const far = near.map(([x,y,z]) => [x+6,y,z+8]);
  const behind = near.map(([x,y,z]) => [x-6,y,z-8]);
  for (const edge of [near, [...near].reverse()]) {
    const section = lateralSection(inner, outer, [far, behind, edge]);
    assert.ok(Math.abs(section.runM - 5) < 1e-10);
    assert.ok(Math.abs(section.boundaryY - 6) < 1e-10);
    assert.ok(Math.abs(section.slopePct + 20) < 1e-10);
  }
});

test('an intersection with the prolongation of a boundary segment is excluded', () => {
  assert.throws(() => lateralSection([-1,1,0], [0,1,0], [
    [[2,0,1], [2,0,2]], [[-1,0,-1], [-1,0,1]]
  ]), /missing outward receiver boundary/);
});
