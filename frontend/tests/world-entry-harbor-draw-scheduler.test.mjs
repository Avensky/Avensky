import test from 'node:test';
import assert from 'node:assert/strict';
import { retainDrawSchedulerEvent, summarizeDrawScheduler } from '../scripts/harbor-draw-scheduler.mjs';

const pid = 7, tid = 11;
const window = {
  rendererPid: pid, callback: {
    status: 'matched-reply-in-submitted-draw',
    commit: { status: 'matched-commit-activation-draw-chain', activationUs: 150 }, drawStartUs: 240, submitUs: 245,
    firstDrawBeginFrame: { sourceId: 12, sequenceNumber: 44 }, sourceFrameNumber: 29
  }
};
const row = (name, ts, dur, args = {}) => ({ name, pid, tid, ts, dur, args, cat: 'cc', ph: 'X' });
const draw = (ts, seq) => row('MainFrame.Draw', ts, 12, { main_frame_pipeline: { last_begin_frame_id_during_first_draw: { source_id: 12, sequence_number: seq } } });
const prep = (ts, number) => row('LayerTreeHostImpl::PrepareToDraw', ts, 1, { SourceFrameNumber: number });
const step = (ts, type, extra = {}) => ({ ...row('Graphics.Pipeline', ts, 3, { chrome_graphics_pipeline: { step: type } }), ...extra });
const submit = ts => step(ts, 'STEP_SUBMIT_COMPOSITOR_FRAME');
const ack = ts => row('ProxyImpl::DidReceiveCompositorFrameAckOnImplThread', ts, 5);
const activate = row('LayerTreeHostImpl::ActivateSyncTree', 150, 4);
const pending = (phase, ts, id = 'q') => ({ ...row('Scheduler:pending_submit_frames', ts, 0), ph: phase, id2: { local: id } });
const sample = [draw(100, 40), prep(101, 28), submit(105), pending('b', 109), activate,
ack(211), pending('e', 213), draw(240, 44), prep(241, 29), submit(245), pending('b', 249), ack(285), pending('e', 287)];
const analyze = (events, anchor = window) => summarizeDrawScheduler(events.map(retainDrawSchedulerEvent).filter(Boolean), anchor);
const swap = (rows, name, transform) => rows.map(e => e.name === name ? transform(e) : e);

test('anchors queue to the releasing draw and its per-scheduler track', () => {
  const s = analyze([...sample, ...sample.map(e => ({ ...e, tid: 98, ts: e.ts + 200 }))]);
  assert.equal(s.status, 'matched-activation-draw-window');
  assert.equal(s.queue.status, 'bounded-pending-and-clear-intervals');
  assert.equal(s.queue.pendingMs, .063); assert.equal(s.queue.clearMs, .027); assert.equal(s.queue.unknownMs, 0);
  assert.equal(s.queue.previousFrame.sourceFrameNumber, 28); assert.deepEqual(s.queue.previousFrame.beginFrame, { sourceId: 12, sequenceNumber: 40 });
  assert.equal(s.queue.depthAtActivation, 1); assert.equal(s.queue.depthAtDraw, 0);
  assert.equal(s.queue.lastAckToDrawMs, .027); assert.equal(s.queue.previousFrame.ackUs, 211);
  assert.equal(s.evidence, 'outstanding-submission-overlap'); assert.equal(s.explicitThrottledDeadlines, 0);
});

test('returns clear only with the preceding acknowledgment and the next submission', () => {
  const s = analyze(sample.map(e => e === activate ? { ...e, ts: 220 } : e),
    { ...window, callback: { ...window.callback, commit: { ...window.callback.commit, activationUs: 220 } } });
  assert.equal(s.queue.pendingMs, 0); assert.equal(s.queue.clearMs, .020);
  assert.equal(s.evidence, 'no-outstanding-submission-in-window'); assert.equal(s.queue.previousFrame.pendingEndUs, 213);
  const incomplete = analyze(sample.filter(e => e.ts >= 150));
  assert.equal(incomplete.queue.unknownMs, .090); assert.equal(incomplete.queue.previousFrame, null);
});

test('does not attribute a duration to unmatched callbacks, nested submissions or frame sink resets', () => {
  const cases = [
    sample.filter(e => e.name !== 'ProxyImpl::DidReceiveCompositorFrameAckOnImplThread'),
    [...sample, pending('b', 160)],
    [...sample, row('Scheduler::DidLoseLayerTreeFrameSink', 155, 1)],
    [...sample, pending('b', 249, 'other')],
    swap(sample, 'ProxyImpl::DidReceiveCompositorFrameAckOnImplThread', e => ({ ...e, tid: 6 }))
  ];
  for (const events of cases) {
    const s = analyze(events);
    assert.equal(s.queue.pendingMs, 0); assert.ok(s.queue.unknownMs > 0);
    assert.equal(s.queue.depthAtActivation, null);
  }
});

test('requires unique draw, activation and submission on the same renderer', () => {
  assert.equal(analyze([...sample, draw(240, 44)]).status, 'no-unique-renderer-draw');
  assert.equal(analyze(sample.map(e => e === activate ? { ...e, tid: 1 } : e)).status, 'unmatched-renderer-activation-or-submission');
  assert.equal(analyze(sample, { ...window, callback: { ...window.callback, submitUs: 246 } }).status, 'unmatched-renderer-activation-or-submission');
  assert.equal(analyze(sample, { ...window, callback: { ...window.callback, commit: { activationUs: 150 } } }).status, 'no-exact-activated-releasing-frame');
});

test('joins prior submission to exact Viz receipt via direct or two-stage lossless graphics flow', () => {
  const flow = (ts, ph, id, extra = {}) => ({ ...row('Graphics.Pipeline', ts, 0), cat: 'graphics.pipeline', ph, id, ...extra });
  const viz = { pid: 33, tid: 42 }, received = step(130, 'STEP_RECEIVE_COMPOSITOR_FRAME', viz);
  const edges = [flow(105, 's', '63'), flow(130, 'f', '63', viz), received];
  assert.equal(analyze([...sample, ...edges]).queue.previousFrame.submitToVizReceiveMs, .025);
  const nested = [flow(105, 's', '100'), flow(106, 'f', '100'), { ...step(106, 'STEP_SEND_SUBMIT_COMPOSITOR_FRAME_MOJO_MESSAGE'), dur: 1 },
  flow(106, 's', '101'), flow(130, 'f', '101', viz), received];
  assert.equal(analyze([...sample, ...nested]).queue.previousFrame.vizReceiveUs, 130);
  assert.equal(analyze([...sample, ...edges, flow(131, 'f', '63', viz)]).queue.previousFrame.vizReceiveUs, null);
  const rounded = edges.map(e => e.id ? { ...e, id: 2 ** 56 } : e);
  assert.equal(analyze([...sample, ...rounded]).queue.previousFrame.vizReceiveUs, null);
});
