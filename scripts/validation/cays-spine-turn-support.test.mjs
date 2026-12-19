import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

const revision = '8936913b77ce71f693213561c2d261402719a2d1';
const target = process.env.CAYS_ROAD_CHECKOUT;
assert.ok(target, 'Set CAYS_ROAD_CHECKOUT to the clean #638 checkout documented in docs/validation/cays-spine-turn-support.md');
const git = (...args) => execFileSync('git', ['-C', target, ...args], {encoding: 'utf8'}).trim();
assert.equal(git('rev-parse', 'HEAD'), revision);
git('diff', '--exit-code', '--quiet', 'HEAD', '--', 'frontend', 'avenlab-server/src');

const read = path => readFileSync(resolve(target, path), 'utf8');
const load = path => import(pathToFileURL(resolve(target, path)));
const {routePoints} = await load('frontend/src/navigation/lanes/laneRoute.ts');
const {landSurvey} = await load('frontend/src/worldBuilder/generation/landSurvey.ts');
const assets = 'avenlab-server/src/assets';
const map = JSON.parse(read(assets + '/navigation/binational_practice.json'));
const world = JSON.parse(read(assets + '/blocks/binational_practice_colliders.json'));
assert.equal(map.map_id, 'binational_practice');
assert.equal(world.map_id, map.map_id);

const causeway = 'south-bay-coast-cays-causeway';
const spine = 'south-bay-coast-cays-spine';
const surfaces = [causeway, spine].map(id => {
  const matches = world.authored_layout.objects.filter(object => object.id === id);
  assert.equal(matches.length, 1, id);
  const [object] = matches;
  assert.ok(object.solid && object.terrain?.surface === 'firm', id);
  return object;
});

const config = read('avenlab-server/src/vehicle_setup.rs').match(/pub const BRZ: VehicleConfig = VehicleConfig \{([\s\S]+?)\n\};/)[1];
function dimension(field) {
  const match = config.match(new RegExp('^\\s*' + field + ': (-?[\\d.]+),', 'm'));
  assert.ok(match && Number.isFinite(Number(match[1])), field);
  return Number(match[1]);
}
const axles = ['front', 'rear'].map(name => ({
  name, forward: dimension(name + '_axle_z'), halfTrack: dimension(name + '_track_width') / 2,
}));

function measure(path, survey, sandHeight) {
  const [entry, exit] = path.map(index => map.lanes[index]);
  assert.ok(entry.next.includes(path[1]));
  assert.equal(entry.to, 4351);
  assert.equal(exit.from, entry.to);
  const points = routePoints(map, path, entry.start, exit.end);
  assert.ok(points.length > 4, 'expected intermediate turn geometry');
  let poses = 0, lengthM = 0, maxHeightErrorM = 0;
  let missing = 0, onSand = 0, firstMissing;
  const missingByWheel = {};
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    assert.ok(length > 0);
    lengthM += length;
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const steps = Math.ceil(length / 0.10);
    // Probe both headings at a polyline corner, including the end of each span.
    for (let step = 0; step <= steps; step++) {
      poses++;
      const t = step / steps, y = a.y + (b.y - a.y) * t;
      for (const axle of axles) for (const side of [-1, 1]) {
        const offset = side * axle.halfTrack;
        const x = a.x + t * (b.x - a.x) + dx * axle.forward - dz * offset;
        const z = a.z + t * (b.z - a.z) + dz * axle.forward + dx * offset;
        const support = survey(x, z);
        if (support === undefined) {
          missing++;
          const wheel = axle.name + ':' + side;
          missingByWheel[wheel] = (missingByWheel[wheel] ?? 0) + 1;
          const sandY = sandHeight?.(x, z);
          if (sandY !== undefined) onSand++;
          firstMissing ??= {wheel, x, z, gpsY: y, sandY};
        } else {
          maxHeightErrorM = Math.max(maxHeightErrorM, Math.abs(y - support));
        }
      }
    }
  }
  return {poses, lengthM, missing, missingByWheel, onSand, firstMissing, maxHeightErrorM};
}

for (const [path, owners] of [
  [[11646, 11648], [causeway, spine]],
  [[11649, 11647], [spine, causeway]],
]) {
  test('stock BRZ pavement samples through Cays GPS turn ' + path.join(' -> '), t => {
    assert.deepEqual(path.map(i => map.lanes[i].road), owners);
    const sand = world.authored_layout.objects.find(object => object.id === 'south-bay-coast-strand-17');
    assert.ok(sand?.solid && sand.terrain?.surface === 'sand');
    const result = measure(path, landSurvey(surfaces), landSurvey([sand]));
    t.diagnostic(JSON.stringify({revision, path, ...result}));
    assert.equal(result.missing, 0, JSON.stringify(result.firstMissing));
    assert.ok(result.maxHeightErrorM < 0.03, 'wheel-center height relative to GPS');
  });
}

test('omitting the spine breaks pavement support on the otherwise covered inbound turn', () => {
  const path = [11646, 11648];
  const intact = measure(path, landSurvey(surfaces));
  const omitted = measure(path, landSurvey([surfaces[0]]));
  assert.equal(intact.missing, 0);
  assert.equal(omitted.poses, intact.poses);
  assert.ok(omitted.missing > 0);
  assert.equal(Object.keys(omitted.missingByWheel).length, 4);
});
