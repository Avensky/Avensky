// Chromium's legacy BeginFrameArgs dictionary can truncate source_id. Its
// sequence and frame_time are joined to the full source ID in the scheduler
// snapshot. The recorded reason belongs to FinishImplFrame for that sequence.
const safe = n => Number.isSafeInteger(n) && n >= 0;
const finite = n => Number.isFinite(n) ? n : null;
const bool = b => typeof b === 'boolean' ? b : null;
const one = rows => rows.length === 1 ? rows[0] : null;
const elapsed = (start, end) => (end - start) / 1000;
const actions = /^CC_SCHEDULER_ACTION(?:_V2)?_/;

export function retainHarborDrawDecision(e) {
  if (e.name === 'Graphics.Pipeline' && ['s', 't', 'f'].includes(e.ph) &&
    (safe(e.id) || (typeof e.id === 'string' && e.id.length)) && Number.isFinite(e.ts))
    return {
      name: e.name, ph: e.ph, pid: e.pid, tid: e.tid, ts: e.ts,
      flow: JSON.stringify([e.name, e.cat, e.scope ?? '', e.id])
    };
  if (e.ph !== 'X' || !Number.isFinite(e.ts) || !Number.isFinite(e.dur) || e.dur < 0) return null;
  const row = { pid: e.pid, tid: e.tid, ts: e.ts, end: e.ts + e.dur };
  const args = e.args ?? {};
  switch (e.name) {
    case 'Graphics.Pipeline': {
      const g = args.chrome_graphics_pipeline;
      if (g?.step === 'STEP_ISSUE_BEGIN_FRAME') return { ...row, kind: 'decision.issue' };
      if (g?.step === 'STEP_SEND_ON_BEGIN_FRAME_MOJO_MESSAGE') return { ...row, kind: 'decision.send' };
      return g?.step === 'STEP_RECEIVE_BEGIN_FRAME' && safe(g.frame_sequence)
        ? { ...row, kind: 'decision.receive-message', sequenceNumber: g.frame_sequence } : null;
    }
    case 'ExternalBeginFrameSource::OnBeginFrame':
      return safe(args.begin_frame_args?.frame_time_us) ? {
        ...row, kind: 'decision.external',
        frameTimeUs: args.begin_frame_args.frame_time_us
      } : null;
    case 'DelayBasedBeginFrameSource::OnTimerTick':
      return safe(args.frame_time) ? { ...row, kind: 'decision.timer', frameTimeUs: args.frame_time } : null;
    case 'DisplayScheduler::BeginFrame':
      return safe(args.args?.frame_time_us) && safe(args.args.sequence_number) ? {
        ...row, kind: 'decision.display',
        frameTimeUs: args.args.frame_time_us, sequenceNumber: args.args.sequence_number
      } : null;
    case 'Scheduler::BeginFrame':
    case 'Scheduler::BeginImplFrame': {
      const a = args.args;
      if (!safe(a?.sequence_number) || !safe(a.frame_time_us)) return null;
      return {
        ...row, kind: e.name === 'Scheduler::BeginFrame' ? 'decision.receive' : 'decision.begin', sequenceNumber: a.sequence_number, frameTimeUs: a.frame_time_us,
        suppliedDeadlineUs: finite(a.deadline_us), beginType: a.subtype ?? null
      };
    }
    case 'Scheduler::ScheduleBeginImplFrameDeadline':
      return {
        ...row, kind: 'decision.schedule', mode: args['deadline mode']?.split('::').at(-1) ?? null,
        targetUs: finite(args['new deadline'])
      };
    case 'Scheduler::OnBeginImplFrameDeadline':
      return { ...row, kind: 'decision.deadline' };
    case 'LayerTreeHostImpl::DidNotProduceFrame':
      if (!safe(args['Frame Sequence Number']) || typeof args.FrameSkippedReason !== 'string') return null;
      return { ...row, kind: 'decision.skip', sequenceNumber: args['Frame Sequence Number'], reason: args.FrameSkippedReason };
    case 'SchedulerStateMachine': {
      const trace = args.cc_scheduler_state, state = trace?.state_machine;
      const frame = trace?.begin_impl_frame_args;
      const id = frame?.state === 'BEGIN_FRAME_USING' ? frame.last_args ?? frame.current_args : null;
      if (!state?.major_state || !state.minor_state || !safe(id?.source_id) || !safe(id.sequence_number) || !safe(id.frame_time_us)) return null;
      const major = state.major_state, minor = state.minor_state;
      return {
        ...row, kind: 'decision.state', sourceId: id.source_id, sequenceNumber: id.sequence_number,
        frameTimeUs: id.frame_time_us, phase: major.begin_impl_frame_state,
        action: major.next_action?.replace(actions, '') ?? null, canDraw: bool(minor.can_draw),
        visible: bool(minor.visible), firstDraw: bool(minor.active_tree_needs_first_draw),
        sourcePaused: bool(minor.begin_frame_source_paused), needsRedraw: bool(minor.needs_redraw),
        pendingSubmitFrames: safe(minor.pending_submit_frames) ? minor.pending_submit_frames : null,
        hasPendingTree: bool(minor.has_pending_tree), didDraw: bool(minor.did_draw),
        layerTreeFrameSinkState: major.layer_tree_frame_sink_state ?? null
      };
    }
    default:
      // Release builds wrap this method's trace event in a compiler-generated lambda.
      return /(?:^|\b(?:cc::)?)Scheduler::FinishImplFrame\(\)(?:::|$)/.test(e.name)
        ? { ...row, kind: 'decision.finish' } : null;
  }
}

function describeDeadline(cycle, deadline, sourceId) {
  const { begin, finish, rows } = cycle;
  const schedules = rows.filter(e => e.kind === 'decision.schedule' && e.ts <= deadline.ts);
  const last = schedules.at(-1);
  const beforeFinish = rows.filter(e => e.kind === 'decision.state' && e.ts >= deadline.ts &&
    (!finish || e.ts <= finish.ts) && e.phase === 'BEGIN_IMPL_FRAME_INSIDE_DEADLINE');
  const clockMatches = beforeFinish.every(e => e.frameTimeUs === begin.frameTimeUs && e.sequenceNumber === begin.sequenceNumber);
  const sourceMatches = beforeFinish.every(e => e.sourceId === sourceId);
  const trustworthy = beforeFinish.length > 0 && clockMatches && sourceMatches &&
    rows.filter(e => e.kind === 'decision.deadline').length === 1 && finish && deadline.ts <= finish.ts;
  const decision = {
    ts: deadline.ts, beginUs: begin.ts, sequenceNumber: begin.sequenceNumber,
    sourceId: trustworthy ? sourceId : null,
    association: trustworthy ? 'matched-frame-deadline' : 'unverified-frame-deadline',
    lastMode: last?.mode ?? null, targetUs: last?.targetUs ?? null, scheduleUs: last?.ts ?? null,
    // Chromium uses zero as the immediate-mode target, not a monotonic date.
    deadlineLatenessMs: last?.targetUs > 0 ? elapsed(last.targetUs, deadline.ts) : null,
    suppliedDeadlineUs: begin.suppliedDeadlineUs, skippedAtUs: null, skippedReason: null, states: []
  };
  if (!trustworthy) return decision;
  decision.states = beforeFinish.map(({ ts, action, canDraw, visible, firstDraw, sourcePaused, needsRedraw,
    pendingSubmitFrames, hasPendingTree, didDraw, layerTreeFrameSinkState }) => ({
      ts, action, canDraw,
      visible, firstDraw, sourcePaused, needsRedraw, pendingSubmitFrames, hasPendingTree, didDraw, layerTreeFrameSinkState
    }));
  const skip = one(rows.filter(e => e.kind === 'decision.skip' && e.sequenceNumber === begin.sequenceNumber &&
    finish.ts <= e.ts && e.end <= finish.end));
  if (skip) { decision.skippedAtUs = skip.ts; decision.skippedReason = skip.reason; }
  return decision;
}

const thread = (a, b) => a.pid === b.pid && a.tid === b.tid;
const encloses = (a, b) => thread(a, b) && a.ts <= b.ts && a.end >= b.end;

function previousPipelineStep(rows, target, kind) {
  const finish = one(rows.filter(e => e.name === 'Graphics.Pipeline' && e.ph === 'f' && thread(e, target) && e.ts === target.ts));
  if (!finish) return null;
  const pair = rows.filter(e => e.flow === finish.flow);
  const start = one(pair.filter(e => e.ph === 's' && e.ts <= finish.ts));
  if (pair.length !== 2 || !start) return null;
  return one(rows.filter(e => e.kind === kind && thread(e, start) && e.ts === start.ts));
}

// The global graphics flow is losslessly exported, while surface_frame_trace_id
// can be rounded. Follow the typed message backwards from the renderer. The
// display's BeginFrame and the sender are sibling calls inside the same timer
// tick; the display callback is not the function that forwarded the message.
function traceOpportunity(rows, cycle, sourceId) {
  const b = cycle.begin;
  const snapshot = cycle.rows.filter(e => e.kind === 'decision.state' && encloses(b, e) &&
    e.sequenceNumber === b.sequenceNumber && e.frameTimeUs === b.frameTimeUs);
  if (!snapshot.length || snapshot.some(e => e.sourceId !== sourceId)) return { status: 'unverified-opportunity-source' };
  const receive = one(rows.filter(e => e.kind === 'decision.receive' && e.sequenceNumber === b.sequenceNumber &&
    e.frameTimeUs === b.frameTimeUs && encloses(e, b)));
  const external = receive && one(rows.filter(e => e.kind === 'decision.external' && e.frameTimeUs === b.frameTimeUs && encloses(e, receive)));
  const message = external && one(rows.filter(e => e.kind === 'decision.receive-message' && e.sequenceNumber === b.sequenceNumber && encloses(e, external)));
  const send = message && previousPipelineStep(rows, message, 'decision.send');
  const issue = send && previousPipelineStep(rows, send, 'decision.issue');
  if (!issue || !encloses(issue, send) || !message || issue.pid === b.pid)
    return { status: 'no-unique-viz-to-renderer-begin-flow' };
  const timer = one(rows.filter(e => e.kind === 'decision.timer' && e.frameTimeUs === b.frameTimeUs && encloses(e, issue)));
  const display = timer && one(rows.filter(e => e.kind === 'decision.display' && e.frameTimeUs === b.frameTimeUs &&
    e.sequenceNumber === b.sequenceNumber && encloses(timer, e)));
  return {
    status: 'matched-viz-to-renderer-begin-flow', sourceId, sequenceNumber: b.sequenceNumber, frameTimeUs: b.frameTimeUs,
    vizPid: issue.pid, vizTid: issue.tid, issueUs: issue.ts, sendUs: send.ts, receiveMessageUs: message.ts,
    rendererBeginUs: receive.ts, externalUs: external.ts, timerUs: timer?.ts ?? null, displayUs: display?.ts ?? null,
    sendToReceiveMs: elapsed(send.ts, message.ts), issueToRendererBeginMs: elapsed(issue.ts, receive.ts)
  };
}

function firstOpportunity(rows, window, activationUs, drawUs, sourceId) {
  const cycles = window.filter(c => activationUs <= c.begin.ts);
  if (!cycles.length) return { status: 'no-new-renderer-begin-after-activation' };
  const traces = cycles.map(c => traceOpportunity(rows, c, sourceId));
  const first = traces[0];
  if (first.status !== 'matched-viz-to-renderer-begin-flow') return first;
  const vizTicks = rows.filter(e => e.kind === 'decision.timer' && e.pid === first.vizPid && e.tid === first.vizTid &&
    activationUs <= e.ts && e.ts <= drawUs);
  const linked = new Set(traces.filter(t => t.vizPid === first.vizPid && t.vizTid === first.vizTid && t.timerUs != null).map(t => t.timerUs));
  const count = vizTicks.filter(e => linked.has(e.ts)).length;
  return {
    ...first, activationToIssueMs: elapsed(activationUs, first.issueUs),
    activationToTimerMs: first.timerUs == null ? null : elapsed(activationUs, first.timerUs),
    activationToDisplayMs: first.displayUs == null ? null : elapsed(activationUs, first.displayUs),
    matchedTimerTicks: count, vizThreadTicks: vizTicks.length,
    // Other targets can share this Viz thread. Only give a total for the
    // linked source when every observed timer tick is individually resolved.
    sourceTickCount: first.timerUs != null && count === vizTicks.length ? count : null
  };
}

export function summarizeHarborDrawDecisions(allRows, { pid, tid, activationUs, drawUs, sourceId, sequenceNumber }) {
  if (![activationUs, drawUs, sourceId, sequenceNumber].every(safe) || drawUs < activationUs)
    return { status: 'missing-decision-window', deadlines: [] };
  const rows = allRows.filter(e => e.kind?.startsWith('decision.') && e.pid === pid && e.tid === tid).sort((a, b) => a.ts - b.ts);
  const cycles = [];
  let cycle;
  for (const e of rows) {
    if (e.kind === 'decision.begin') {
      cycle = { begin: e, rows: [], finish: null };
      cycles.push(cycle);
    } else if (cycle) {
      cycle.rows.push(e);
      if (e.kind === 'decision.finish' && !cycle.finish) cycle.finish = e;
    }
  }
  // Keep the actual releasing deadline separately if it ran before the
  // activation. A sequence increment with no renderer event is never a draw
  // decision, even if the display was nominally ticking every 16 ms.
  const window = cycles.filter(c => c.begin.ts <= drawUs && (!c.finish || c.finish.end >= activationUs));
  const deadlines = [], releaseCandidates = [], seen = new Set();
  for (const c of window) {
    for (const e of c.rows.filter(e => e.kind === 'decision.deadline' && e.ts <= drawUs)) {
      const item = describeDeadline(c, e, sourceId);
      if (e.ts >= activationUs) { deadlines.push(item); seen.add(e); }
      if (c.begin.sequenceNumber === sequenceNumber && c.finish && drawUs <= c.finish.ts &&
        item.association === 'matched-frame-deadline' && item.states.some(s =>
          s.ts <= drawUs && (s.action === 'DRAW_IF_POSSIBLE' || s.action === 'DRAW_FORCED'))) releaseCandidates.push(item);
    }
  }
  const release = one(releaseCandidates);
  const inside = rows.filter(e => activationUs <= e.ts && e.ts <= drawUs);
  // Preserve orphaned deadlines if no complete owner cycle survived collection.
  for (const e of inside.filter(e => e.kind === 'decision.deadline' && !seen.has(e)))
    deadlines.push({ ts: e.ts, association: 'unverified-frame-deadline', skippedAtUs: null, skippedReason: null, states: [] });
  deadlines.sort((a, b) => a.ts - b.ts);
  const begins = inside.filter(e => e.kind === 'decision.begin'), firstBegin = begins[0];
  const received = inside.filter(e => e.kind === 'decision.receive');
  const schedules = inside.filter(e => e.kind === 'decision.schedule').map(e => ({ ts: e.ts, mode: e.mode, targetUs: e.targetUs }));
  // Only the renderer scheduler's cycles belong to this target. The first
  // opportunity's issuing Viz thread is identified from its message flow.
  const opportunity = firstOpportunity(allRows, window, activationUs, drawUs, sourceId);
  return {
    firstOpportunity: opportunity, status: release ? 'matched-releasing-deadline' : 'unverified-releasing-deadline', deadlines,
    releaseDeadlineUs: release?.ts ?? null, releaseDeadlineBeforeActivation: release ? release.ts < activationUs : null,
    receivedBeginFramesAfterActivation: received.length, beginsAfterActivation: begins.length,
    firstReceivedBeginAfterActivationMs: received.length ? elapsed(activationUs, received[0].ts) : null,
    firstBeginNominalAfterActivationMs: firstBegin ? elapsed(activationUs, firstBegin.frameTimeUs) : null,
    firstBeginNominalToHandlingMs: firstBegin ? elapsed(firstBegin.frameTimeUs, firstBegin.ts) : null,
    schedules, observedDeadlineCount: deadlines.length,
    matchedDeadlineCount: deadlines.filter(d => d.association === 'matched-frame-deadline').length,
    firstBeginAfterActivationMs: begins.length ? elapsed(activationUs, begins[0].ts) : null,
    firstDeadlineAfterActivationMs: deadlines.length ? elapsed(activationUs, deadlines[0].ts) : null
  };
}
