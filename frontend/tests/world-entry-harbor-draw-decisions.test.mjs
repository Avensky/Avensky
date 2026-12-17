import test from 'node:test';
import assert from 'node:assert/strict';
import { retainHarborDrawDecision, summarizeHarborDrawDecisions } from '../scripts/harbor-draw-decisions.mjs';

const pid = 8, tid = 9, sourceId = 4294967296;
const q = (name, ts, args = {}, dur = 1) => ({ pid, tid, cat: 'cc', ph: 'X', name, ts, dur, args });
const begin = (ts, sequence_number, name = 'Scheduler::BeginImplFrame') => q(name, ts, { args: { sequence_number, source_id: 0, frame_time_us: ts - 50, deadline_us: ts + 150 } });
const schedule = ts => q('Scheduler::ScheduleBeginImplFrameDeadline', ts, { 'deadline mode': 'BeginImplFrameDeadlineMode::IMMEDIATE', 'new deadline': 0 });
const deadline = ts => q('Scheduler::OnBeginImplFrameDeadline', ts);
const finish = ts => q('auto cc::Scheduler::FinishImplFrame()::(lambda)::operator()', ts, {}, 6);
const skipped = (ts, seq, reason) => q('LayerTreeHostImpl::DidNotProduceFrame', ts, { 'Frame Sequence Number': seq, FrameSkippedReason: reason });
function snapshot(ts, b, action, depth) {
  const id = { source_id: sourceId, sequence_number: b.args.args.sequence_number, frame_time_us: b.args.args.frame_time_us };
  return q('SchedulerStateMachine', ts, {
    cc_scheduler_state: {
      begin_impl_frame_args: { state: 'BEGIN_FRAME_USING', last_args: id },
      state_machine: {
        major_state: { next_action: 'CC_SCHEDULER_ACTION_V2_' + action, begin_impl_frame_state: 'BEGIN_IMPL_FRAME_INSIDE_DEADLINE', layer_tree_frame_sink_state: 'LAYER_TREE_FRAME_ACTIVE' },
        minor_state: { active_tree_needs_first_draw: true, can_draw: true, visible: true, needs_redraw: true, did_draw: false, pending_submit_frames: depth }
      }
    }
  });
}
const early = begin(100, 113), late = begin(500, 139);
const skipState = snapshot(151, early, 'NONE', 1), release = snapshot(521, late, 'DRAW_IF_POSSIBLE', 0);
const events = [early, schedule(140), deadline(150), skipState, finish(155), skipped(157, 113, 'kDrawThrottled'),
  begin(500, 139, 'Scheduler::BeginFrame'), late, schedule(519), deadline(520), release, finish(539)];
const target = { pid, tid, activationUs: 130, drawUs: 525, sourceId, sequenceNumber: 139 };
function run(raw = events, spec = target) { return summarizeHarborDrawDecisions(raw.map(retainHarborDrawDecision).filter(Boolean), spec); }

test('reports actual draw decisions, skipped reason, incoming ticks, schedules and the releasing deadline', () => {
  const d = run(); assert.equal(d.status, 'matched-releasing-deadline');
  assert.equal(d.beginsAfterActivation, 1); assert.equal(d.receivedBeginFramesAfterActivation, 1); assert.equal(d.schedules.length, 2);
  assert.equal(d.observedDeadlineCount, 2); assert.equal(d.matchedDeadlineCount, 2); assert.equal(d.releaseDeadlineUs, 520);
  assert.equal(d.firstBeginAfterActivationMs, .37); assert.equal(d.firstBeginNominalToHandlingMs, .05);
  assert.equal(d.deadlines[0].sequenceNumber, 113); assert.equal(d.deadlines[0].skippedAtUs, 157);
  assert.equal(d.deadlines[0].skippedReason, 'kDrawThrottled'); assert.equal(d.deadlines[0].states[0].pendingSubmitFrames, 1);
  assert.equal(d.deadlines[0].deadlineLatenessMs, null); assert.equal(d.deadlines[1].skippedReason, null);
  assert.equal(d.deadlines[1].states[0].action, 'DRAW_IF_POSSIBLE');
});

test('lossy legacy source id alone cannot assign a reason or establish the draw decision', () => {
  const d = run(events.filter(e => e.name !== 'SchedulerStateMachine')); assert.equal(d.observedDeadlineCount, 2); assert.equal(d.matchedDeadlineCount, 0);
  assert.equal(d.status, 'unverified-releasing-deadline'); assert.equal(d.deadlines[0].skippedReason, null);
  const other = structuredClone(skipState); other.args.cc_scheduler_state.begin_impl_frame_args.last_args.source_id++;
  const mixed = run([...events, other]); assert.equal(mixed.deadlines[0].association, 'unverified-frame-deadline');
});

test('requires a unique matching in-finish skip and a single actual deadline per ownership interval', () => {
  assert.equal(run([...events, skipped(158, 113, 'kWaitingOnMain')]).deadlines[0].skippedReason, null);
  const missing = events.filter(e => e.name !== 'LayerTreeHostImpl::DidNotProduceFrame');
  assert.equal(run([...missing, skipped(165, 113, 'kWaitingOnMain')]).deadlines[0].skippedReason, null);
  assert.equal(run([...missing, skipped(157, 114, 'kWaitingOnMain')]).deadlines[0].skippedReason, null);
  assert.equal(run([...events, deadline(145)]).deadlines[0].association, 'unverified-frame-deadline');
});

test('counts an orphaned deadline while preserving the earlier deadline that was open at activation', () => {
  const orphan = run([deadline(190)], target); assert.equal(orphan.observedDeadlineCount, 1); assert.equal(orphan.matchedDeadlineCount, 0);
  const r = run(events, { ...target, activationUs: 522 });
  assert.equal(r.releaseDeadlineBeforeActivation, true); assert.equal(r.observedDeadlineCount, 0);
  assert.equal(r.beginsAfterActivation, 0); assert.equal(r.status, 'matched-releasing-deadline');
});

test('scopes rows to the renderer thread and does not invent deadlines for absent begin-frame sequences', () => {
  const xs = events.map(e => ({ ...e, tid: 11 })); const d = run([...events, ...xs]); assert.equal(d.observedDeadlineCount, 2);
  assert.equal(run([], { ...target, drawUs: 100 }).status, 'missing-decision-window');
});

const viz = event => ({ ...event, pid: 20, tid: 21 });
const graphics = (step, ts, dur, more = {}) => q('Graphics.Pipeline', ts,
  { chrome_graphics_pipeline: { step, ...more } }, dur);
const arrow = (ph, ts, id) => ({ name: 'Graphics.Pipeline', cat: 'graphics.pipeline', ph, ts, pid, tid, id });
const timer = viz(q('DelayBasedBeginFrameSource::OnTimerTick', 460, { frame_time: 450 }, 30));
const signal = [
  timer, viz(graphics('STEP_ISSUE_BEGIN_FRAME', 465, 22)),
  viz(graphics('STEP_SEND_ON_BEGIN_FRAME_MOJO_MESSAGE', 470, 2)),
  viz(arrow('s', 465, 601)), viz(arrow('f', 470, 601)), viz(arrow('s', 470, 602)), arrow('f', 495, 602),
  viz(q('DisplayScheduler::BeginFrame', 482, { args: { frame_time_us: 450, sequence_number: 139 } }, 3)),
  graphics('STEP_RECEIVE_BEGIN_FRAME', 495, 8, { frame_sequence: 139 }),
  q('ExternalBeginFrameSource::OnBeginFrame', 498, { begin_frame_args: { frame_time_us: 450 } }, 4),
  snapshot(500, late, 'NONE', 0),
];

test('links the sender and receiving renderer with two lossless typed flows and counts only resolved timer ticks', () => {
  const evidence = run([...events, ...signal]).firstOpportunity;
  assert.equal(evidence.status, 'matched-viz-to-renderer-begin-flow');
  assert.equal(evidence.sequenceNumber, 139); assert.equal(evidence.issueUs, 465); assert.equal(evidence.timerUs, 460);
  assert.equal(evidence.displayUs, 482); assert.equal(evidence.receiveMessageUs, 495);
  assert.equal(evidence.sendToReceiveMs, .025); assert.equal(evidence.sourceTickCount, 1);
  const other = viz(q('DelayBasedBeginFrameSource::OnTimerTick', 317, { frame_time: 250 }, 3));
  const mixed = run([...events, ...signal, other]).firstOpportunity;
  assert.equal(mixed.matchedTimerTicks, 1); assert.equal(mixed.vizThreadTicks, 2); assert.equal(mixed.sourceTickCount, null);
});

test('ambiguous sources, duplicate message arrows and unrelated display callbacks cannot identify a source', () => {
  const wrong = snapshot(500, late, 'NONE', 0);
  wrong.args.cc_scheduler_state.begin_impl_frame_args.last_args.source_id++;
  assert.equal(run([...events, ...signal, wrong]).firstOpportunity.status, 'unverified-opportunity-source');
  assert.equal(run([...events, ...signal, viz(arrow('s', 470, 602))]).firstOpportunity.status, 'no-unique-viz-to-renderer-begin-flow');
  const duplicateTimer = { ...timer, ts: 458, dur: 38 };
  const partial = run([...events, ...signal, duplicateTimer]).firstOpportunity;
  assert.equal(partial.status, 'matched-viz-to-renderer-begin-flow');
  assert.equal(partial.timerUs, null); assert.equal(partial.displayUs, null); assert.equal(partial.sourceTickCount, null);
});
