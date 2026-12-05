import test from 'node:test';
import assert from 'node:assert/strict';
import { retainChangedFrameEvent, summarizeChangedFramePipeline } from '../scripts/changed-frame-pipeline.mjs';

const trial = { label: 'wreck', frameId: '4c1a', firstChangedFrameMark: 'orbit:wreck:frame:36', status: 'matched-browser-frame' };
const marker = { name: trial.firstChangedFrameMark, cat: 'blink.user_timing', pid: 1, tid: 2, ts: 1000, ph: 'I' };
const feedback = { name: 'AnimationFrame::Presentation', pid: 1, tid: 2, ts: 10000, ph: 'n',
  args: { id: trial.frameId, begin_frame_id: { source_id: 4294967297, sequence_number: 44 } } };
const submitted = 'SubmitCompositorFrameToPresentationCompositorFrame';
const queued = 'ReceiveCompositorFrameToStartDraw';
const transport = 'SubmitToReceiveCompositorFrame';

function report({ track = '0xa', sequence = 44, source = 4294967297, state = 'STATE_PRESENTED_PARTIAL', type = 'FORKED',
  submit = 3000, receive = 3500, draw = 6000, feedback = 10000, pid = 1 } = {}) {
  const event = (name, ts, ph) => ({ name, ts, ph, cat: 'cc,benchmark,disabled-by-default-devtools.timeline.frame',
    pid, tid: 7, id2: { local: track } });
  const begin = event('PipelineReporter', 800, 'b');
  begin.args = { frame_reporter: { frame_source: source, frame_sequence: sequence, state, frame_type: type,
    surface_frame_trace_id: Number.MAX_SAFE_INTEGER + 10 } };
  return [begin, event(submitted, submit, 'b'), event(transport, submit, 'b'), event(transport, receive, 'e'),
    event(queued, receive, 'b'), event(queued, draw, 'e'), event('StartDrawToSwapStart', draw, 'b'),
    event('StartDrawToSwapStart', feedback, 'e'), event(submitted, feedback, 'e'), event('PipelineReporter', feedback + 2, 'e')];
}

const summarize = (rows, cases = [trial]) => summarizeChangedFramePipeline(rows.map(retainChangedFrameEvent).filter(Boolean), cases);

test('disambiguates forked reporters using the exact submitted-to-presentation endpoint, renderer and source', () => {
  const alternate = report({ track: '0xb', feedback: 10200, state: 'STATE_PRESENTED_ALL', type: null });
  const laterOnReusedTrack = report({ sequence: 45 }).map(e => ({ ...e, ts: e.ts + 11000 }));
  const otherAnimation = { ...feedback, args: { ...feedback.args, id: '4c1b' } };
  const { matchedCases, completeCases, cases: [row] } = summarize([
    marker, otherAnimation, feedback, ...laterOnReusedTrack, ...report({ pid: 8 }), ...alternate, ...report(),
    ...report({ track: '0xc', source: 4294967298 }), ...report({ track: '0xd', state: 'STATE_DROPPED' })]);
  assert.deepEqual([matchedCases, completeCases, row.candidateReports, row.animationFramesSharingFeedback], [1, 1, 3, 2]);
  assert.equal(row.reporterType, 'FORKED');
  assert.equal(row.reporterState, 'STATE_PRESENTED_PARTIAL');
  assert.deepEqual(row.intervalsMs, { renderToSubmit: 2, submitToReceive: .5, receiveToStartDraw: 2.5, startDrawToFeedback: 4 });
  assert.equal(Object.values(row.intervalsMs).reduce((a, b) => a + b), row.renderToFeedbackMs);
  assert.deepEqual(row.nativeStageMs, { startDrawToSwapStart: 4, swapStartToSwapEnd: null, swapEndToFeedback: null });
});

test('ambiguous, missing, cross-thread or truncated evidence never receives the nearest reporter', () => {
  const status = rows => summarize(rows).cases[0].status;
  assert.equal(status([marker, feedback, ...report({ feedback: 10001 })]), 'no-exact-pipeline-reporter');
  assert.equal(status([marker, feedback, ...report({ state: 'STATE_DROPPED' })]), 'no-exact-pipeline-reporter');
  assert.equal(status([marker, feedback, ...report().slice(0, -1)]), 'no-exact-pipeline-reporter');
  assert.equal(status([marker, feedback, ...report(), ...report({ track: '0xf' })]), 'ambiguous-pipeline-reporter');
  assert.equal(status([marker, { ...feedback, tid: 8 }, ...report()]), 'missing-or-ambiguous-feedback');
  assert.equal(status([marker, feedback, feedback, ...report()]), 'missing-or-ambiguous-feedback');
  assert.equal(status([marker, marker, feedback, ...report()]), 'missing-or-ambiguous-render-mark');
  assert.equal(status([marker, feedback, ...report({ submit: 999 })]), 'submission-precedes-render-mark');
  const wrongClock = { ...feedback, args: { ...feedback.args, begin_frame_id: { source_id: 2 ** 55, sequence_number: 44 } } };
  assert.equal(status([marker, wrongClock, ...report()]), 'missing-exact-begin-frame-id');
  assert.equal(summarize([marker, feedback, ...report()], [{ ...trial, status: 'no-input-linked-render' }]).cases[0].status,
    'no-matched-browser-frame');
});

test('overlapping reporters on the same async track are unusable', () => {
  const nested = report().map((row, i) => ({ ...row, ts: i === 0 ? 801 : i === 9 ? 10001 : row.ts }));
  const row = summarize([marker, feedback, ...report(), ...nested]).cases[0];
  assert.equal(row.status, 'no-exact-pipeline-reporter');
});

test('partial or discontinuous timing leaves individual intervals unassigned', () => {
  const noDraw = summarize([marker, feedback, ...report().filter(e => e.name !== queued)]);
  assert.deepEqual([noDraw.matchedCases, noDraw.completeCases], [1, 0]);
  assert.deepEqual(noDraw.cases[0].intervalsMs, { renderToSubmit: 2, submitToReceive: .5, receiveToStartDraw: null, startDrawToFeedback: null });
  const disconnected = report().map(e => e.name === queued && e.ph === 'b' ? { ...e, ts: e.ts + 1 } : e);
  const row = summarize([marker, feedback, ...disconnected]).cases[0];
  assert.equal(row.complete, false);
  assert.equal(row.intervalsMs.receiveToStartDraw, null);
});

test('collector omits event payloads and refuses unsafe track IDs', () => {
  const [begin] = report();
  const row = retainChangedFrameEvent(begin);
  assert(!Object.hasOwn(row, 'args'));
  assert(!JSON.stringify(row).includes('surface_frame_trace_id'));
  assert.equal(retainChangedFrameEvent({ ...begin, id2: { local: 2 ** 54 } }), null);
  assert.equal(retainChangedFrameEvent({ ...begin, name: 'Graphics.Pipeline' }), null);
  assert.equal(retainChangedFrameEvent({ ...marker, cat: 'unrelated' }), null);
});

test('corroborates a forked feedback report with the changed render’s own full main-frame reporter', () => {
  const cat = 'cc,benchmark', seq = 41;
  const originReceipts = [
    { name: 'ProxyMain::BeginMainFrame', cat, ph: 'X', pid: 1, tid: 2, ts: 800, dur: 900, args: { begin_frame_id: seq } },
    { name: 'SendBeginMainFrame', cat, ph: 'f', id: 64, pid: 1, tid: 2, ts: 800 },
    { name: 'SendBeginMainFrame', cat, ph: 's', id: 64, pid: 1, tid: 7, ts: 750 },
    { name: 'SendBeginMainFrame', cat, ph: 'I', pid: 1, tid: 7, ts: 750,
      args: { main_frame_pipeline: { begin_frame_id: { source_id: 4294967297, sequence_number: seq } } } },
    { name: 'LayerTreeHost::DoUpdateLayers', cat, ph: 'X', pid: 1, tid: 2, ts: 1300, args: { source_frame_number: 57 } },
  ];
  const full = report({ sequence: seq, track: '0xc', state: 'STATE_PRESENTED_ALL', type: null });
  const stage = (name, ts, ph) => ({ ...full[1], name, ts, ph });
  const activation = [stage('Commit', 1400, 'b'), stage('Commit', 1600, 'e'),
    stage('Activation', 1700, 'b'), stage('Activation', 1900, 'e')];
  const origin = (receipts, mainReport, phases = activation) =>
    summarize([marker, feedback, ...report(), ...receipts, ...mainReport, ...phases]).cases[0].originatingMainFrame;
  const expected = { sourceId: 4294967297, sequenceNumber: seq, sourceFrameNumber: 57, status: 'matched-originating-main-frame',
    reporterState: 'STATE_PRESENTED_ALL', sharesReporterWithFeedback: false,
    intervalsMs: { renderToCommitEnd: .6, commitEndToActivationEnd: .3, activationEndToSubmit: 1.1 } };
  assert.deepEqual(origin(originReceipts, full), expected);
  assert.equal(origin(originReceipts.concat(originReceipts[2]), full).status, 'missing-or-ambiguous-send-flow');
  assert.equal(origin(originReceipts.filter(e => e.ph !== 's'), full).status, 'missing-or-ambiguous-send-flow');
  assert.equal(origin(originReceipts, full.map(e => e.name === submitted && e.ph === 'b' ? { ...e, ts: e.ts + 1 } : e)).status,
    'no-unique-full-reporter-for-same-submission');
  assert.equal(origin(originReceipts, full, []).intervalsMs.activationEndToSubmit, null);
  assert.equal(origin(originReceipts.concat(originReceipts[0]), full).status, 'no-unique-originating-main-frame');
});
