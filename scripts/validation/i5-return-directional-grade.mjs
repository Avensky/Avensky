// Measure slopes along each row edge and perpendicular to it in travel direction.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const fixtures = [
  ['8936913b77ce71f693213561c2d261402719a2d1', '8a56bd242a752c4e47b23edeba8fa4028e5e348f7a463d9081d1d6f75a8a0556'],
  ['e5538aceb9724de52be45b7444d93a65ec425bff', '890081039bcb6ce0c56379962871c0aafcf9740b68713e357a770c48b6a22f86'],
];

export function faceSlope(left, right, other, direction) {
  const width = Math.hypot(right[0]-left[0], right[2]-left[2]);
  assert.ok(width > 0, 'collapsed row edge');
  const ux = (right[0]-left[0])/width, uz = (right[2]-left[2])/width;
  const dx = other[0]-left[0], dz = other[2]-left[2];
  const run = Math.abs(dx*uz-dz*ux);
  assert.ok(run > 0, 'zero face area');
  const cross = (right[1]-left[1])/width;
  const along = direction * (other[1]-left[1]-cross*(dx*ux+dz*uz))/run;
  return {crossPct: 100*cross, alongPct: 100*along, gradePct: 100*Math.hypot(cross,along)};
}

function inspect(path, [revision, digest]) {
  const receipt = JSON.parse(readFileSync(path));
  assert.equal(receipt.revision, revision);
  assert.equal(receipt.worldId, 'binational_practice');
  assert.deepEqual(receipt.sourceAdjacency, [4291,3608]);
  assert.equal(createHash('sha256').update(JSON.stringify(receipt.triangles)).digest('hex'), digest);
  // Each pair is [previousLeft, nextLeft, previousRight] followed by
  // [previousRight, nextLeft, nextRight]. The third point lies upstream
  // when measuring from the second triangle's cross-row edge.
  const faces = receipt.triangles.map(([a,b,c], face) => {
    const slope = face % 2 === 0 ? faceSlope(a,c,b,1) : faceSlope(b,c,a,-1);
    return {face, ...slope};
  });
  const worst = faces.reduce((a,b) => a.gradePct > b.gradePct ? a : b);
  return {revision, worst, atOrAboveThreePercent: faces.filter(f => f.gradePct >= 3).map(f => f.face)};
}

if (import.meta.main) {
  const files = process.argv.slice(2);
  assert.equal(files.length, 2, 'supply the pinned control and main surface JSON files');
  console.log(JSON.stringify(fixtures.map((fixture,i) => inspect(files[i],fixture)), null, 2));
}
