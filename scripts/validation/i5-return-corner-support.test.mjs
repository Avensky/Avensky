import assert from 'node:assert/strict';
import test from 'node:test';
import {covers, perimeterEdges, segmentDistance} from './i5-return-corner-support.mjs';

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

test('pavement margin excludes shared diagonals and clamps to the segment ends', () => {
  for (const faces of [[[0,1,2],[0,2,3]], [[2,1,0],[3,2,0]]]) {
    const vertices = [[0,0],[2,0],[2,2],[0,2]];
    const edges = perimeterEdges(faces);
    assert.equal(edges.length, 4);
    assert.equal(Math.min(...edges.map(([a,b]) => segmentDistance([1,1],vertices[a],vertices[b]))), 1);
  }
  assert.equal(segmentDistance([5,4],[0,0],[2,0]), 5);
  assert.equal(segmentDistance([3,4],[0,0],[0,0]), 5);
});
