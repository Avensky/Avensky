import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { terrainIndices } from '../src/worldBuilder/document/terrainGrid.ts';

// Clip in plan coordinates. Heights are measured separately by the wheel-ray probe.
const side = ([x,z], [u,v], [p,q]) => (u-x)*(q-z) - (v-z)*(p-x);
export function area(points) {
  let twice = 0;
  for (let i = 1; i + 1 < points.length; i++)
    twice += side(points[0], points[i], points[i+1]);
  return Math.abs(twice) / 2;
}

export function intersection(subject, triangle) {
  const winding = Math.sign(side(...triangle));
  assert.ok(winding, 'degenerate pavement triangle');
  let polygon = subject;
  for (let i = 0; i < 3 && polygon.length; i++) {
    const a = triangle[i], b = triangle[(i+1)%3];
    const clipped = [];
    let prev = polygon.at(-1), before = winding * side(a,b,prev);
    for (const point of polygon) {
      const after = winding * side(a,b,point);
      if ((before < 0) !== (after < 0)) {
        const t = before / (before-after);
        clipped.push(prev.map((v,k) => v + t*(point[k]-v)));
      }
      if (after >= 0) clipped.push(point);
      prev = point;
      before = after;
    }
    polygon = clipped;
  }
  return polygon;
}

export const intersectionArea = (subject, triangle) => area(intersection(subject, triangle));

export function triangles(object) {
  assert.equal(object.yaw, 0, 'review rotated support before applying this control');
  const points = object.terrain.points.map(([x,,z]) =>
    [object.position[0]+x*object.size[0], object.position[2]+z*object.size[2]]);
  const indices = terrainIndices(object.terrain);
  const faces = [];
  for (let i = 0; i < indices.length; i += 3)
    faces.push(indices.slice(i,i+3).map(index => points[index]));
  return faces;
}

export function footprint(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const control = JSON.parse(readFileSync(new URL('../tests/fixtures/i5-sr905-road-release.json', import.meta.url)));
  const bytes = execFileSync('git', ['show', revision + ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer: 32*1024*1024});
  assert.equal(createHash('sha256').update(bytes).digest('hex'), control.collisionSha256);
  const objects = JSON.parse(bytes).authored_layout.objects;
  const support = id => triangles(objects.find(o => o.id === id));
  const ramp = support('bi-i5-905-ramp-0'), west = support('bi-sr905-west-0');
  // Summing intersections is valid only for a non-overlapping mesh in plan.
  for (let i = 0; i < west.length; i++)
    for (const other of west.slice(i+1)) assert.ok(intersectionArea(other, west[i]) < 1e-8);
  const rampAreaM2 = ramp.reduce((sum,t) => sum + area(t), 0);
  const sharedM2 = ramp.reduce((sum,t) =>
    sum + west.reduce((covered,w) => covered + intersectionArea(t,w), 0), 0);
  const east = support('bi-sr905-0');
  let eastOnlyM2 = 0;
  for (const t of ramp) for (const e of east) {
    const onEast = intersection(t, e);
    eastOnlyM2 += area(onEast) - west.reduce((sum,w) => sum + intersectionArea(onEast,w), 0);
  }
  return { revision, releaseId: control.releaseId, rampAreaM2, sharedM2,
    outsideWestM2: rampAreaM2-sharedM2, eastOnlyM2, outsideBothM2: rampAreaM2-sharedM2-eastOnlyM2 };
}

if (import.meta.main) console.log(JSON.stringify(footprint(process.argv[2]), null, 2));
