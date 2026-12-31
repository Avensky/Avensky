import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import test from 'node:test';
import { makeWorld } from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const requireFrontend = createRequire(new URL('../../frontend/package.json', import.meta.url));
const RAPIER = requireFrontend('@dimforge/rapier3d-compat');
const root = fileURLToPath(new URL('../../', import.meta.url));
const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const road = '9753ebfdd6f88821f88f8941001a13e50097f0e0';
const collisionSha256 = 'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9';
const candidateSha256 = '09c56630774320a0aaeaee809fdc0ecb1e0ecf05619e0a7b4fc32d20e071c7aa';
const mapPath = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const ids = ['bi-i5-905-ramp-0', 'bi-sr905-west-0', 'bi-sr905-0'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {cwd:root, maxBuffer:32*1024*1024});

function materializeCandidate() {
  assert.equal(git('cat-file', '-t', road).toString().trim(), 'commit');
  const scratch = mkdtempSync(join(tmpdir(), 'avensky-i5-sr905-fit-'));
  try {
    const paths = [
      'frontend/scripts/i5-sr905-receiver-fit.mjs',
      'frontend/scripts/i5-sr905-support-footprint.mjs',
      'frontend/src/worldBuilder/document',
      'frontend/tests/fixtures/i5-sr905-road-release.json',
    ];
    const archive = git('archive', road, '--', ...paths);
    execFileSync('tar', ['-xf', '-', '-C', scratch], {input:archive});
    const output = execFileSync(process.execPath,
      [join(scratch, 'frontend/scripts/i5-sr905-receiver-fit.mjs'), main],
      {cwd:root, maxBuffer:32*1024*1024});
    return JSON.parse(output);
  } finally {
    rmSync(scratch, {recursive:true, force:true});
  }
}

function vertices(object) {
  assert.equal(object.yaw, 0);
  assert.equal(object.terrain.columns, 2);
  return object.terrain.points.map(point =>
    point.map((value, axis) => object.position[axis] + value*object.size[axis]));
}

function mix(a, b, t) {
  return a.map((value, axis) => value + t*(b[axis]-value));
}

function surfaceHit(world, point) {
  const ray = new RAPIER.Ray({x:point[0], y:point[1]+1, z:point[2]}, {x:0,y:-1,z:0});
  const hit = world.castRay(ray, 2, true);
  return hit && {id:hit.collider.parent().userData.id, y:ray.origin.y-hit.toi};
}

function measureSeam(objects) {
  const [ramp, west, east] = objects;
  const [a,b,c,d] = vertices(ramp);
  const worlds = objects.map(object => makeWorld({objects:[object]}));
  const counts = {west:0, east:0, both:0, neither:0};
  const peak = {west:null, east:null, selected:null};
  try {
    for (let across=1; across<100; across++) {
      const start = mix(a,b,across/100), end = mix(c,d,across/100);
      for (let i=1; i<=100; i++) {
        const point = mix(start,end,1-i/20000);
        const [surface,westHit,eastHit] = worlds.map(world => surfaceHit(world,point));
        assert.equal(surface?.id, ramp.id, 'sample outside fitted ramp at ' + point);
        const coverage = westHit && eastHit ? 'both' : westHit ? 'west' : eastHit ? 'east' : 'neither';
        counts[coverage]++;
        for (const [side,hit] of [['west',westHit],['east',eastHit]]) {
          if (!hit) continue;
          assert.equal(hit.id, side === 'west' ? west.id : east.id);
          const deltaM = hit.y-surface.y;
          if (!peak[side] || Math.abs(deltaM)>Math.abs(peak[side].deltaM))
            peak[side] = {x:point[0],z:point[2],receiverY:hit.y,rampY:surface.y,deltaM};
        }
        const selected = eastHit ?? westHit;
        if (selected) {
          const deltaM = selected.y-surface.y;
          if (!peak.selected || Math.abs(deltaM)>Math.abs(peak.selected.deltaM))
            peak.selected = {x:point[0],z:point[2],receiverId:selected.id,receiverY:selected.y,
              rampY:surface.y,deltaM};
        }
      }
    }
    return {samples:Object.values(counts).reduce((sum,value)=>sum+value,0),counts,peak};
  } finally {
    for (const world of worlds) world.free();
  }
}

test('independently measure the disposable receiver fit on the original seam stations', async t => {
  const bytes = git('show', main + ':' + mapPath);
  assert.equal(digest(bytes), collisionSha256);
  const map = JSON.parse(bytes);
  const source = ids.map(id => {
    const matches = map.authored_layout.objects.filter(object => object.id === id);
    assert.equal(matches.length, 1);
    return matches[0];
  });
  const candidate = materializeCandidate();
  assert.equal(candidate.candidateId, 'south-bay-i5-sr905-receiver-fit-v1');
  assert.equal(candidate.revision, main);
  assert.equal(candidate.collisionSha256, collisionSha256);
  assert.equal(candidate.candidateSha256, candidateSha256);
  assert.deepEqual(candidate.replacements.map(object => object.id), [ids[0],ids[2]]);
  const replacements = new Map(candidate.replacements.map(object => [object.id,object]));
  const fitted = source.map(object => replacements.get(object.id) ?? object);
  await RAPIER.init();
  const control = measureSeam(source);
  const result = measureSeam(fitted);
  t.diagnostic(JSON.stringify({main,road,candidate:candidate.candidateId,candidateSha256,control,result}));
  assert.equal(control.samples, 9900);
  assert.deepEqual(control.counts, {west:5575,east:600,both:3725,neither:0});
  assert.equal(result.samples, 9900);
  assert.equal(result.counts.neither, 0, 'the fit must not create an unsupported seam station');
  assert.equal(result.counts.both, 0, 'the two receiving ribbons must not overlap after the fit');
  assert.ok(result.counts.west > 0 && result.counts.east > 0,
    'both receiving ribbons must retain part of the ramp handoff');
  assert.ok(Math.abs(result.peak.selected.deltaM) < .016,
    'fitted receiver must remain within the recorded 16 mm source tolerance');
});
