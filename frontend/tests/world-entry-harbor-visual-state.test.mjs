import test from 'node:test';
import assert from 'node:assert/strict';
import { retainVisualStateEvent, summarizeVisualState } from '../scripts/harbor-visual-state.mjs';

const main = [2, 12], comp = [2, 13], browser = [1, 11];
const boundaries = { rendererPid: 2, browserPid: 1, nativeStartUs: 100, browserMainUs: 255, domUs: 300 };
const forward = 'RenderWidgetHostInputEventRouter::ForwardEmulatedTouchEvent';
const send = 'Send mojo message', post = 'SequenceManager PostTask';
const method = { chrome_mojo_event_info: { mojo_interface_tag: 'blink.mojom.WidgetCompositor', ipc_hash: 0x6c46dbc2 } };
const x = (name, [pid, tid], ts, dur, args = {}) => ({ name, ph: 'X', pid, tid, ts, dur, args });
const flow = (name, ph, id, [pid, tid], ts, cat = 'toplevel.flow,mojom.flow') => ({ name, ph, id, pid, tid, ts, cat });
const stage = (name, ts, ph, args = {}) => ({ name, ts, ph, args, pid: 2, tid: 13, id2: { local: '0x3' }, cat: 'cc,benchmark' });
const step = ['SendBeginMainFrame', 'ProxyMain::BeginMainFrame', 'ProxyMain::BeginMainFrame::commit', 'ProxyImpl::ReadyToCommit',
  'ProxyImpl::Commit', 'LayerTreeHostImpl::CommitComplete', 'ProxyImpl::ReadyToActivate', 'LayerTreeHostImpl::ActivateSyncTree'];
const generate = (ts, dur) => x('Graphics.Pipeline', comp, ts, dur, { chrome_graphics_pipeline: { step: 'STEP_SUBMIT_COMPOSITOR_FRAME' } });
const id = { source_id: 8, sequence_number: 7 };
const report = 'PipelineReporter', presentation = 'SubmitCompositorFrameToPresentationCompositorFrame';
function fixture() {
  const times = [170, 180, 185, 190, 192, 194, 196, 198, 201];
  const threads = [comp, main, main, comp, comp, comp, comp, comp, comp];
  const chain = step.flatMap((name, i) => [
    x(name, threads[i], times[i], name === 'ProxyMain::BeginMainFrame' ? 10 : 1, { main_frame_pipeline: { begin_frame_id: id } }),
    flow(name, 's', i, threads[i], times[i], 'cc'), flow(name, 'f', i, threads[i + 1], times[i + 1], 'cc'),
  ]);
  return [x('Receive mojo message', comp, 110, 10, method), x('Receive mojo reply', browser, 250, 10, method),
    x(forward, browser, 253, 5), flow(send, 's', 41, browser, 103), flow(send, 'f', 41, comp, 110), flow(send, 's', 42, comp, 222), flow(send, 'f', 42, browser, 250),
    flow(post, 's', 51, comp, 113, 'toplevel.flow'), flow(post, 'f', 51, main, 126, 'toplevel.flow'),
    x('ThreadControllerImpl::RunTask', main, 126, 5, { src_func: 'VisualStateRequest',
      src_file: 'third_party/blink/renderer/platform/widget/compositing/widget_compositor.cc' }),
    x('LayerTreeHost::DoUpdateLayers', main, 182, 2, { source_frame_number: 10 }),
    x('ProxyImpl::ScheduledActionDraw', comp, 200, 40), x('MainFrame.Draw', comp, 201, 38,
      { main_frame_pipeline: { last_begin_frame_id_during_first_draw: id } }),
    x('LayerTreeHostImpl::PrepareToDraw', comp, 204, 4, { SourceFrameNumber: 10 }), generate(216, 4),
    stage(report, 170, 'b', { frame_reporter: { frame_source: 8, frame_sequence: 7, state: 'STATE_PRESENTED_ALL' } }),
    stage(presentation, 216, 'b'), stage(presentation, 289, 'e'), stage(report, 290, 'e'), ...chain];
}
const summarize = events => summarizeVisualState(events.map(retainVisualStateEvent).filter(Boolean), boundaries);

test('joins browser forwarding to the renderer reply inside an identified commit, draw and submission', () => {
  const result = summarize(fixture());
  assert.equal(result.status, 'matched-renderer-reply-flow');
  assert.equal(result.namedTaskUs, 126);
  assert.equal(result.browserRequestSendUs, 103);
  assert.equal(result.nativeToRequestSendMs, 0.003);
  assert.equal(result.callback.sourceUpdateUs, 182);
  assert.equal(result.replySendUs, 222);
  assert.equal(result.callback.status, 'matched-reply-in-submitted-draw');
  assert.equal(result.callback.sourceFrameNumber, 10);
  assert.equal(result.callback.submitUs, 216);
  assert.equal(result.callback.feedbackUs, 289);
  assert.deepEqual(result.callback.commit, { status: 'matched-commit-activation-draw-chain', activationUs: 198,
    compositorCommitUs: 192, mainCommitUs: 185, beginMainUs: 180, beginMainSentUs: 170,
    beginFrame: { sourceId: 8, sequenceNumber: 7 } });
});

test('rejects competing requests, duplicate reply senders and wrong process or thread', () => {
  assert.equal(summarize([...fixture(), x('Receive mojo message', comp, 143, 2, method)]).status, 'no-unique-visual-state-request');
  for (const alternative of [
    [...fixture(), flow(send, 's', 42, comp, 224)],
    fixture().map(e => e.name === send && e.ph === 's' ? { ...e, tid: 44 } : e),
    fixture().map(e => e.name === send && e.ph === 'f' ? { ...e, ts: e.ts + 1 } : e),
    fixture().map(e => e.name === send ? { ...e, id: Number.MAX_SAFE_INTEGER + 1 } : e),
  ]) assert.equal(summarize(alternative).status, 'no-unique-renderer-reply-flow');
});

test('a named task inside the interval needs its queue-to-run identity and containment in the request', () => {
  const missing = summarize(fixture().filter(e => e.name !== post));
  assert.equal(missing.namedTaskUs, null);
  assert.equal(missing.callback.status, 'matched-reply-in-submitted-draw');
  const neighboringPost = summarize(fixture().map(e => e.name === post && e.ph === 's' ? { ...e, ts: 120 } : e));
  assert.equal(neighboringPost.taskStatus, 'no-unique-request-post-to-task');
});

test('isolates incomplete or duplicated compositor flows without guessing any previous commit', () => {
  const raw = fixture().filter(e => !(e.name === 'ProxyImpl::Commit' && e.ph === 's'));
  const cb = summarize(raw).callback;
  assert.equal(cb.commit.status, 'partial-draw-to-commit-chain');
  assert.equal(cb.commit.missingStage, 'ProxyImpl::Commit');
  assert.equal(cb.commit.activationUs, 198);
  assert.equal(cb.commit.mainCommitUs, undefined);
  assert.equal(cb.sourceUpdateUs, null);
  assert.equal(cb.submitUs, 216);
});

test('a reply in draw with no identifiable submitted frame stays unverified', () => {
  assert.equal(summarize([...fixture(), generate(219, 1)]).callback.status, 'reply-in-draw');
  const after = fixture().map(e => e.name === 'Graphics.Pipeline' ? { ...e, ts: 224 } : e);
  assert.equal(summarize(after).callback.status, 'reply-in-draw');
  const moveSender = fixture().map(e => e.name === send && e.ph === 's' ? { ...e, ts: 242 } : e);
  assert.equal(summarize(moveSender).callback.status, 'reply-sender-unclassified');
  assert.equal(summarize([...moveSender, x('ProxyImpl::BeginMainFrameAbortedOnImplThread', comp, 241, 3)]).callback.status, 'reply-in-aborted-main-frame');
});

test('withholds full feedback on partial, forked or reused presentation tracks', () => {
  for (const state of ['STATE_PRESENTED_PARTIAL', 'STATE_DROPPED']) {
    const raw = fixture().map(e => e.name === report && e.ph === 'b'
      ? { ...e, args: { frame_reporter: { ...e.args.frame_reporter, state } } } : e);
    assert.equal(summarize(raw).callback.feedbackUs, null);
  }
  const rows = fixture();
  const fork = rows.filter(e => e.name === report || e.name === presentation).map(e => ({...e, id2: { local: '0x5' }}));
  assert.equal(summarize([...rows, ...fork]).callback.feedbackUs, null);
  const overlap = [...rows, stage(report, 217, 'b', { frame_reporter: { frame_source: 8, frame_sequence: 7, state: 'STATE_PRESENTED_ALL' } })];
  assert.equal(summarize(overlap).callback.feedbackUs, null);
});

test('reports the outbound request only with a unique send on the forwarding thread inside the native window', () => {
  for (const patch of [{ ts: 99 }, { tid: 70 }, { pid: 3 }, { id: 67 }]) {
    const rows = fixture().map(e => e.name === send && e.ph === 's' && e.id === 41 ? { ...e, ...patch } : e);
    const result = summarize(rows);
    assert.equal(result.browserRequestSendUs, null);
    assert.equal(result.nativeToRequestSendMs, null);
    assert.equal(result.callback.status, 'matched-reply-in-submitted-draw');
  }
});
