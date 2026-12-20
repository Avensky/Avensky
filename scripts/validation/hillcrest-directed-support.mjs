// Run from the validation checkout with the two generated, pinned overlays.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {makeWorld} from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const revision = '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd';
const geometryHash = 'cc2e4b684173c12701fad23b281803aa7796aca657ab8a613f6358cf711aac26';
const navigationHash = '03b44d8d24976044ff96e58e6e9194a84c599e79c68f8d9dedc1417c64bfab4c';
const navRef = revision + ':avenlab-server/src/assets/navigation/binational_practice.json';
const geometryRef = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
function blob(ref) {
  return execFileSync('git', ['rev-parse', ref], {encoding:'utf8'}).trim();
}
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const {patches, revision: geometryRevision} = read(process.argv[2]);
const {overlay, revision: navRevision, collisionOverlaySha256} = read(process.argv[3]);
assert.equal(navRevision, revision);
assert.equal(blob(navRef), '60481f2d5d3e3352e373a490b71d61bcf45f4fd7');
assert.equal(blob(revision + ':' + geometryRef), '003a6a19b591f1a295462153d7d2622f9e6cfb69');
assert.equal(blob(geometryRevision + ':' + geometryRef), blob(revision + ':' + geometryRef));
assert.equal(digest(patches), geometryHash);
assert.equal(collisionOverlaySha256, geometryHash);
assert.equal(digest(overlay), navigationHash);

const {lanes: original} = JSON.parse(execFileSync('git', ['show', navRef], {maxBuffer:32e6}));
const lanes = original.concat(overlay.appendLanes);
const roots = [4878,4879,4880,4881];
assert.deepEqual(overlay.replaceLanes.map(row => row.laneIndex), roots);
for (const {laneIndex,lane} of overlay.replaceLanes) lanes[laneIndex] = lane;

const rapier = createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');
await rapier.init();
const world = makeWorld({objects:patches});
const visited = new Set();

function interpolate(a,b,t) {
  return {x:a.x+t*(b.x-a.x), y:a.y+t*(b.y-a.y), z:a.z+t*(b.z-a.z)};
}

function sample(point, road) {
  const ray = new rapier.Ray({x:point.x,y:30,z:point.z},{x:0,y:-1,z:0});
  const hit = world.castRay(ray,30,true,undefined,undefined,undefined,undefined,
    collider => collider.parent().userData.id === road);
  assert.ok(hit, 'Missing named support ' + road + ' below ' + JSON.stringify(point));
  return point.y - (30-hit.toi);
}

function measure(root) {
  const lane = original[root];
  const dx = lane.end.x-lane.start.x, dz = lane.end.z-lane.start.z;
  const station = p => ((p.x-lane.start.x)*dx+(p.z-lane.start.z)*dz)/(dx*dx+dz*dz);
  let index = root, samples = 0, maxAbsM = 0, fittedAt99M;
  for (;;) {
    assert.ok(!visited.has(index), 'Cycle or shared segment at ' + index);
    visited.add(index);
    const segment = lanes[index];
    assert.equal(segment.road,lane.road);
    const begin = station(segment.start), end = station(segment.end);
    assert.ok(end > begin);
    for (const t of [.1,.5,.9]) {
      const residual = sample(interpolate(segment.start,segment.end,t),lane.road);
      maxAbsM = Math.max(maxAbsM, Math.abs(residual));
      samples++;
    }
    if (begin <= .99 && .99 < end) {
      const point = interpolate(segment.start,segment.end,(.99-begin)/(end-begin));
      const controlPoint = interpolate(lane.start,lane.end,.99);
      assert.ok(Math.hypot(point.x-controlPoint.x,point.z-controlPoint.z) < 1e-8);
      fittedAt99M = sample(point,lane.road);
    }
    if (segment.to === lane.to) {
      assert.deepEqual(segment.next,lane.next);
      break;
    }
    assert.equal(segment.next.length,1);
    index = segment.next[0];
    assert.ok(index >= original.length && index < lanes.length);
    assert.deepEqual(segment.end,lanes[index].start);
    assert.equal(segment.to,lanes[index].from);
  }
  assert.ok(Number.isFinite(fittedAt99M));
  const oldAt99M = sample(interpolate(lane.start,lane.end,.99),lane.road);
  return {root,road:lane.road,samples,maxAbsM,oldAt99M,fittedAt99M};
}

try {
  const results = roots.map(measure);
  assert.equal(visited.size, roots.length + overlay.appendLanes.length);
  console.log(JSON.stringify({worldId:'binational_practice',revision,geometryHash,navigationHash,results},null,2));
  for (const row of results) {
    assert.ok(Math.max(row.maxAbsM,Math.abs(row.fittedAt99M)) <= .001, 'GPS exceeds 1 mm on lane ' + row.root);
  }
} finally {
  world.free();
}
