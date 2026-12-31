import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const original = '049693aadd0088fc8f367fa82ab0d535b3114602';
const repaired = 'e6d1551542d539bbd05ad2a8afd8a86578916ca0';
const apron = 'coronado-village-apron';
const target = resolve(process.env.BAY_LOOP_CHECKOUT ?? '.');
function installed(revision, path) {
  return JSON.parse(execFileSync('git', ['-C', target, 'show', revision + ':avenlab-server/src/assets/' + path],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
}

// First uncovered centerline station from the 20 mm village-turn sweep.
const station = { x: -129.53775, y: 2.95356, z: 353.23859 };
test('trace installed solids below the Coronado village turn and its adjacent lane ends', async t => {
  const git = (...args) => execFileSync('git', ['-C', target, ...args], { encoding: 'utf8' }).trim();
  const revision = git('rev-parse', 'HEAD');
  assert.ok([original, repaired].includes(revision), 'use a pinned Coronado target checkout');
  git('diff', '--quiet', 'HEAD', '--', 'frontend/src', 'frontend/tests/fixtures', 'avenlab-server/src/assets/models');
  const { makeWorld } = await import(pathToFileURL(resolve(target, 'frontend/tests/fixtures/threeCityCollisionWorld.mjs')));
  const require = createRequire(resolve(target, 'frontend/package.json'));
  const RAPIER = require('@dimforge/rapier3d-compat');
  await RAPIER.init();
  const { lanes } = installed(revision, 'navigation/binational_practice.json');
  const bridge = lanes[4600], village = lanes[4602];
  assert.equal(bridge.road, 'bay-bridge-1');
  assert.equal(village.road, 'bay-village-0');
  assert.ok(bridge.next.includes(4602) && bridge.to === village.from);
  const world = makeWorld(installed(revision, 'blocks/binational_practice_colliders.json').authored_layout);
  try {
    function below(point, filter) {
      const ray = new RAPIER.Ray({ ...point, y: point.y + 0.05 }, { x: 0, y: -1, z: 0 });
      const hit = world.castRay(ray, 10, true, undefined, undefined, undefined, undefined, filter);
      assert.ok(hit, 'no solid within ten metres of ray origin');
      return { id: hit.collider.parent().userData.id, dropM: hit.toi - 0.05 };
    }
    const before = below(bridge.end), gap = below(station), after = below(village.start);
    t.diagnostic(JSON.stringify({ revision, station, before, gap, after }));
    assert.ok(Math.abs(before.dropM) <= 0.03 && Math.abs(after.dropM) <= 0.03, 'adjacent lane lost support');
    assert.ok(gap.dropM <= 2.46, 'drop exceeds recorded ground baseline');
    if (revision === repaired) {
      assert.equal(before.id, 'bay-bridge-1');
      assert.equal(after.id, 'bay-park-0');
      assert.equal(gap.id, apron);
      assert.ok(Math.abs(gap.dropM) <= 0.02, 'apron exceeds 20 mm GPS height tolerance');
      const withoutApron = below(station, collider => collider.parent().userData.id !== apron);
      t.diagnostic(JSON.stringify({ withoutApron }));
      assert.equal(withoutApron.id, 'binational-land-12-30');
      assert.ok(Math.abs(withoutApron.dropM - 2.45021) <= 0.001, 'underlying terrain baseline changed');
    }
    if (process.env.REQUIRE_FULL_PAVEMENT === '1') {
      assert.ok(Math.abs(gap.dropM) <= 0.02, 'no solid within 20 mm of GPS height at the gap');
    }
  } finally {
    world.free();
  }
});
