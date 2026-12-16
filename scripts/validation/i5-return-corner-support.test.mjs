import assert from 'node:assert/strict';
import test from 'node:test';
import {covers} from './i5-return-corner-support.mjs';

test('vertical ray admits interior and boundary points under either winding', () => {
  const triangle = [[2,3],[6,3],[2,7]];
  for (const face of [triangle, triangle.toReversed()]) {
    for (const hit of [[3,4],[4,5],[2,3]]) assert.equal(covers(face,hit), true);
    assert.equal(covers(face,[4,5.01]), false);
  }
});

test('zero projected area cannot support a vertical chassis query', () => {
  assert.equal(covers([[1,1],[2,2],[3,3]],[2,2]), false);
});
