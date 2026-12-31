import assert from 'node:assert/strict';
import test from 'node:test';
import { createHubMotionPresentation } from '../src/game/hub/hubMotionPresentation.ts';

test('gait follows the displayed acceleration and stop instead of the next server velocity', () => {
  const sampler = createHubMotionPresentation(), dt = 1 / 60;
  const presentation = { feet: [0, 0, 0], yaw: 0 };
  const actor = { feet: [0, 0, 0], yaw: 0, speed: 0, grounded: true, presentation };
  sampler.sample(dt, actor);
  const alpha = 1 - Math.exp(-dt * 16);
  let previous = 0, covered = 0, first, stopping;
  for (let index = 0; index < 120; ++index) {
    actor.speed = index < 60 ? 2.45 : 0;
    actor.feet[2] += actor.speed * dt;
    presentation.feet[2] += (actor.feet[2] - presentation.feet[2]) * alpha;
    const frame = sampler.sample(dt, actor);
    assert.ok(Math.abs(frame.speed * dt - (presentation.feet[2] - previous)) < 1e-10);
    covered += frame.speed * dt;
    previous = presentation.feet[2];
    if (index === 0) first = frame.speed;
    if (index === 60) stopping = frame.speed;
    assert.equal(frame.grounded, actor.grounded);
  }
  assert.ok(first > .1 && first < 1, 'the first visible step has not reached full walking speed');
  assert.ok(stopping > 1, 'feet keep stepping while the displayed body finishes its stop');
  assert.ok(Math.abs(covered - presentation.feet[2]) < 1e-9, 'animation distance equals displayed travel');
  assert.equal(actor.speed, 0, 'sampling does not mutate authority');
});

test('presentation preserves heading and reverse travel; jumps and handoffs do not synthesize a sprint', () => {
  const sampler = createHubMotionPresentation(), dt = 1 / 60;
  const presentation = { feet: [0, 0, 0], yaw: .4 };
  const actor = { speed: 5.15, grounded: true, presentation };
  assert.equal(sampler.sample(dt, actor).speed, 0);
  presentation.feet = [-.03, 0, -.04];
  let frame = sampler.sample(dt, actor);
  assert.ok(Math.abs(frame.speed - 3) < 1e-9);
  assert.deepEqual(frame.feet, presentation.feet);
  assert.equal(frame.yaw, .4, 'reverse detection consumes the displayed heading');
  presentation.feet[1] = 1.2; actor.grounded = false;
  frame = sampler.sample(dt, actor);
  assert.equal(frame.speed, 0, 'vertical jumping is not horizontal gait travel');
  assert.equal(frame.grounded, false);
  presentation.feet[2] = 90;
  assert.equal(sampler.sample(dt, actor).speed, 0, 'teleports reset the sample origin');
  sampler.reset(); presentation.feet[2] = 92;
  assert.equal(sampler.sample(dt, actor).speed, 0, 'vehicle handoff starts with a fresh origin');
  presentation.feet[2] = 94;
  assert.equal(sampler.sample(0, actor).speed, 0, 'paused evaluation cannot divide by zero');
});

test('scripted entry and offline in-place previews keep their explicit speed without a presentation frame', () => {
  const sampler = createHubMotionPresentation();
  const actor = Object.freeze({ speed: 2.45, grounded: true, feet: [0, 0, 0], yaw: 0 });
  assert.equal(sampler.sample(1 / 60, actor), actor);
  assert.equal(sampler.sample(1 / 60, { ...actor, presentation: { feet: [NaN, 0, 0], yaw: 0 } }).speed, 2.45);
});

test('a slow frame uses its real elapsed time and a long pause establishes a fresh origin', () => {
  const sampler = createHubMotionPresentation();
  const presentation = { feet: [0, 0, 0], yaw: 0 };
  const actor = { speed: 2.5, grounded: true, presentation };
  sampler.sample(1 / 60, actor);
  presentation.feet[2] = .5;
  assert.equal(sampler.sample(.2, actor).speed, 2.5, 'clamping animation delta must not double the measured gait speed');
  presentation.feet[2] = 1;
  assert.equal(sampler.sample(.6, actor).speed, 0, 'resume after a long pause does not replay the gap as running');
  presentation.feet[2] += .05;
  assert.ok(Math.abs(sampler.sample(.02, actor).speed - 2.5) < 1e-9, 'the next normal frame resumes from the new origin');
});

test('fast turns follow signed yaw across the wrap and release on a discontinuity', async () => {
  const { createHubBalance } = await import('../src/game/hub/hubBalance.ts');
  const balance = createHubBalance(), dt = 1 / 60;
  for (const sign of [-1, 1]) {
    balance.reset();
    assert.equal(balance.sample(dt, sign * (Math.PI - .01), 5, 0), undefined);
    assert.ok(sign * balance.sample(dt, sign * (.02 - Math.PI), 5, 0).turn > .1);
    assert.equal(balance.sample(dt, 0, 5, 0), undefined, 'heading correction');
    assert.equal(balance.sample(dt, undefined, 0, 0), undefined, 'handoff');
    for (let i = 0; i < 60; i++) assert.equal(balance.sample(dt, .03 * i, 0, 0), undefined);
  }
});

test('a steady sprint between snapshots does not brake until the displayed stop', async () => {
  const { createHubBalance } = await import('../src/game/hub/hubBalance.ts');
  for (const hz of [30, 60, 120]) {
    const balance = createHubBalance();
    let z = 0, peak = 0;
    for (let i = 0; i < 4 * hz; ++i) {
      const t = i / hz, prior = z;
      const packet = 5.15 * Math.min(2, Math.floor(t * 15) / 15);
      z += (packet - z) * (1 - Math.exp(-16 / hz));
      const pose = balance.sample(1 / hz, 0, (z - prior) * hz, 0);
      if (t < 2 || t > 3.5) assert.equal(pose, undefined);
      peak = Math.max(peak, pose?.brake ?? 0);
    }
    assert.ok(peak > .85 && peak <= 1, 'one bounded stop at ' + hz + ' Hz');
  }
});
