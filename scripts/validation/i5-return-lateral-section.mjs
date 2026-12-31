// Independent cross-sections of the disposable 4291 -> 3608 return taper.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { perimeterEdges } from './i5-return-corner-support.mjs';
import { pavementHeight } from './i5-return-axle-heights.mjs';

const cross = (ax, az, bx, bz) => ax * bz - az * bx;

// Start strictly inside the receiver. The first positive intersection with
// its perimeter bounds the contiguous pavement available along this section.
export function lateralSection(inner, outer, perimeter) {
  const dx = outer[0] - inner[0], dz = outer[2] - inner[2];
  const width = Math.hypot(dx, dz);
  assert.ok(width > 0, 'zero-width section');
  const ux = dx / width, uz = dz / width;
  let first;
  for (const [a, b] of perimeter) {
    const ex = b[0] - a[0], ez = b[2] - a[2];
    const det = cross(ux, uz, ex, ez);
    if (Math.abs(det) < 1e-12) continue;
    const ax = a[0] - outer[0], az = a[2] - outer[2];
    const distance = cross(ax, az, ex, ez) / det;
    const t = cross(ax, az, ux, uz) / det;
    if (distance <= 0 || t < 0 || t > 1 || (first && distance >= first.runM)) continue;
    const boundaryY = a[1] + t * (b[1] - a[1]);
    first = {runM: distance, boundaryY, slopePct: 100 * (boundaryY - outer[1]) / distance};
  }
  assert.ok(first, 'missing outward receiver boundary');
  return first;
}

if (import.meta.main) {
  assert.ok(process.argv.length === 3 ||
    (process.argv.length === 4 && process.argv[3] === '--require-3pct'),
    'usage: i5-return-lateral-section.mjs taper.json [--require-3pct]');
  const world = 'e5538aceb9724de52be45b7444d93a65ec425bff';
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const taper = JSON.parse(readFileSync(process.argv[2]));
  assert.equal(taper.worldRevision, world);
  assert.equal(taper.worldId, 'binational_practice');
  assert.deepEqual(taper.sourceAdjacency, [4291, 3608]);
  assert.equal(digest(JSON.stringify(taper.triangles)),
    '0a253bd7abd0edbcaf4975922f34c68d3b107595a639b229a149948613f281e1');
  function asset(path, expected) {
    const bytes = execFileSync('git', ['show', world + ':avenlab-server/src/assets/' + path],
      {maxBuffer: 64 * 1024 * 1024});
    assert.equal(digest(bytes), expected);
    return JSON.parse(bytes);
  }
  const navigation = asset('navigation/binational_practice.json', taper.navigationSha256);
  const receiverId = navigation.lanes[3608].road;
  assert.equal(receiverId, 'bi-i5-1-0');
  const layout = asset('blocks/binational_practice_colliders.json', taper.collisionSha256).authored_layout;
  const receiver = layout.objects.find(object => object.id === receiverId);
  assert.equal(receiver.solid, true);
  assert.equal(receiver.yaw, 0);
  assert.equal(receiver.terrain.columns, 2);
  const points = receiver.terrain.points.map(p => p.map((v,i) => receiver.position[i] + v * receiver.size[i]));
  const indices = [];
  for (let i = 0; i + 3 < points.length; i += 2) indices.push([i,i+2,i+1], [i+1,i+2,i+3]);
  const vertices = face => face.map(i => points[i]);
  const perimeter = perimeterEdges(indices).map(vertices), faces = indices.map(vertices);
  const sections = [];
  // Begin at the first lifted row and include the downstream terminal row.
  for (let row = 33; row <= taper.triangles.length / 2; row++) {
    const [, inner, outer] = taper.triangles[2 * row - 1];
    const y = pavementHeight(faces, outer[0], outer[2]);
    assert.ok(y !== null, 'outside receiver at row ' + row);
    sections.push({row, liftM: outer[1] - y, ...lateralSection(inner, outer, perimeter)});
  }
  const overThreePct = sections.filter(s => Math.abs(s.slopePct) > 3).map(s => s.row);
  const worst = sections.reduce((a,b) => Math.abs(a.slopePct) > Math.abs(b.slopePct) ? a : b);
  console.log(JSON.stringify({world, receiverId, sampledRows: sections.length, overThreePct, worst,
    sections}, null, 2));
  if (process.argv[3] === '--require-3pct' && overThreePct.length) {
    console.error(overThreePct.length + ' sampled sections exceed the 3% comparison grade');
    process.exitCode = 1;
  }
}
