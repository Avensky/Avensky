import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { captureMotionContact, scoreMotionCase, summarizeFrameLimitMotion } from '../scripts/frame-limit-motion.mjs';

function example() {
  const label = 'motion-wreck', point = { x: 100, y: 100 };
  const home = { scene: 'scene', camera: 'camera', visible: true, covered: false, loading: false, overlay: null,
    connected: true, mode: 'DEFAULT', defeated: true, orbitEnabled: true, radius: 5, bearing: 3.14, body: [0, 1, 0] };
  const pointer = (type, x, at, tick) => ({ type, pointerType: 'touch', isPrimary: true, trusted: true,
    canvas: true, pointerId: 2, x, y: 100, at, tick, mark: type + '-' + at });
  const commands = Array.from({ length: 12 }, (_, i) => ({
    x: 108 + 8 * i, scheduledMs: i * 250, sentMs: i * 250 + 1, ackMs: i * 250 + 10,
  }));
  const events = [pointer('pointerdown', 100, 0, 7), ...commands.map((m, i) =>
    pointer('pointermove', m.x, 100 + i * 250, 9 + i)), pointer('pointerup', 196, 4500, 40)];
  const frames = [0, .1, .1001, .2].map((motion, i) => ({ ...home, at: 120 + i * 400,
    finishedAt: 130 + i * 400, render: i + 1, mark: label + '-' + i, bearing: 3.14 - motion }));
  const data = { label, point, commands, rest: { frames: [home, home, home], events: [], dropped: {} },
    roads: { map: 'harbor_gate', scene: home.scene, visual: 127, fallback: 0 },
    capture: { label, frames, events, dropped: {} } };
  const feedback = frames.map((f, i) => ({ label: f.mark, firstChangedFrameMark: f.mark, status: 'matched-browser-frame',
    frameId: 'feedback-' + i, moveToBrowserPresentationMs: [210, 510, 1110, 1810][i] }));
  const native = feedback.map(row => ({ label: row.label, frameId: row.frameId,
    originatingMainFrame: { status: 'matched-originating-main-frame' } }));
  return { data, feedback, native };
}

test('measures only distinct camera poses with originating main frame feedback, including fixed window edges', () => {
  const { data, feedback, native } = example();
  const row = scoreMotionCase(data, feedback, native);
  assert.equal(row.status, 'measured');
  assert.equal(row.matchedFrames, 4);
  assert.equal(row.uniquePresentedUpdates, 2);
  assert.deepEqual(row.presentedUpdates.map(x => x.frame), [2, 4]);
  assert.equal(row.firstUpdateMs, 510);
  assert.equal(row.lastUpdateMs, 1810);
  assert.equal(row.longestGapMs, 1300);
  assert.equal(row.tickAdvance, 31);
  assert.equal(row.hostMoveSpanMs, 2750);
  assert.equal(row.domMoveSpanMs, 2750);
  assert.equal(row.maxHostDispatchSlipMs, 1);
  assert(Math.abs(row.finalBearingDeltaRadians + .2) < .00001);
  feedback[3].moveToBrowserPresentationMs = 3010;
  const late = scoreMotionCase(data, feedback, native);
  assert.equal(late.uniquePresentedUpdates, 1);
  assert.equal(late.longestGapMs, 2490);
});

test('omitted, shared or partly presented frames cannot create evidence for a visible camera update', () => {
  const { data, feedback, native } = example();
  feedback[2].moveToBrowserPresentationMs = feedback[1].moveToBrowserPresentationMs;
  native[3].originatingMainFrame.status = 'no-unique-full-reporter-for-same-submission';
  const row = scoreMotionCase(data, feedback, native);
  assert.equal(row.status, 'partial-feedback');
  assert.equal(row.matchedFrames, 1);
  assert.equal(row.ambiguousPresentations, 2);
  assert.equal(row.missingFeedback, 1);
  assert.equal(row.uniquePresentedUpdates, 0);
  assert.equal(row.longestGapMs, 3000);
  const absent = summarizeFrameLimitMotion([data], [], []);
  assert.equal(absent.cases[0].missingFeedback, 4);
});

test('records incomplete touch, short holds and zero submissions while a valid hold still advances the game', () => {
  const { data, feedback, native } = example();
  data.capture.events.at(-1).at = 2500;
  assert.equal(scoreMotionCase(data, feedback, native).status, 'incomplete-input');
  data.capture.events.at(-1).at = 4500;
  data.capture.events[3].trusted = false;
  assert.equal(scoreMotionCase(data, feedback, native).status, 'incomplete-input');
  data.capture.events[3].trusted = true;
  data.capture.frames = [];
  const empty = scoreMotionCase(data, feedback, native);
  assert.equal(empty.status, 'no-submitted-frames');
  assert.equal(empty.tickAdvance, 31);
  assert.equal(empty.longestGapMs, 3000);
});

test('rejects swapped geometry, cameras and preexisting movement as cadence controls', () => {
  const { data, feedback, native } = example();
  data.roads.fallback = 2;
  assert.throws(() => scoreMotionCase(data, feedback, native), /authored Harbor/);
  data.roads.fallback = 0;
  data.capture.frames[0].camera = 'different';
  assert.throws(() => scoreMotionCase(data, feedback, native), /changed camera/);
  data.capture.frames[0].camera = 'camera';
  data.rest.frames[0] = { ...data.rest.frames[0], bearing: 2.1 };
  assert.throws(() => scoreMotionCase(data, feedback, native), /baseline camera moved/);
});


test('a renderer loss or deadline releases a stalled motion session without sending a final touch command', async () => {
  for (const event of ['crash', 'close', 'deadline']) {
    const page = new EventEmitter();
    page.evaluate = async () => {};
    page.isClosed = () => false;
    const commands = [];
    let detachCalls = 0;
    const cdp = {
      async send(method, args) {
        if (!args.type) return;
        commands.push(args.type);
        if (args.type === 'touchMove') {
          if (event !== 'deadline') queueMicrotask(() => page.emit(event));
          return new Promise(() => {});
        }
      },
      detach() { detachCalls++; return new Promise(() => {}); },
    };
    await assert.rejects(captureMotionContact(page, cdp, 'test motion', { x: 1, y: 1 }, event === 'deadline' ? 30 : 500),
      event === 'crash' ? /renderer crashed/ : event === 'close' ? /page closed/ : /motion timeout/);
    assert.deepEqual(commands, ['touchStart', 'touchMove']);
    assert.equal(detachCalls, 1);
    assert.equal(page.listenerCount('crash') + page.listenerCount('close'), 0);
  }
});
