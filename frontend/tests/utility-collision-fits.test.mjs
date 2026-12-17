import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { candidateHulls, inspectUtility, utilityRoster } from '../scripts/utility-collision-fits.mjs';

const ids = ['cx30', 'fortuner', 'landcruiser', 'sierra', 'enforcer', 'interceptor'];
const direct = utilityRoster().filter(e => e.status === 'pending');

test('all six measured models have explicit fits, other ground classes fail closed', () => {
  assert.deepEqual(direct.map(e => e.id).sort(), [...ids].sort());
  const manual = utilityRoster().filter(e => e.status === 'manual');
  for (const name of ['city-bus', 'van', 'garbage-truck', 'heavy-truck-01', 'heavy-truck-02', 'heavy-truck-03',
    'medium-truck', 'semi-truck-white-trailer', 'forklift', 'zbl-excavator', 'tatra-815']) {
    const row = manual.find(e => e.id === 'stage-' + name);
    assert.ok(row?.reason, name);
    assert.equal(candidateHulls(row.id), null);
  }
  const extras = utilityRoster({ bike: { group: 'land', subgroup: 'motorcycles' },
    sea: { group: 'boats', subgroup: 'utility' }, fresh: { group: 'land', subgroup: 'suvs' } },
    [{ id: 'stage-ninja', fleetGroup: 'car' }]);
  assert.deepEqual(extras.map(r => [r.id, r.status]),
    [['bike', 'unsupported'], ['fresh', 'manual'], ['stage-ninja', 'unsupported']]);
  assert.equal(candidateHulls('constructor'), null);
});

test('missing LFS data and changed sources cannot produce sensor fits', async () => {
  for (const [source, status] of [['version https://git-lfs.github.com/spec/v1', 'unavailable'], ['glTF edited', 'manual']]) {
    const result = await inspectUtility(direct[0], Buffer.from(source));
    assert.equal(result.status, status);
    assert.equal(result.hulls, undefined);
    assert.equal(result.mirrors, undefined);
  }
});

await RAPIER.init();

test('two convex shapes per body admit corner clearance, preserve cab and leave the pickup bed open', () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    for (const id of ids) {
      const { lower, upper } = candidateHulls(id);
      assert.equal(lower.length, 16);
      assert.equal(upper.length, 8);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      const add = points => world.createCollider(RAPIER.ColliderDesc.convexHull(Float32Array.from(points.flat())), body);
      const base = add(lower), cab = add(upper);
      assert.equal(body.numColliders(), 2);
      const width = Math.max(...lower.map(([x]) => x));
      const belt = Math.max(...lower.map(([, y]) => y));
      const roof = Math.max(...upper.map(([, y]) => y));
      const zTip = Math.max(...lower.map(([, , z]) => z));
      const contactY = -.25;
      assert.ok(base.containsPoint({ x: 0, y: contactY, z: zTip - .02 }), id);
      assert.ok(!base.containsPoint({ x: width - .02, y: contactY, z: zTip - .02 }), id);
      assert.ok(cab.containsPoint({ x: 0, y: roof - .03, z: 0 }), id);
      assert.ok(!cab.containsPoint({ x: 0, y: belt + .04, z: zTip - .1 }), id);
      if (id === 'sierra') assert.ok(!cab.containsPoint({ x: 0, y: belt + .06, z: -2 }));
      world.removeRigidBody(body);
    }
  } finally { world.free(); }
});

test('materialized models have two small exposed mirror clusters outside both solid hulls', async t => {
  for (const entry of direct) {
    await t.test(entry.id, async t => {
      const bytes = await readFile(new URL('../public' + entry.url, import.meta.url));
      if (bytes.toString('ascii', 0, 42).startsWith('version https://git-lfs.github.com/spec/')) {
        if (process.env.REQUIRE_GARAGE_GLB === '1') assert.fail('Missing LFS model ' + entry.id);
        return t.skip('Git LFS source not materialized');
      }
      const result = await inspectUtility(entry, bytes);
      assert.equal(result.status, 'candidate');
      assert.equal(result.breakaways, 'manual');
      assert.equal(result.errorMm.length, 15);
      const worst = result.review.map(({ deviationMm }) => Math.abs(deviationMm));
      // Guard the current fit quality. Police lamps/wing and Land Cruiser rails need review.
      const [sideLimit, topLimit] = {
        cx30: [15, 50], fortuner: [55, 35], landcruiser: [35, 130],
        sierra: [55, 35], enforcer: [135, 90], interceptor: [45, 250],
      }[entry.id];
      assert.ok(worst[0] <= sideLimit && worst[1] <= sideLimit && worst[2] <= topLimit);
      const width = Math.max(...result.hulls.lower.map(([x]) => x));
      assert.equal(result.mirrors.length, 2);
      for (const [i, { center: [x, , z], size: [w] }] of result.mirrors.entries()) {
        assert.ok(Math.abs((i ? x : -x) - w / 2 - width) <= .0001);
        assert.ok(w > .02 && w < .205 && z > 0);
        assert.ok(result.hulls.upper.every(([vx]) => Math.abs(vx) < width));
      }
    });
  }
});
