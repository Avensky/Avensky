import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { makeWorld } from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const requireFrontend = createRequire(new URL('../../frontend/package.json', import.meta.url));
const RAPIER = requireFrontend('@dimforge/rapier3d-compat');
const main = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const road = 'd9003cfc659ab5a15d43e076b547c76a5a5e51a6';
const mapPath = 'avenlab-server/src/assets/blocks/binational_practice_colliders.json';
const read = (revision, path) => execFileSync('git', ['show', revision + ':' + path], {maxBuffer: 16 * 1024 * 1024});
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function surfaceHit(world, point) {
  const ray = new RAPIER.Ray({x:point[0], y:point[1]+1, z:point[2]}, {x:0,y:-1,z:0});
  const hit = world.castRay(ray, 2, true);
  return hit && {id:hit.collider.parent().userData.id, y:ray.origin.y-hit.toi};
}

function mix(a,b,t) {
  return a.map((value, i) => value + t*(b[i]-value));
}

test('measure the east and west receiver heights separately at the end of the named ramp', async t => {
  const fixture = JSON.parse(read(road, 'frontend/tests/fixtures/i5-sr905-road-release.json'));
  assert.equal(fixture.releaseId,'south-bay-i5-sr905-control-v1');
  const bytes = read(main, mapPath);
  assert.equal(digest(bytes), fixture.collisionSha256);
  const map = JSON.parse(bytes);
  assert.equal(map.map_id, fixture.mapId);
  const ids = ['bi-i5-905-ramp-0','bi-sr905-west-0','bi-sr905-0'];
  const objects = ids.map(id => {
    assert.ok(fixture.supports.some(record => record.id === id));
    const object = map.authored_layout.objects.find(candidate => candidate.id === id);
    assert.ok(object?.solid && object.terrain?.surface === 'firm');
    return object;
  });
  const ramp = objects[0];
  assert.equal(ramp.yaw, 0);
  assert.equal(ramp.terrain.columns, 2);
  assert.equal(ramp.terrain.points.length, 4);
  const [a,b,c,d] = ramp.terrain.points.map(p => p.map((v,i) => ramp.position[i]+v*ramp.size[i]));
  await RAPIER.init();
  const worlds = [];
  try {
    for (const object of objects) worlds.push(makeWorld({objects:[object]}));
    const counts = {west:0, east:0, both:0, neither:0};
    const peak = {west:null, east:null};
    let maximumSharedDifference = null;
    let samples = 0;
    // Last 0.5% of the authored strip, on 99 interior transverse lines.
    // Avoid the outer edges where a boundary ray is ambiguous at float32 precision.
    for (let across=1; across<100; across++) {
      const start = mix(a,b,across/100), end = mix(c,d,across/100);
      for (let i=1; i<=100; i++) {
        const point = mix(start,end,1-i/20000);
        const [surface, west, east] = worlds.map(world => surfaceHit(world,point));
        assert.equal(surface?.id, ids[0], 'sample outside ramp at ' + point);
        const coverage = west && east ? 'both' : west ? 'west' : east ? 'east' : 'neither';
        if (west && east) {
          const deltaM = east.y-west.y;
          if (!maximumSharedDifference || Math.abs(deltaM)>Math.abs(maximumSharedDifference.deltaM))
            maximumSharedDifference = {x:point[0], z:point[2], eastY:east.y, westY:west.y, deltaM};
        }
        counts[coverage]++;
        samples++;
        for (const [side, hit] of [['west',west],['east',east]]) {
          if (!hit) continue;
          assert.equal(hit.id, side === 'west' ? ids[1] : ids[2]);
          const deltaM = hit.y - surface.y;
          if (!peak[side] || Math.abs(deltaM)>Math.abs(peak[side].deltaM))
            peak[side] = {x:point[0], z:point[2], receiverY:hit.y, rampY:surface.y, deltaM};
        }
      }
    }
    t.diagnostic(JSON.stringify({main,road,release:fixture.releaseId,samples,counts,peak,maximumSharedDifference}));
    assert.equal(samples, 9900);
    assert.equal(counts.neither, 0);
    for (const side of ['west','east','both']) assert.ok(counts[side] > 0, 'missing ' + side + ' coverage');
    assert.ok(peak.west.deltaM > .002 && peak.west.deltaM < .003);
    assert.ok(peak.east.deltaM > .042 && peak.east.deltaM < .043);
    assert.ok(maximumSharedDifference.deltaM > .039 && maximumSharedDifference.deltaM < .041);
  } finally {
    for (const world of worlds) world.free();
  }
});

test('synthetic 40 mm receiver offset and uncovered sample have distinct results', async () => {
  await RAPIER.init();
  const plate = {
    id:'lower', solid:true, position:[0,0,0], size:[2,1,2], yaw:0, parts:[],
    terrain:{columns:2, points:[[-.5,0,-.5],[.5,0,-.5],[-.5,0,.5],[.5,0,.5]]},
  };
  const high = {...plate,id:'upper',position:[0,.04,0]};
  const worlds = [];
  try {
    for (const object of [plate,high]) worlds.push(makeWorld({objects:[object]}));
    const [lower,upper] = worlds.map(world => surfaceHit(world,[.25,0,.1]));
    assert.equal(lower.id,'lower');
    assert.equal(upper.id,'upper');
    assert.ok(Math.abs(upper.y-lower.y-.04) < 1e-6);
    assert.equal(surfaceHit(worlds[0],[2,0,0]), null);
  } finally {
    for (const world of worlds) world.free();
  }
});
