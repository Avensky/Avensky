import assert from 'node:assert/strict';
import test from 'node:test';
import {windingPair} from '../../scripts/i5-sr905-return-winding.mjs';

test('matched upper-side cast and sphere query across return faces and shared seams', async () => {
  const pair = await windingPair({includeMesh:true});
  assert.equal(pair.faceCenters, 82);
  assert.equal(pair.sharedEdgeMidpoints, 81);
  assert.equal(pair.control.length, 163);
  assert.equal(pair.reversed.length, 163);
  assert.equal(pair.uniqueVertices, 84);
  assert.equal(pair.reversedGeometry, 'd9f2f7300759cbbbbba4450d7f4adccf0046eb128015bee666cce91927fe3f4c');
  assert.equal(pair.mesh.verticesF32.length, 3 * pair.uniqueVertices);
  for (const [i, [a,b,c]] of pair.mesh.controlIndices.entries()) {
    assert.deepEqual(pair.mesh.reversedIndices[i], [a,c,b]);
  }
  for (let i = 0; i < pair.control.length; i++) {
    for (const variant of [pair.control[i], pair.reversed[i]]) {
      assert.ok(Math.abs(variant.rayDistance - 1) < 0.00002);
      assert.ok(variant.ballDistance < 0 && variant.ballDistance > -0.006);
      assert.ok(variant.rayNormalY > 0.999 && variant.ballNormalY > 0.999);
    }
    for (const field of Object.keys(pair.control[i])) {
      assert.ok(Math.abs(pair.control[i][field] - pair.reversed[i][field]) < 0.00001,
        'winding affected ' + field + ' at probe ' + i);
    }
  }
});
