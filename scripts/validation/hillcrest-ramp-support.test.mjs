import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { makeWorld } from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const revision = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const rapier = createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');
function load(path, digest) {
  const bytes = execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path],
    { maxBuffer: 32 * 1024 * 1024 });
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest);
  return JSON.parse(bytes);
}

test('sample the directed I-5 to Hillcrest pavement join at 101 stations', async t => {
  const {lanes} = load('navigation/binational_practice.json',
    '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const {authored_layout} = load('blocks/binational_practice_colliders.json',
    'afc3e18097244f75dbf90321e779c2a8224b108245af4cbc4e6aa9a1af5bf8a9');
  const feeder = lanes[3716], ramp = lanes[4878];
  assert.ok(feeder.next.includes(4878));
  assert.equal(feeder.to, ramp.from);
  assert.deepEqual([feeder.road, ramp.road], ['bi-i5-3-1', 'bin-hillcrest-approach-0']);
  await rapier.init();
  // The helper's model catalogs omit some installed buildings. Scope this
  // survey to authored boxes and terrain, including nearby roads and ground.
  const world = makeWorld({objects:authored_layout.objects.filter(object => !object.model)});
  try {
    const samples = Array.from({length:101}, (_, i) => {
      const at = key => feeder.end[key] + i / 100 * (ramp.start[key] - feeder.end[key]);
      const ray = new rapier.Ray({x:at('x'), y:at('y') + 2, z:at('z')}, {x:0,y:-1,z:0});
      const hit = world.castRay(ray, 25, true);
      assert.ok(hit, 'no solid under station ' + i);
      const feederHit = world.castRay(ray, 25, true, undefined, undefined, undefined, undefined,
        collider => collider.parent().userData.id === feeder.road);
      return {i, id:hit.collider.parent().userData.id, offset:2 - hit.toi,
        aboveFeeder:feederHit ? feederHit.toi - hit.toi : null};
    });
    const transitions = samples.filter((s, i) => !i || s.id !== samples[i-1].id);
    const worst = samples.reduce((a,b) => Math.abs(a.offset) >= Math.abs(b.offset) ? a : b);
    t.diagnostic(JSON.stringify({revision, transitions, worst, end:samples.at(-1)}));
    assert.deepEqual(transitions.map(({i,id}) => [i,id]), [[0,feeder.road],[65,ramp.road]]);
    assert.ok(Math.abs(samples[0].offset) < .001 && Math.abs(samples[100].offset) < .001);
    assert.ok(Math.abs(samples[64].offset + .67692) < .001);
    assert.ok(Math.abs(samples[65].offset - .30023) < .001);
    assert.ok(Math.abs(samples[65].aboveFeeder - .98773) < .001);
    if (process.env.REQUIRE_HILLCREST_FLUSH_JOIN === '1') {
      assert.ok(samples[65].aboveFeeder <= .02,
        'Hillcrest entry exceeds the 20 mm flush-join screen at station 65: ' + samples[65].aboveFeeder + ' m');
    }
  } finally { world.free(); }
});
