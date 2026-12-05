import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceDriverSteering, driverPalmGrip, sampleDriverSteering, releaseDriverSteering, driverSteeringAngle } from '../src/vehicles/drivers/driverSteering.ts';

test('one-handed steering follows the wheel then rolls the palm continuously through either lock', () => {
  for (const sign of [-1, 1]) {
    let previous = driverPalmGrip(0);
    for (let i = 1; i <= 360; i++) {
      const steer = sign * i / 360, pose = driverPalmGrip(steer);
      assert.equal(pose.release, 0);
      assert.ok(Math.abs(pose.angle) > Math.abs(previous.angle));
      assert.ok(Math.abs(previous.angle - pose.angle) < .007 && pose.roll - previous.roll < .006);
      if (i <= 60) {
        assert.equal(pose.angle, driverSteeringAngle(steer));
        assert.equal(pose.roll, 0);
      } else assert.ok(pose.roll > previous.roll && Math.abs(pose.angle) < Math.abs(driverSteeringAngle(steer)));
      previous = pose;
    }
    assert.ok(Math.abs(previous.angle) < Math.PI / 3);
    assert.equal(previous.roll, Math.PI / 3);
    assert.deepEqual(driverPalmGrip(sign * 10), previous);
  }
  assert.deepEqual(driverPalmGrip(NaN), driverPalmGrip(0));
});

test('visual steering eases both directions without changing authoritative input or depending on frame rate', () => {
  const values = [30, 60, 120].map(hz => {
    const state = { value: 0, velocity: 0 };
    const input = { steer: 1 };
    for (let i = 0; i < hz / 2; i++) advanceDriverSteering(state, input.steer, 1 / hz);
    assert(state.value > .99 && state.value < 1);
    assert.equal(input.steer, 1);
    const before = state.value;
    advanceDriverSteering(state, -1, 1 / hz);
    assert(state.value > .8 && state.value <= before, 'a reversal does not teleport the wheel across center');
    for (let i = 1; i < hz / 2; i++) advanceDriverSteering(state, -1, 1 / hz);
    assert(state.value < -.98 && state.value > -1);
    return state.value;
  });
  values.forEach(value => assert(Math.abs(value - values[0]) < 1e-10));
  assert.equal(driverSteeringAngle(1), -3 * Math.PI / 4);
  assert.equal(driverSteeringAngle(-1), 3 * Math.PI / 4);
});

test('hands and wheel share a single frame sample and vehicle/session changes discard the old turn', () => {
  const actor = 'steering-frame-test';
  try {
    assert.equal(sampleDriverSteering(actor, 'brz', 1, 4), 0);
    const wheel = sampleDriverSteering(actor, 'brz', 1, 4 + 1 / 60);
    assert(wheel > 0 && wheel < .1);
    assert.equal(sampleDriverSteering(actor, 'SCION_FR-S', -1, 4 + 1 / 60), wheel, 'same visual frame has exactly one angle');
    assert.equal(sampleDriverSteering(actor, 'ae86', 1, 5), 0);
    assert.equal(sampleDriverSteering(actor, 'brz', 1, 6), 0);
    assert(sampleDriverSteering(actor, 'brz', 1, 6.1) > 0);
    releaseDriverSteering(actor, 'brz');
    assert.equal(sampleDriverSteering(actor, 'brz', -1, 7), 0);
    assert.equal(sampleDriverSteering(actor, 'brz', -1, 1), 0, 'a replacement render clock begins neutral');
  } finally { releaseDriverSteering(actor, 'brz'); }
});
