import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {edgeSplit} from './i5-sr905-edge-split.mjs';
import {earlyTaper} from './i5-sr905-early-taper.mjs';
import {supportSampler} from './i5-sr905-receiver-fit.mjs';
import {area, intersectionArea, triangles} from './i5-sr905-support-footprint.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';

test('outside widening conserves taper area, excludes freeway faces and meets their edge heights', () => {
  const study = edgeSplit(revision);
  const parent = earlyTaper(revision, {fitSupport:true});
  const world = JSON.parse(execFileSync('git', ['show', revision +
    ':avenlab-server/src/assets/blocks/binational_practice_colliders.json'], {maxBuffer:32*1024*1024}));
  const road = world.authored_layout.objects.find(o => o.id === 'bi-i5-0-1');
  const freeway = triangles(road), strip = triangles(parent.patch), height = supportSampler(road);
  assert.equal(study.retainedRoadId, road.id);
  assert.equal(study.parentPatchSha256, parent.patchSha256);
  assert.deepEqual(study.sourceAdjacency, [3602,4290]);
  const exterior = study.exterior.map(face => face.map(([x,,z]) => [x,z]));
  let seamVertices = 0;
  for (const [index, face] of exterior.entries()) {
    const size = area(face);
    assert.ok(size > 0);
    assert.ok(Math.abs(strip.reduce((sum,t) => sum + intersectionArea(face,t),0) - size) < 1e-7);
    assert.ok(freeway.every(t => intersectionArea(face,t) < 1e-8));
    assert.ok(exterior.slice(index+1).every(t => intersectionArea(face,t) < 1e-8));
    for (const [x,y,z] of study.exterior[index]) {
      const expected = height([x,z]);
      if (expected === undefined) continue;
      assert.ok(Math.abs(expected-y) < 1e-8);
      seamVertices++;
    }
  }
  assert.ok(seamVertices > 0);
  const original = strip.reduce((sum,t) => sum + area(t), 0);
  const retained = strip.reduce((sum,t) =>
    sum + freeway.reduce((n,f) => n + intersectionArea(t,f),0), 0);
  assert.ok(Math.abs(study.installedAreaM2 - retained) < 1e-7);
  assert.ok(Math.abs(exterior.reduce((sum,t) => sum + area(t),0) + retained - original) < 1e-7);
});
