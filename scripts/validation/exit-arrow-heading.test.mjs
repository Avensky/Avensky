import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';

const world = 'f786ff72879b2acc134aae3755ae703cfd0e4f34';
const producer = 'c8201c0fee22c0e0124d9836c99c6bb7fc2524ef';

function heading(lane) {
  const x = lane.end.x - lane.start.x;
  const z = lane.end.z - lane.start.z;
  assert.ok(Number.isFinite(x) && Number.isFinite(z) && Math.hypot(x, z) > 0,
    'lane must have a measurable plan heading');
  return { x, z };
}

function movement(feeder, ramp) {
  assert.equal(feeder.to, ramp.from);
  const a = heading(feeder);
  const b = heading(ramp);
  const dot = a.x * b.x + a.z * b.z;
  return {
    angleDegrees: Math.atan2(Math.abs(a.x * b.z - a.z * b.x), dot) * 180 / Math.PI,
    planGapMetres: Math.hypot(feeder.end.x - ramp.start.x, feeder.end.z - ramp.start.z),
  };
}

test('heading uses directed X/Z tangents and measures lane-end offset separately', () => {
  const feeder = { to: 1, start: { x: 0, z: 0 }, end: { x: 1, z: 0 } };
  const ramp = { from: 1, start: { x: 1, z: 3 }, end: { x: 0, z: 3 } };
  assert.deepEqual(movement(feeder, ramp), { angleDegrees: 180, planGapMetres: 3 });
  assert.equal(movement(feeder, { ...ramp, end: { x: 2, z: 3 } }).angleDegrees, 0);
  assert.throws(() => movement(feeder, { ...ramp, end: ramp.start }), /plan heading/);
});

test('pin exit movements that initially point back along the approach', async t => {
  const read = (sha, path) => execFileSync('git', ['show', sha + ':' + path],
    { maxBuffer: 16 * 1024 * 1024 });
  const source = read(producer, 'frontend/scripts/freeway-exit-signage.mjs');
  const { discoverDirectedExits } = await import('data:text/javascript;base64,' + source.toString('base64'));
  const bytes = read(world, 'avenlab-server/src/assets/navigation/binational_practice.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '361d9424ddedd0cefd751174e4da857a7dc44049a6857aa694e585ee6a32c99f');
  const navigation = JSON.parse(bytes);
  assert.equal(navigation.map_id, 'binational_practice');
  const backward = [];
  let movementCount = 0;
  for (const exit of discoverDirectedExits(navigation)) {
    for (const index of exit.feederLaneIndices) {
      const feeder = navigation.lanes[index];
      for (const next of feeder.next.filter(id => exit.rampLaneIndices.includes(id))) {
        const result = movement(feeder, navigation.lanes[next]);
        movementCount++;
        if (result.angleDegrees > 90) {
          backward.push([index, next, +result.angleDegrees.toFixed(2), +result.planGapMetres.toFixed(3)]);
        }
      }
    }
  }
  backward.sort((a, b) => a[0] - b[0]);
  t.diagnostic(JSON.stringify({ world, producer, movementCount, backward }));
  assert.equal(movementCount, 33);
  assert.deepEqual(backward.map(([from, to, angle]) => [from, to, angle]), [
    [3600, 4290, 116.71], [3601, 4290, 116.71], [3602, 4290, 116.71],
    [4154, 4291, 179.22], [4155, 4291, 179.22],
  ]);
});
