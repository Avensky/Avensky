import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { laneTurn } from '../../frontend/src/navigation/lanes/drivingLanes.ts';
import { landSurvey } from '../../frontend/src/worldBuilder/generation/landSurvey.ts';

const revision = process.env.BAY_LOOP_TARGET ?? 'd1525b60c48dc22453a3a63f5ecfc501d51445f4';
assert.match(revision, /^[0-9a-f]{40}$/);
function installed(path) {
  return JSON.parse(execFileSync('git', ['show', revision + ':avenlab-server/src/assets/' + path],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
}

const {lanes} = installed('navigation/binational_practice.json');
const {objects} = installed('blocks/binational_practice_colliders.json').authored_layout;
const roads = ['bay-bridge-1', 'bay-village-0', 'bay-park-0'];
const surfaces = roads.map(id => {
  const object = objects.find(item => item.id === id);
  assert.ok(object?.solid && object.terrain?.surface === 'firm', 'missing firm surface ' + id);
  return landSurvey([object]);
});

function sampleTurn(from, to, surveys) {
  const a = lanes[from], b = lanes[to];
  assert.ok(a.next.includes(to) && a.to === b.from, 'missing installed turn ' + from + ' → ' + to);
  const points = [a.end, ...laneTurn(a, b)];
  let samples = 0, outsidePair = 0, uncovered = 0, maxErrorM = 0;
  let firstUncovered = null;
  function sample(point) {
    samples++;
    const heights = surveys.map(at => at(point.x, point.z));
    if (!heights.slice(0, 2).some(Number.isFinite)) outsidePair++;
    const errors = heights.filter(Number.isFinite).map(y => Math.abs(y - point.y));
    if (!errors.length) {
      uncovered++;
      firstUncovered ??= point;
    } else maxErrorM = Math.max(maxErrorM, Math.min(...errors));
  }
  sample(points[0]);
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1], end = points[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.z - start.z) / 0.02));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      sample({ x: start.x + t * (end.x - start.x), y: start.y + t * (end.y - start.y),
        z: start.z + t * (end.z - start.z) });
    }
  }
  return { from, to, samples, outsidePair, uncovered, firstUncovered, maxErrorM };
}

test('Coronado village junction measures coverage on both directed GPS turns', t => {
  assert.deepEqual([4600, 4602, 4603, 4601].map(i => lanes[i].road),
    [roads[0], roads[1], roads[1], roads[0]]);
  const land = objects.find(item => item.id === 'binational-land-12-30');
  const terrainHeight = landSurvey([land]);
  let totalUncovered = 0;
  for (const [from, to] of [[4600, 4602], [4603, 4601]]) {
    const result = sampleTurn(from, to, surfaces);
    totalUncovered += result.uncovered;
    const point = result.firstUncovered;
    const landHeightM = point ? terrainHeight(point.x, point.z) : null;
    t.diagnostic(JSON.stringify({ revision, ...result, landHeightM }));
    assert.ok(result.uncovered <= (from === 4600 ? 22 : 0), "pavement misses exceed the pinned baseline");
    assert.ok(result.maxErrorM <= 0.010, "covered samples exceed 10 mm from GPS height");
  }
  if (process.env.REQUIRE_FULL_PAVEMENT === '1') {
    assert.equal(totalUncovered, 0, 'directed turn has samples outside the three firm ribbons');
  }
});

test('a synthetic surface two metres below the turn provides no on-grade pavement', () => {
  const result = sampleTurn(4600, 4602, [() => 0.95, () => undefined, () => undefined]);
  assert.equal(result.uncovered, 0);
  assert.ok(result.maxErrorM > 2);
});
