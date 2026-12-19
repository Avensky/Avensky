import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {faceGradePct} from '../../scripts/i5-sr905-protected-cut-blend.mjs';
import {terrainOffsets} from '../../scripts/i5-sr905-return-terrain.mjs';

test('elevation-only return fit meets the face grade bound and exposes the remaining source ramp overlap', t => {
  const input = execFileSync(process.execPath, ['frontend/scripts/i5-sr905-return-refit.mjs', '--grade-fit']);
  const control = JSON.parse(input);
  const fit = JSON.parse(execFileSync('python3', ['frontend/scripts/i5-sr905-return-elevation-fit.py'], {input}));
  assert.equal(fit.parentGeometrySha256, control.geometrySha256);
  assert.equal(fit.triangles.length, 101);
  assert.deepEqual(fit.sourceAdjacency, [4291, 3608]);
  const coordinates = Buffer.alloc(fit.triangles.length * 9 * 8);
  fit.triangles.flat(2).forEach((value, index) => coordinates.writeDoubleLE(value, index * 8));
  assert.equal(createHash('sha256').update(coordinates).digest('hex'), fit.triangleFloat64LeSha256);
  const heights = new Map();
  for (const [i, face] of fit.triangles.entries()) {
    for (const [j, [x, y, z]] of face.entries()) {
      const original = control.triangles[i][j];
      assert.deepEqual([x, z], [original[0], original[2]]);
      const key = JSON.stringify([x,z]);
      if (heights.has(key)) assert.equal(y, heights.get(key));
      heights.set(key, y);
      if (i >= 84) assert.ok(y >= original[1] - 1e-8);
    }
    const [a,b,c] = face;
    assert.ok((b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]) > 0);
    assert.ok(faceGradePct(face) <= fit.gradeLimitPct);
  }
  for (const [face, corner] of [[0,0],[0,1],[83,1],[83,2],[100,1]]) {
    assert.deepEqual(fit.triangles[face][corner], control.triangles[face][corner]);
  }
  const bytes = execFileSync('git', ['show', fit.worldRevision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer:64e6});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), fit.collisionSha256);
  const offsets = terrainOffsets(fit.triangles, JSON.parse(bytes).authored_layout.objects);
  const above = id => offsets.find(row => row.id === id).highest.deltaM;
  assert.ok(Math.abs(above('bi-i5-1-0')) < 1e-8);
  assert.ok(above('bi-i5-905-ramp-0') > 0.1);
  assert.match(fit.status, /^inactive/);
  t.diagnostic(JSON.stringify({mesh:fit.triangleFloat64LeSha256,
    peakStripPct:Math.max(...fit.triangles.slice(0,84).map(faceGradePct)),
    peakWingPct:Math.max(...fit.triangles.slice(84).map(faceGradePct)),
    sourceRampAboveM:above('bi-i5-905-ramp-0'),westRoadAboveM:above('bi-sr905-west-0')}));
});
