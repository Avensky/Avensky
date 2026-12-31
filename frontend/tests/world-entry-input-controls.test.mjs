import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProcessLayout } from '../scripts/input-latency-controls.mjs';
import { sendOrbitSwipe } from '../scripts/touch-orbit.mjs';

test('uses the native browser and renderer PIDs to validate the actual launch mode', () => {
  const browser = { type: 'browser', id: 42 };
  const shared = [browser, { type: 'renderer', id: 42 }];
  const separate = [browser, { type: 'renderer', id: 49 }, { type: 'GPU', id: 50 }];
  assert.equal(validateProcessLayout(shared, false).separateRenderer, false);
  const info = validateProcessLayout(separate, true);
  assert.equal(info.separateRenderer, true);
  assert.equal(info.separateGpu, true);
  assert.throws(() => validateProcessLayout(shared, true), /must match/);
  assert.throws(() => validateProcessLayout(separate, false), /must match/);
  assert.throws(() => validateProcessLayout([browser], false), /active renderer/);
});

test('world and unloaded control share one ordered stimulus including held frames and host command timings', async () => {
  const steps = [];
  const cdp = { async send(method, params) { assert.equal(method, 'Input.dispatchTouchEvent'); steps.push(params); } };
  const times = await sendOrbitSwipe(cdp, { x: 160, y: 80 }, 96, n => steps.push(n), true);
  assert.deepEqual(steps.map(step => step.type ?? step), ['touchStart', 'touchMove', 5, 'touchEnd', 2]);
  assert.equal(steps[0].touchPoints[0].x, 160);
  assert.equal(steps[1].touchPoints[0].x, 256);
  assert.equal(steps[1].touchPoints[0].y, 80);
  assert.deepEqual(steps[3].touchPoints, []);
  assert.deepEqual(Object.keys(times), ['touchStart', 'touchMove', 'touchEnd']);
  for (const ms of Object.values(times)) assert(ms >= 0);
});

test('releases contact if the move command fails', async () => {
  const steps = [];
  const cdp = { async send(_, { type }) { steps.push(type); if (type === 'touchMove') throw Error('lost move'); } };
  await assert.rejects(sendOrbitSwipe(cdp, { x: 20, y: 10 }, 96, () => {}), /lost move/);
  assert.deepEqual(steps, ['touchStart', 'touchMove', 'touchEnd']);
});
