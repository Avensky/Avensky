import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';

const implementation = 'c82136f48320b50b6294ab7e607b382406ec117b';
const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const names = new Map([[192,'bi-i5-0-1'], [193,'bi-i5-1-0'], [208,'bi-sr905-west-0'],
  [209,'bi-sr905-0'], [214,'bi-i5-905-ramp-0']]);

function readSource(path, sha) {
  const read = ref => execFileSync('git', ['show', ref + ':avenlab-server/src/assets/' + path],
    {maxBuffer:64 * 1024 * 1024});
  const bytes = read(implementation);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), sha);
  assert.ok(bytes.equals(read(world)));
  return JSON.parse(bytes);
}

function triangles(object) {
  assert.equal(object.yaw, 0);
  assert.equal(object.solid, true);
  const {columns, points} = object.terrain;
  const vertices = points.map(point => point.map((v, k) => object.position[k] + v * object.size[k]));
  const result = [];
  for (let i = 0; i + columns < vertices.length; i++) {
    if ((i + 1) % columns === 0) continue;
    const next = i + columns;
    result.push([vertices[i], vertices[next], vertices[i+1]],
      [vertices[i+1], vertices[next], vertices[next+1]]);
  }
  return result;
}

function verticalHit([a,b,c], [x,,z]) {
  const bx = b[0]-a[0], bz = b[2]-a[2], cx = c[0]-a[0], cz = c[2]-a[2];
  const det = bx*cz - bz*cx;
  assert.ok(Math.abs(det) > 1e-10);
  const u = ((x-a[0])*cz - (z-a[2])*cx) / det;
  const v = (bx*(z-a[2]) - bz*(x-a[0])) / det;
  if (Math.min(u,v,1-u-v) < -1e-9) return undefined;
  return a[1] + u*(b[1]-a[1]) + v*(c[1]-a[1]);
}

test('shared ramp retains direct support while the top surface depends on the active road readers', t => {
  const source = readSource('blocks/binational_practice_colliders.json',
    'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  readSource('navigation/binational_practice.json',
    '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  assert.equal(source.map_id, 'binational_practice');
  const meshes = new Map();
  for (const [index, name] of names) {
    const object = source.authored_layout.objects[index];
    assert.equal(object.id, name);
    meshes.set(index, triangles(object));
  }

  let samples = 0, changedWest = 0, changedEast = 0, largestDrop = 0;
  let witness;
  // Strictly interior barycentric samples avoid counting a shared edge twice.
  for (const [a,b,c] of meshes.get(214)) {
    for (let i=1; i<20; i++) for (let j=1; i+j<20; j++) {
      const point = a.map((v,k) => v+(b[k]-v)*i/20+(c[k]-v)*j/20);
      const hits = [];
      for (const [owner, faces] of meshes) {
        for (const face of faces) {
          const y = verticalHit(face, point);
          if (y !== undefined) hits.push({owner,y});
        }
      }
      hits.sort((left,right) => right.y-left.y);
      const joined = hits[0];
      const west = hits.find(hit => [192,193,214].includes(hit.owner));
      const east = hits.find(hit => [208,209,214].includes(hit.owner));
      const ramp = hits.find(hit => hit.owner === 214);
      assert.ok(ramp && Math.abs(ramp.y-point[1]) < 1e-8);
      const drop = joined.y-west.y;
      if (drop > 1e-6) changedWest++;
      if (joined.y-east.y > 1e-6) changedEast++;
      if (drop > largestDrop) {
        largestDrop = drop;
        witness = {point, joined, west};
      }
      samples++;
    }
  }
  t.diagnostic(JSON.stringify({samples,changedWest,changedEast,largestDrop,witness}));
  assert.equal(samples,342);
  assert.equal(changedWest, samples);
  assert.equal(changedEast, 0);
  assert.equal(witness.joined.owner, 208);
  assert.equal(witness.west.owner, 214);
  assert.ok(Math.abs(largestDrop - 0.1191705055) < 1e-8);
});
