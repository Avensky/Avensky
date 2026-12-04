import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../previews/world-entry-touch-probe.js', import.meta.url), 'utf8');
function fixture() {
  const listeners = new Map(), marks = [], calls = [], clock = { at: 1 };
  const window = {
    setTimeout, clearTimeout,
    addEventListener(type, fn, options) { assert(options.capture && options.passive); listeners.set(type, fn); },
    removeEventListener(type, fn, capture) { assert(capture); assert.equal(listeners.get(type), fn); listeners.delete(type); },
  };
  const performance = { now: () => ++clock.at,
    mark(name) { const entry = { name, startTime: ++clock.at }; marks.push(entry); return entry; } };
  runInNewContext(script, { window, performance });
  const prototype = { updateMatrixWorld(force) { calls.push([this, force]); return 'native'; } };
  const camera = Object.assign(Object.create(prototype), { uuid: 'camera', position: {x: 0, y: 2, z: -5},
    quaternion: { x: 0, y: 1, z: 0, w: 0 } });
  const canvas = {}, controls = Object.assign(new EventTarget(), { object: camera, enabled: true });
  const state = { camera, controls, canvas, body: [0, 0, 0], scene: 'scene', defeated: true,
    mode: 'DEFAULT', render: 5, connected: true, tick: 23, visible: true };
  window.auditTouch.bind(submittedCamera => submittedCamera ? { ...state, camera: submittedCamera } : state);
  const pointer = (type, data = {}, duringDispatch) => {
    const event = { type, eventPhase: 1, timeStamp: clock.at - 1, composedPath: () => [canvas],
      isTrusted: true, pointerType: 'touch', pointerId: 3, isPrimary: true, clientX: 12, clientY: 15, ...data };
    listeners.get(type)?.(event);
    event.eventPhase = 2;
    duringDispatch?.();
    event.eventPhase = 0;
  };
  const frame = () => { state.render++; window.auditTouch.frame(false); window.auditTouch.finish(state.render); };
  return { probe: window.auditTouch, clock, window, marks, calls, state, camera, controls, pointer, frame, listeners };
}

test('links trusted delivery, control change and completed main render to a common clock and unique marks', () => {
  const { probe, marks, calls, state, camera, controls, pointer, frame, listeners } = fixture();
  assert.equal(probe.begin('settled-1').bearing, Math.PI);
  pointer('pointerdown');
  pointer('pointermove', { clientX: 64 }, () => {
    camera.position.x = 1;
    controls.dispatchEvent(new Event('change'));
  });
  assert.equal(camera.updateMatrixWorld(true), 'native');
  frame(); pointer('pointerup');
  assert.equal(calls.length, 1); assert.equal(calls[0][0], camera); assert.equal(calls[0][1], true);
  const trial = probe.end();
  assert.equal(listeners.size, 0); assert.equal(Object.hasOwn(camera, 'updateMatrixWorld'), false);
  assert.equal(trial.events.length, 3); assert.equal(trial.events[1].trusted, true);
  assert.equal(trial.events[1].x, 64); assert.equal(trial.events[1].canvas, true);
  assert.equal(trial.events[1].mark, 'orbit:settled-1:pointermove:1');
  assert.equal(trial.changes[0].source, 'orbit-change'); assert.equal(trial.changes[1].source, 'camera-matrix');
  assert.equal(trial.changes[0].dispatchMark, trial.events[1].mark); assert.equal(trial.changes[1].dispatchMark, null);
  assert(trial.events[1].at < trial.changes[0].at && trial.changes[0].at < trial.frames[0].at);
  assert(trial.changes[0].bearing < trial.before.bearing);
  assert.equal(trial.frames[0].bearing, Math.atan2(1, -5)); assert.equal(trial.frames[0].render, state.render);
  assert.equal(trial.frames[0].mark, 'orbit:settled-1:frame:6');
  assert(trial.frames[0].finishedAt > trial.frames[0].at);
  assert(marks.some(m => m.name === trial.frames[0].mark && m.startTime === trial.frames[0].at));
  assert.throws(() => probe.begin('settled-1'), /unique/);
});

test('represents handoff and withheld input without synthesizing movement or touch readiness', () => {
  const { probe, state, camera, pointer, frame, listeners } = fixture();
  const original = camera.updateMatrixWorld;
  state.defeated = false; state.mode = 'FIRST_PERSON'; state.controls.enabled = false;
  probe.begin('cold');
  pointer('pointerdown', { isTrusted: false, composedPath: () => [{}] });
  pointer('pointermove', { pointerType: 'mouse' });
  frame();
  state.defeated = true; state.mode = 'DEFAULT'; state.controls.enabled = true;
  frame();
  const result = probe.end();
  assert.equal(result.events.length, 1); assert.equal(result.events[0].trusted, false); assert.equal(result.events[0].canvas, false);
  assert.equal(result.before.orbitEnabled, false); assert.equal(result.frames[0].mode, 'FIRST_PERSON');
  assert.equal(result.frames[1].orbitEnabled, true); assert.equal(result.frames[1].bearing, result.before.bearing);
  assert.equal(result.changes.length, 0); assert.equal(camera.updateMatrixWorld, original);
  probe.begin('quiet'); const newer = () => 'rebound'; camera.updateMatrixWorld = newer; probe.dispose();
  assert.equal(camera.updateMatrixWorld, newer); assert.equal(listeners.size, 0);
});

test('records overflow counts while preserving unique event and frame identifiers', () => {
  const { probe, marks, pointer, frame } = fixture();
  probe.begin('bounded');
  for (let i = 0; i < 300; i++) { pointer('pointermove'); frame(); }
  const result = probe.end();
  assert.equal(result.frames.length, 256); assert.equal(result.events.length, 256);
  assert.equal(result.dropped.frames, 44); assert.equal(result.dropped.events, 44);
  assert.equal(marks.length, new Set(marks.map(m => m.name)).size);
});

test('samples the camera passed to the main renderer during a camera handoff', () => {
  const { probe, state, camera } = fixture();
  const submitted = Object.create(camera);
  submitted.uuid = 'submitted-camera';
  submitted.position = { x: 2, y: 3, z: 2 };
  probe.begin('camera-handoff');
  probe.frame(false, submitted);
  probe.finish(state.render);
  const result = probe.end();
  assert.equal(result.before.camera, 'camera');
  assert.equal(result.frames[0].camera, 'submitted-camera');
  assert.equal(result.frames[0].bearing, Math.PI / 4);
  assert.equal(result.frames[0].orbitEnabled, false);
});

test('anchors the first uncovered interactive exterior frame and clears pending waits on disposal', async () => {
  const { probe, state, camera } = fixture();
  probe.begin('await-exterior');
  const anchor = probe.waitForFirstExterior();
  assert.throws(() => probe.waitForFirstExterior(), /pending exterior wait/);
  const nextFrame = covered => { state.render++; probe.frame(covered); probe.finish(state.render); };
  state.mode = 'FIRST_PERSON'; nextFrame(false);
  state.mode = 'DEFAULT'; state.controls.enabled = false; nextFrame(false);
  state.controls.enabled = true; nextFrame(true);
  camera.position.z = -2; nextFrame(false);
  camera.position.z = -5; nextFrame(false);
  nextFrame(false);
  const expected = (await anchor).render;
  assert.equal(expected, 10);
  assert.equal((await probe.waitForFirstExterior()).render, expected);
  const trial = probe.end();
  assert.equal((await anchor).mark, trial.frames[4].mark);
  probe.begin('dispose-before-exterior');
  const pending = assert.rejects(probe.waitForFirstExterior(), /No interactive recovery exterior/);
  probe.dispose();
  await pending;
});
