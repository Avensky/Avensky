import assert from 'node:assert/strict';
import test from 'node:test';
import { compareDrawScheduler, drawSchedulerTable, joinDrawWindow } from '../scripts/compare-draw-scheduler.mjs';

function fixture() {
  const label = 'touch-first-impact';
  const gesture = { label, inputStatus: 'matched-input-stages', requestStatus: 'matched-renderer-reply-flow',
    callbackStatus: 'matched-reply-in-submitted-draw', presentationStatus: 'unmatched-originating-frame', activationToDrawStartMs: 13 };
  const scheduler = { label, status: 'matched-activation-draw-window', activationUs: 2000, drawUs: 15000, windowMs: 13,
    sourceFrameNumber: 17, beginFrame: { sourceId: 5, sequenceNumber: 33 },
    queue: { status: 'partial', depthAtActivation: null, depthAtDraw: 0, pendingMs: 3, clearMs: 4, unknownMs: 6 } };
  const presentation = { drawScheduler: { cases: [scheduler] }, visualStateAudit: { cases: [{ label, callback: {
    status: gesture.callbackStatus, sourceFrameNumber: 17, firstDrawBeginFrame: { sourceId: 5, sequenceNumber: 33 },
    commit: { activationUs: 2000 }, drawStartUs: 15000 } }] } };
  return { gesture, presentation, scheduler };
}

test('requires exact activation and draw, retaining partial queue evidence independently of changed-camera presentation', () => {
  const { gesture, presentation, scheduler } = fixture();
  assert.deepEqual(joinDrawWindow(gesture, presentation), scheduler);
  scheduler.beginFrame.sequenceNumber -= 1;
  assert.equal(joinDrawWindow(gesture, presentation).status, 'scheduler-frame-does-not-match-release');
  scheduler.beginFrame.sequenceNumber += 1;
  scheduler.drawUs += 1;
  assert.equal(joinDrawWindow(gesture, presentation).status, 'scheduler-window-does-not-match-release');
  scheduler.drawUs -= 1; scheduler.activationUs -= 1;
  assert.equal(joinDrawWindow(gesture, presentation).status, 'scheduler-window-does-not-match-release');
  scheduler.activationUs += 1; scheduler.windowMs += 1;
  assert.equal(joinDrawWindow(gesture, presentation).status, 'scheduler-window-does-not-match-release');
});

test('preserves missing or ambiguous boundaries and rejects a success paired with the wrong native gesture', () => {
  const { gesture, presentation, scheduler } = fixture();
  gesture.inputStatus = 'unmatched-native-move';
  assert.equal(joinDrawWindow(gesture, presentation).status, 'unverified-releasing-frame');
  scheduler.status = 'missing-scheduler';
  assert.deepEqual(joinDrawWindow(gesture, presentation), { status: 'missing-scheduler' });
  presentation.drawScheduler.cases.push(structuredClone(scheduler));
  assert.deepEqual(joinDrawWindow(gesture, presentation), { status: 'missing-or-duplicate-scheduler-case' });
});

test('requires the four-process mode and scheduler, decision and ACK analysis receipts', () => {
  assert.throws(() => compareDrawScheduler([]), /Four fresh/);
  assert.throws(() => compareDrawScheduler(Array(4).fill({ settings: {drawSchedulerAudit: true},
    source: { 'harbor-draw-scheduler': { sha256: 'fixture' }, 'harbor-draw-decisions': { sha256: 'fixture' } } })), /Missing draw scheduler mode or analysis/);
});

test('prints separate cold and settled clocks and preserves measured zero and unknown duration', () => {
  const { gesture, scheduler } = fixture();
  scheduler.decisions = { status: 'matched-releasing-deadline', observedDeadlineCount: 2, matchedDeadlineCount: 1, deadlines: [
    { association: 'matched-frame-deadline', skippedReason: 'kDrawThrottled' },
    { association: 'unverified-frame-deadline', skippedReason: 'unknown' },
  ] };
  scheduler.ackTransport = { status: 'matched-ack-message-flow', method: 'OnBeginFrame', activationToSendMs: -.75,
    previousVizReceiveToSendMs: 5, sendToReceiveMs: 1, receiveToAckMs: .2, sentDuringDisplayDraw: false };
  const c = { ...gesture, scheduler }, settled = { ...gesture, scheduler: { status: 'missing-scheduler' } };
  const s = drawSchedulerTable({ productionBase: 'revision', chromium: 'version', rows: [{ anchor: 'impact', repetition: 1, cold: c, settled }] });
  assert.match(s, /impact 1 \| First swipe/);
  assert.match(s, /impact 1 \| Settled wreck/);
  assert.match(s, /OnBeginFrame \| -0.8 \| 5.0 \| 1.0 \| 0.2 \| No \| —/);
  assert.match(s, /kDrawThrottled × 1/);
  assert.doesNotMatch(s, /unknown ×/);
  assert.match(s, /partial \| — \| 0 \| 3.0 \| 4.0 \| 6.0/);
});
