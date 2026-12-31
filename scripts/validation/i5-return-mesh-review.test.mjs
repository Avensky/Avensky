import assert from 'node:assert/strict';
import test from 'node:test';
import {inspectFaces} from './i5-return-mesh-review.mjs';

const a=[0,0,0], b=[0,0,1], c=[1,0,0], d=[1,0,1];
test('Y-up orientation and shared edges are measured independently', () => {
  assert.deepEqual(inspectFaces([[a,b,c],[c,b,d]]), {upward:2,downward:0,interior:1,boundary:4});
  assert.deepEqual(inspectFaces([[a,c,b],[c,d,b]]), {upward:0,downward:2,interior:1,boundary:4});
});
test('a flipped neighbor, extra face and collapsed projection are distinguishable', () => {
  assert.throws(() => inspectFaces([[a,b,c],[c,d,b]]), /inconsistent winding/);
  assert.throws(() => inspectFaces([[a,b,c],[c,b,d],[b,c,[2,0,2]]]), /non-manifold/);
  assert.throws(() => inspectFaces([[a,b,[0,1,0]]]), /zero projected area/);
});
