// Reproduce the fitted outlet and directed-lane height on the named colliders.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {makeWorld} from '../../frontend/tests/fixtures/threeCityCollisionWorld.mjs';

const rapier = createRequire(new URL('../../frontend/package.json', import.meta.url))('@dimforge/rapier3d-compat');
const revision = '7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd';
const digest = 'cc2e4b684173c12701fad23b281803aa7796aca657ab8a613f6358cf711aac26';
function documentAt(path, blob) {
  const ref = revision + ':avenlab-server/src/assets/' + path;
  assert.equal(execFileSync('git', ['rev-parse', ref], {encoding:'utf8'}).trim(), blob);
  return JSON.parse(execFileSync('git', ['show', ref], {maxBuffer:32e6}));
}
const fixture = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assert.equal(fixture.fixtureId, 'hillcrest-fitted-outlet-v1');
assert.equal(createHash('sha256').update(JSON.stringify(fixture.patches)).digest('hex'), digest);
const {lanes} = documentAt('navigation/binational_practice.json','60481f2d5d3e3352e373a490b71d61bcf45f4fd7');
const {authored_layout} = documentAt('blocks/binational_practice_colliders.json','003a6a19b591f1a295462153d7d2622f9e6cfb69');
const ids = [4878,4880,4882].map(lane => lanes[lane].road);
assert.deepEqual(ids, [0,1,2].map(n => 'bin-hillcrest-approach-' + n));
assert.deepEqual(fixture.patches.map(p => p.id), ids.slice(0,2));
for (const [from,to] of [[4878,4880],[4880,4882]]) assert.ok(lanes[from].next.includes(to));
const objects = ids.map(id => {
  const matches = authored_layout.objects.filter(object => object.id === id);
  assert.equal(matches.length, 1);
  return matches[0];
});

await rapier.init();
function measure(parts) {
  const world = makeWorld({objects:parts});
  try {
    function top(id,x,z) {
      const ray = new rapier.Ray({x,y:30,z}, {x:0,y:-1,z:0});
      const hit = world.castRay(ray,30,true,undefined,undefined,undefined,undefined,
        collider => collider.parent().userData.id === id);
      if (hit) return 30 - hit.toi;
    }
    // Back off the mesh edge by 1% of the lane to avoid a grazing ray.
    const {start,end} = lanes[4878];
    const at = axis => start[axis] + .99*(end[axis]-start[axis]);
    const ramp = top(ids[0],at('x'),at('z'));
    assert.ok(Number.isFinite(ramp), 'missing ramp below directed lane');
    const exit = top(ids[1],-170.7,-406.8), downstream = top(ids[2],-170.7,-406.8);
    const outletGapM = exit === undefined || downstream === undefined ? null : Math.abs(exit-downstream);
    return {exitY:exit ?? null, downstreamY:downstream ?? null, outletGapM, gpsMinusRampM:at('y')-ramp};
  } finally {
    world.free();
  }
}
const control = measure(objects), fitted = measure([...fixture.patches,objects[2]]);
console.log(JSON.stringify({revision,overlaySha256:digest,control,fitted}, null, 2));
assert.ok(control.outletGapM !== null && control.outletGapM > .02, 'missing historical outlet witness');
assert.ok(fitted.outletGapM !== null && fitted.outletGapM <= .02, 'outlet exceeds the 20 mm fixture tolerance');
assert.ok(Math.abs(control.gpsMinusRampM) < .001, 'authored control is outside 1 mm');
if (process.argv.includes('--require-control-envelope')) {
  assert.ok(Math.abs(fitted.gpsMinusRampM) <= Math.abs(control.gpsMinusRampM) + .001,
    'fitted GPS height departs from the control envelope by more than 1 mm');
}
