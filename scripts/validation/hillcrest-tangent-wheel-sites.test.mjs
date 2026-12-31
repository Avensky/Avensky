import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import test from 'node:test';
import { makeWorld } from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const worldRevision = '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd';
const rapier = createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');

// Road Integration's first overlap samples on its 18.68 m tangent, emitted
// by hillcrest-ramp-tangent.mjs at 3f0e27f36ccc1774d18dfc7790d8d38624ffba90.
const sites = [
  ['front -0.84', -190.21575195303768, -354.92850920780745, 1.427411],
  ['front +0.84', -189.07010849345247, -357.6331008531326, 1.865993],
  ['rear -0.89', -190.14094821712584, -355.0991043837558, 1.455241],
  ['rear +0.89', -188.88602016339442, -358.0860323454605, 1.938933],
];

function pinnedAsset(path, blob) {
  const ref = worldRevision + ':avenlab-server/src/assets/' + path;
  assert.equal(execFileSync('git', ['rev-parse', ref], {encoding:'utf8'}).trim(), blob);
  return JSON.parse(execFileSync('git', ['show', ref], {maxBuffer:32 * 1024 * 1024}));
}

test('identify both Hillcrest collision surfaces at the four proposed BRZ wheel sites', async t => {
  const {lanes} = pinnedAsset('navigation/binational_practice.json', '60481f2d5d3e3352e373a490b71d61bcf45f4fd7');
  const {authored_layout} = pinnedAsset('blocks/binational_practice_colliders.json', '003a6a19b591f1a295462153d7d2622f9e6cfb69');
  for (const [from,to] of [[3716,4878],[4878,4880]]) {
    assert.ok(lanes[from].next.includes(to));
    assert.equal(lanes[from].to, lanes[to].from);
  }
  const feeder = lanes[3716].road, ramp = lanes[4878].road;
  await rapier.init();
  const world = makeWorld({objects:authored_layout.objects.filter(object => !object.model)});
  try {
    let maxDifferenceM = 0;
    for (const [wheel,x,z,expected] of sites) {
      const ray = new rapier.Ray({x,y:15,z}, {x:0,y:-1,z:0});
      const first = world.castRay(ray, 15, true);
      assert.equal(first?.collider.parent().userData.id, ramp, wheel);
      const lower = world.castRay(ray, 15, true, undefined, undefined, undefined, undefined,
        collider => collider.parent().userData.id === feeder);
      assert.ok(lower, wheel + ' missing feeder');
      const differenceM = lower.toi - first.toi;
      maxDifferenceM = Math.max(maxDifferenceM, Math.abs(differenceM));
      t.diagnostic(JSON.stringify({wheel,x,z,feeder,ramp,differenceM}));
      assert.ok(Math.abs(differenceM - expected) < .001, wheel + ' differs from the road fixture by over 1 mm');
    }
    if (process.env.REQUIRE_HILLCREST_FLUSH_JOIN === '1') {
      assert.ok(maxDifferenceM <= .02, `Hillcrest tangent exceeds the 20 mm flush-join screen: ${maxDifferenceM} m`);
    }
  } finally { world.free(); }
});
