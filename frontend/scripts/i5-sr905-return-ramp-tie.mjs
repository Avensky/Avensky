// Disposable surface study of the directed ramp 4291 -> I-5 lane 3608.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {returnGradeFit} from './i5-sr905-return-refit.mjs';
import {area, intersection} from './i5-sr905-support-footprint.mjs';
import {barycentric, faces, height} from './i5-sr905-receiver-fit.mjs';

export function returnRampTie() {
  const parent = returnGradeFit();
  const bytes = execFileSync('git', ['show', parent.worldRevision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer: 64e6});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), parent.collisionSha256);
  const ramp = JSON.parse(bytes).authored_layout.objects[214];
  assert.equal(ramp.id, 'bi-i5-905-ramp-0');
  const rampFaces = faces(ramp);
  const constraints = [];
  // Surface separation is affine on each intersection polygon. Its extrema
  // occur at vertices, including crossings inside either triangle's edges.
  for (const [index, corners] of parent.triangles.entries()) {
    const fit = {plan: corners.map(([x,,z]) => [x,z])};
    for (const face of rampFaces) {
      const polygon = intersection(face.plan, fit.plan);
      if (area(polygon) <= 1e-10) continue;
      for (const point of polygon) {
        constraints.push([index, barycentric(fit, point), height(face, point)]);
      }
    }
  }
  assert.ok(constraints.length);
  const solver = fileURLToPath(new URL('./i5-sr905-return-elevation-fit.py', import.meta.url));
  return JSON.parse(execFileSync('python3', [solver, '--ramp-tie'], {
    input: JSON.stringify({parent, constraints}),
  }));
}

if (import.meta.main) console.log(JSON.stringify(returnRampTie()));
