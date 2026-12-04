import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeOrbitTrial } from '../scripts/touch-orbit.mjs';

const point = { x: 100, y: 75 };
const homeBearing = -Math.PI + .001;
const turned = Math.PI - .05;
const reading = (at, render, angle = homeBearing) => ({
  at, finishedAt: at + 4, render, mark: 'frame-' + render, bearing: angle, scene: 'world', camera: 'cam',
  visible: true, covered: false, loading: false, connected: true, mode: 'DEFAULT', defeated: true,
  body: [12, 0, 10], radius: 8, orbitEnabled: true,
});
const pointer = (type, at, x) => ({ ...reading(at, 15), type, mark: type, pointerId: 2,
  pointerType: 'touch', trusted: true, canvas: true, x, y: point.y, stamp: at - 1 });
function setup() {
  const rest = { frames: [reading(20, 2), reading(30, 3), reading(40, 4)], events: [] };
  const trial = { label: 'cold', impactAt: 138, events: [pointer('pointerdown', 140, point.x),
    pointer('pointermove', 145, point.x + 96), pointer('pointerup', 210, point.x + 96)],
    frames: [
      { ...reading(146, 16, turned), radius: 1.5, orbitEnabled: false },
      reading(147, 17), reading(160, 18, turned), reading(175, 19, turned), reading(200, 20, turned)],
    changes: [{ ...reading(151, 17, turned), source: 'orbit-change' }] };
  return { rest, trial };
}

test('credits the first directional exterior render across wrapped yaw and measures each clock boundary', () => {
  const { rest, trial } = setup();
  const result = summarizeOrbitTrial(trial, rest, point, true);
  assert.equal(result.status, 'responded');
  assert.equal(result.firstMoveToCameraChangeMs, 6);
  assert.equal(result.firstMoveToRenderStartMs, 15);
  assert.equal(result.firstMoveToRenderEndMs, 19);
  assert.equal(result.firstDownToRenderStartMs, 20);
  assert.equal(result.firstChangedFrameMark, 'frame-18');
  assert.equal(result.impactToDownMs, 2);
  assert.equal(result.downBeforeFirstObservedExterior, true);
});

test('automatic cockpit handoff and motion in the other direction do not credit a delivered drag', () => {
  const { rest, trial } = setup();
  for (const frame of trial.frames.slice(1)) frame.bearing = homeBearing + .1;
  const result = summarizeOrbitTrial(trial, rest, point, true);
  assert.equal(result.status, 'no-rendered-response');
  assert.equal(result.firstMoveAt, 145);
  assert.equal(result.firstChangedFrameMark, null);
  assert.equal(result.firstMoveToRenderEndMs, null);
});

test('missing moves and canceled native contacts are recorded independently from a camera response', () => {
  const { rest, trial } = setup();
  trial.events[2].type = 'pointercancel';
  assert.equal(summarizeOrbitTrial(trial, rest, point, true).status, 'incomplete-delivery');
  trial.events.splice(1, 1);
  const result = summarizeOrbitTrial(trial, rest, point, true);
  assert.equal(result.firstMoveMark, null);
  assert.equal(result.firstChangedFrameMark, null);
});

test('requires untouched stationary controls, trusted identical touch, and the original exterior', () => {
  const check = modify => {
    const { rest, trial } = setup();
    modify(trial, rest);
    assert.throws(() => summarizeOrbitTrial(trial, rest, point, true));
  };
  check((trial, rest) => { rest.frames[1].bearing += .06; });
  check(trial => { trial.events[0].trusted = false; });

  check(trial => { trial.frames[3].camera = 'recreated'; });
  check(trial => { trial.dropped = { frames: 1 }; });
});

test('healthy chase uses its own bare-canvas handler and supports local radial easing during a drag', () => {
  const { rest, trial } = setup();
  for (const sample of [...rest.frames, ...trial.frames, ...trial.changes, ...trial.events]) {
    sample.defeated = false;
    sample.orbitEnabled = false;
  }
  trial.frames[2].radius = 6.5;
  assert.equal(summarizeOrbitTrial(trial, rest, point, false).firstChangedFrameMark, 'frame-18');
});

test('a complete native gesture does not get credit for rotation that already appeared before the move', () => {
  const { rest, trial } = setup();
  trial.frames.unshift(reading(143, 15, turned));
  const result = summarizeOrbitTrial(trial, rest, point, true);
  assert.equal(result.status, 'unattributable-pre-move-motion');
  assert.equal(result.firstChangedFrameMark, null);
});

test('records contacts lost before DOM delivery and measures the separate first-ready anchor', () => {
  const { rest, trial } = setup();
  trial.readyFrame = { at: 135, render: 14 };
  assert.equal(summarizeOrbitTrial(trial, rest, point, true).readyFrameToDownMs, 5);
  trial.events = [];
  const lost = summarizeOrbitTrial(trial, rest, point, true);
  assert.equal(lost.status, 'incomplete-delivery');
  assert.equal(lost.delivery, 'missing-down');
  assert.equal(lost.downAt, null);
  assert.equal(lost.readyFrameToDownMs, null);
});

test('retains an off-canvas native contact as a delivery result if targeting changes during handoff', () => {
  const { rest, trial } = setup();
  trial.events[0].canvas = false;
  const result = summarizeOrbitTrial(trial, rest, point, true);
  assert.equal(result.status, 'incomplete-delivery');
  assert.equal(result.delivery, 'down-outside-canvas');
  assert.equal(result.firstChangedFrameMark, null);
});
