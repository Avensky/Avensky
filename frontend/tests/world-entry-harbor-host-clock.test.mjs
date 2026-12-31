import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeHarborHostClock } from '../scripts/harbor-host-clock.mjs';

const pre = [{ before: 2, now: 103, after: 5, origin: 1000 }];
const post = [{ before: 300, now: 402, after: 303, origin: 1000 }];
const trial = { label: 'cold', status: 'responded', firstMoveAt: 190, firstMoveMark: 'move', firstChangedFrameMark: 'render' };
const capture = { label: 'cold', impactAt: 116, readyFrame: { at: 129 }, hostSentAtMs: { touchMove: 70, touchStart: 42 } };
const frame = { label: 'cold', status: 'matched-browser-frame', frameId: 'a', firstMoveMark: 'move',
  firstChangedFrameMark: 'render', moveToBrowserPresentationMs: 80 };
const report = (a = pre, b = post, c = capture, f = frame) => summarizeHarborHostClock(a, b, [trial], [c], [f]);

test('bounds host send to browser feedback across asymmetric IPC and retains the in-page impact wait', () => {
  const r = report(), c = r.cases[0];
  assert.equal(r.calibration.status, 'bounded');
  assert.deepEqual(c.hostMoveToPresentation, { minMs: 97, maxMs: 103 });
  assert.deepEqual(c.hostMoveToDom, { minMs: 17, maxMs: 23 });
  assert.deepEqual(c.hostContactToPresentation, { minMs: 125, maxMs: 131 });
  assert.equal(c.impactToPresentationMs, 154);
  assert.equal(c.readyRenderToPresentationMs, 141);
});

test('requires coherent offset, document and measurement brackets', () => {
  assert.equal(report(pre, [{ ...post[0], origin: 1100 }]).calibration.status, 'document-changed');
  assert.equal(report(pre, [{ ...post[0], now: 503 }]).calibration.status, 'inconsistent-clocks');
  assert.equal(report([], post).cases[0].hostMoveToPresentation, null);
  assert.equal(report(pre, post, { ...capture, hostSentAtMs: { touchMove: 1 } }).cases[0].hostMoveToPresentation, null);
  assert.equal(report(pre, post, capture, { ...frame, moveToBrowserPresentationMs: 600 }).cases[0].hostMoveToPresentation, null);
});

test('requires the unique input-linked rendered view and never fills missing measurements from a round trip', () => {
  assert.equal(report(pre, post, capture, { ...frame, firstMoveMark: 'other' }).cases[0].status, 'unmatched-presentation');
  const r = summarizeHarborHostClock(pre, post, [trial], [capture], [frame, frame]);
  assert.equal(r.cases[0].status, 'unmatched-presentation');
  assert.equal(report(pre, post, { ...capture, hostSentAtMs: undefined }).cases[0].hostMoveToPresentation, null);
});
