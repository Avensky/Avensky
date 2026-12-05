import test from 'node:test';
import assert from 'node:assert/strict';
import { retainVizDisplayEvent, summarizeSubmittedVizDisplay, summarizeVizDisplay } from '../scripts/harbor-viz-display.mjs';

const renderer = { pid: 1, tid: 10 }, viz = { pid: 2, tid: 20 }, gpu = { pid: 2, tid: 21 };
const shape = (name, ts, dur, thread, args = {}) => ({ name, ts, ph: 'X', dur, ...thread, args });
const pipe = (step, ts, dur, thread) => shape('Graphics.Pipeline', ts, dur, thread, { chrome_graphics_pipeline: { step: 'STEP_' + step } });
const stage = (name, ph, ts, thread, args = {}) => ({ name, ph, ts, ...thread, cat: 'cc,benchmark', id2: { local: '0x17' }, args });
const pending = (ph, ts) => ({ name: 'DisplayScheduler:pending_swaps', ph, ts, ...viz, cat: 'viz', id2: { local: '0x7' } });

function fixture() {
  const events = [];
  let flowId = 0;
  for (const times of [[20, 35, 78, 100, 789, 800], [220, 260, 847, 870, 1120, 1150]]) {
    const [start, received, draw, send, post, ack] = times;
    const stages = [pipe('SUBMIT_COMPOSITOR_FRAME', start, 10, renderer),
      pipe('SEND_SUBMIT_COMPOSITOR_FRAME_MOJO_MESSAGE', start + 2, 3, renderer),
      pipe('RECEIVE_COMPOSITOR_FRAME', received, 5, viz), pipe('SURFACE_AGGREGATION', draw + 2, 4, viz),
      pipe('SEND_BUFFER_SWAP', send, 4, viz), pipe('BUFFER_SWAP_POST_SUBMIT', post, 2, gpu),
      pipe('FINISH_BUFFER_SWAP', post + 1, 1, gpu), pipe('SWAP_BUFFERS_ACK', ack, 5, viz)];
    stages[5].args.current_task = { task_start_time_us: post - 10 };
    events.push(...stages, shape('Display::DrawAndSwap', draw, send + 5 - draw, viz),
      shape('SkiaOutputSurfaceImplOnGpu::SwapBuffers', post - 4, 9, gpu),
      shape('DisplayScheduler::OnBeginFrameDeadline', draw - 1, send + 8 - draw, viz),
      pending('b', send + 1), pending('e', ack + 1));
    for (let i = 1; i < stages.length; ++i) {
      const source = stages[i - 1], target = stages[i], id = String(++flowId);
      const mark = (e, ph) => ({ ...e, args: {}, cat: 'graphics.pipeline', id, ph });
      events.push(mark(source, 's'), mark(target, 'f'));
    }
    const reporterStart = events.length;
    events.push(stage('PipelineReporter', 'b', start - 10, renderer, { frame_reporter: { state: 'STATE_PRESENTED_ALL' } }),
      stage('SubmitCompositorFrameToPresentationCompositorFrame', 'b', start + 1, renderer),
      stage('SubmitToReceiveCompositorFrame', 'b', start + 1, renderer),
      stage('SubmitToReceiveCompositorFrame', 'e', received + 1, renderer),
      stage('ReceiveCompositorFrameToStartDraw', 'b', received + 1, renderer),
      stage('ReceiveCompositorFrameToStartDraw', 'e', draw + 3, renderer),
      stage('SubmitCompositorFrameToPresentationCompositorFrame', 'e', post, renderer),
      stage('PipelineReporter', 'e', post + 1, renderer));
    for (const e of events.slice(reporterStart)) e.id2 = { local: String(start) };
  }
  events.push(shape('DisplayScheduler::OnBeginFrameDeadline', 310, 2, viz),
    shape('DisplayScheduler::BeginFrame', 830, 4, viz, { args: { deadline_us: 854, sequence_number: 99 } }),
    shape('DisplayScheduler::ScheduleBeginFrameDeadline', 831, 1, viz),
    shape('DisplayScheduler::ScheduleBeginFrameDeadline', 294, 4, viz),
    { name: 'Swap throttled', ph: 'I', ts: 295, ...viz, args: { pending_swaps: 1, max_pending_swaps: 1 } });
  return events;
}
const retain = events => events.map(retainVizDisplayEvent).filter(Boolean);
const summarize = events => summarizeSubmittedVizDisplay(retain(events), { ...renderer, submitUs: 220, feedbackUs: 1120 });

test('joins exact renderer frame, preceding swap and native feedback through the releasing display deadline', () => {
  const x = summarize(fixture());
  assert.equal(x.status, 'matched-receipt-to-display-draw');
  assert.equal(x.receiveToDrawMs, .587);
  assert.equal(x.drawUs, 847);
  assert.deepEqual(x.feedback, { status: 'matched-renderer-presentation', feedbackUs: 1120 });
  assert.equal(x.priorSwap.status, 'matched-previous-display-swap');
  assert.equal(x.priorSwap.pendingOverlapMs, .541);
  assert.equal(x.priorSwap.sendToPostSubmitMs, .689);
  assert.equal(x.priorSwap.sendToPostTaskStartMs, .679);
  assert.equal(x.priorSwap.gpuSwapCallToPostMs, .004);
  assert.equal(x.priorSwap.finishToAckMs, .010);
  assert.equal(x.priorSwap.feedback.feedbackUs, 789);
  assert.equal(x.scheduler.deadlineCount, 2);
  assert.equal(x.scheduler.throttledCount, 1);
  assert.equal(x.scheduler.throttledAtScheduleCount, 1);
  assert.equal(x.scheduler.throttledAtDeadlineCount, 0);
  assert.equal(x.scheduler.beginToDrawMs, .017);
  assert.equal(x.scheduler.deadlineOffsetMs, -.008);
});

test('requires direct aggregation flow and the ACK-carrying display to agree', () => {
  const events = fixture();
  const a = { ...viz, receiveUs: 260, drawUs: 847, ackSendUs: 852 };
  assert.equal(summarizeVizDisplay(retain(events), a).status, 'matched-receipt-to-display-draw');
  assert.equal(summarizeVizDisplay(retain(events), { ...a, drawUs: 78 }).status, 'ack-and-aggregation-draw-differ');
  assert.equal(summarizeVizDisplay(retain(events), { ...a, ackSendUs: 877 }).status, 'ack-and-aggregation-draw-differ');
  const node = events.find(e => e.ph === 's' && e.ts === 260);
  assert.equal(summarize([...events, { ...node }]).status, 'no-exact-receipt-to-display-flow');
  assert.equal(summarize(events.filter(e => e !== node)).status, 'no-exact-receipt-to-display-flow');
});

test('ambiguous prior cycles, unrelated threads, and missing process-side finish degrade independently', () => {
  const events = fixture();
  assert.equal(summarize([...events, pending('b', 333)]).priorSwap.status, 'no-unique-previous-display-swap');
  const elsewhere = { ...pending('e', 801), tid: 666 };
  assert.equal(summarize(events.map(e => e.name === 'DisplayScheduler:pending_swaps' && e.ts === 801 ? elsewhere : e)).priorSwap.status,
    'no-unique-previous-display-swap');
  assert.equal(summarize(events.filter(e => !(e.ph === 'f' && e.ts === 790))).priorSwap.status, 'no-unique-previous-display-swap');
  const noFeedback = events.filter(e => !(e.name === 'SubmitCompositorFrameToPresentationCompositorFrame' && e.ts === 789));
  const x = summarize(noFeedback);
  assert.equal(x.priorSwap.status, 'matched-previous-display-swap');
  assert.equal(x.priorSwap.feedback.feedbackUs, null);
  assert.equal(x.swap.status, 'matched-buffer-swap-flow');
});

test('reports mismatched changed feedback and count ambiguity without attributing another display', () => {
  const events = fixture();
  const a = summarizeSubmittedVizDisplay(retain(events), { ...renderer, submitUs: 220, feedbackUs: 1201 });
  assert.equal(a.feedback.status, 'changed-frame-feedback-mismatch');
  assert.equal(a.feedback.feedbackUs, null);
  const other = { ...pending('b', 400), id2: { local: '0x8' } };
  const mixed = summarize([...events, other]).scheduler;
  assert.equal(mixed.throttledCount, null);
  assert.equal(mixed.throttledAtScheduleCount, null);
  assert.equal(mixed.throttledAtDeadlineCount, null);
  assert.equal(mixed.beginToDrawMs, null);
  assert.equal(mixed.deadlineOffsetMs, null);
  assert.ok(mixed.executedDeadlineUs > 0);
  assert.equal(summarize([...events, shape('DisplayScheduler::BeginFrame', 835, 1, viz)]).scheduler.beginToDrawMs, null);
});

test('a throttle inside nested scheduling and execution is counted once in each scope', () => {
  const s = summarize([...fixture(), shape('DisplayScheduler::OnBeginFrameDeadline', 290, 10, viz),
    shape('DisplayScheduler::ScheduleBeginFrameDeadline', 293, 5, viz)]).scheduler;
  assert.equal(s.throttledCount, 1);
  assert.equal(s.throttledAtScheduleCount, 1);
  assert.equal(s.throttledAtDeadlineCount, 1);
});

test('unsafe rounded flow IDs cannot establish cross-process identity', () => {
  const node = { name: 'Graphics.Pipeline', ph: 'f', ts: 150, id: 2 ** 60, ...viz };
  assert.equal(retainVizDisplayEvent(node), null);
});
