import { retainHarborDrawDecision, summarizeHarborDrawDecisions } from './harbor-draw-decisions.mjs';

export const DRAW_SCHEDULER_TRACE_CATEGORIES = 'cc,benchmark,viz,graphics.pipeline,mojom.flow,disabled-by-default-cc.debug.scheduler';
const pendingName = 'Scheduler:pending_submit_frames';
const mainName = 'MainFrame.Draw';
const ackName = 'ProxyImpl::DidReceiveCompositorFrameAckOnImplThread';
const submitStep = 'STEP_SUBMIT_COMPOSITOR_FRAME', receiveStep = 'STEP_RECEIVE_COMPOSITOR_FRAME';
const sendStep = 'STEP_SEND_SUBMIT_COMPOSITOR_FRAME_MOJO_MESSAGE';
const only = rows => rows.length === 1 ? rows[0] : null;
const safe = n => Number.isSafeInteger(n) && n >= 0;
const validId = n => safe(n) || (typeof n === 'string' && n.length > 0);
const sameThread = (a, b) => a.pid === b.pid && a.tid === b.tid;
const contains = (span, t) => span.ts <= t && t < span.end;
const fits = (outer, inner) => outer.ts <= inner.ts && inner.end <= outer.end;
const ms = (a, b) => (b - a) / 1000;

export function retainDrawSchedulerEvent(e) {
  const decision = retainHarborDrawDecision(e);
  if (!Number.isFinite(e.ts)) return null;
  const { name, ph, pid, tid, ts } = e;
  const row = { name, ph, pid, tid, ts };
  const args = e.args ?? {};
  if (name === pendingName && (ph === 'b' || ph === 'e')) {
    const ns = e.id2?.local != null ? 'local' : e.id2?.global != null ? 'global' : 'id';
    const id = ns === 'id' ? e.id : e.id2[ns];
    if (!validId(id)) return null;
    return { ...row, track: JSON.stringify([pid, tid, e.cat, e.scope ?? '', ns, id]), reportedDepth: args.pending_frames ?? null };
  }
  if (name === 'Graphics.Pipeline') {
    if ((ph === 's' || ph === 'f' || ph === 't') && validId(e.id)) {
      return { ...row, flow: JSON.stringify([name, e.cat, e.scope ?? '', e.id]) };
    }
  }
  if (ph !== 'X' && ph !== 'I' || !Number.isFinite(e.dur ?? 0) || (e.dur ?? 0) < 0) return decision;
  row.end = ts + (e.dur ?? 0);
  if (name === mainName) {
    const f = args.main_frame_pipeline?.last_begin_frame_id_during_first_draw;
    return { ...row, beginFrame: safe(f?.source_id) && safe(f?.sequence_number) ? { sourceId: f.source_id, sequenceNumber: f.sequence_number } : null };
  }
  if (name === 'LayerTreeHostImpl::PrepareToDraw') return { ...row, sourceFrameNumber: safe(args.SourceFrameNumber) ? args.SourceFrameNumber : null };
  if (name === 'LayerTreeHostImpl::ActivateSyncTree' || name === ackName || name === 'Scheduler::DidLoseLayerTreeFrameSink') return row;
  if (name === 'Graphics.Pipeline') {
    const step = args.chrome_graphics_pipeline?.step;
    if (step === submitStep || step === sendStep || step === receiveStep) return { ...row, name: step };
  }
  return decision;
}

function pairedFlow(rows, anchor, name, phase) {
  const matches = rows.filter(e => e.name === name && e.flow && e.ph === phase && sameThread(e, anchor) && e.ts === anchor.ts);
  const node = only(matches);
  if (!node) return null;
  const pair = rows.filter(e => e.flow === node.flow);
  const source = only(pair.filter(e => e.ph === 's')), target = only(pair.filter(e => e.ph === 'f'));
  return pair.length === 2 && source && target && source.ts <= target.ts ? (phase === 's' ? target : source) : null;
}

function submittedFrame(onThread, open) {
  const main = only(onThread.filter(e => e.name === mainName && contains(e, open.ts)));
  if (!main) return null;
  const submit = only(onThread.filter(e => e.name === submitStep && fits(main, e) && e.ts <= open.ts));
  if (!submit) return null;
  const prepare = only(onThread.filter(e => e.name === 'LayerTreeHostImpl::PrepareToDraw' && fits(main, e) && e.ts <= submit.ts));
  return {
    drawUs: main.ts, sourceFrameNumber: prepare?.sourceFrameNumber ?? null, beginFrame: main.beginFrame,
    submitUs: submit.ts, pendingStartUs: open.ts
  };
}

function tracePriorFrame(rows, onThread, frame, ack, closeUs) {
  const start = only(onThread.filter(e => e.name === submitStep && e.ts === frame.submitUs));
  const landed = start && pairedFlow(rows, start, 'Graphics.Pipeline', 's');
  const send = landed && only(onThread.filter(e => e.name === sendStep && e.ts === landed.ts && fits(start, e)));
  const endpoint = send ? pairedFlow(rows, send, 'Graphics.Pipeline', 's') : landed;
  const receive = endpoint && only(rows.filter(e => e.name === receiveStep && sameThread(e, endpoint) &&
    e.ts === endpoint.ts && e.ts >= frame.submitUs && e.ts <= ack.ts));
  return {
    ...frame, ackUs: ack.ts, pendingEndUs: closeUs, pendingToAckMs: ms(frame.pendingStartUs, closeUs),
    vizReceiveUs: receive?.ts ?? null, vizReceivePid: receive?.pid ?? null, vizReceiveTid: receive?.tid ?? null,
    submitToVizReceiveMs: receive ? ms(frame.submitUs, receive.ts) : null
  };
}

function queueWindow(rows, onThread, draw, windowStart, windowEnd, targetSubmit) {
  const duration = ms(windowStart, windowEnd);
  const missing = status => ({
    status, depthAtActivation: null, depthAtDraw: null, pendingMs: 0, clearMs: 0,
    unknownMs: duration, previousFrame: null, transitions: [], atDeadlines: []
  });
  const anchor = only(onThread.filter(e => e.name === pendingName && e.ph === 'b' && contains(draw, e.ts) && e.ts >= targetSubmit));
  if (!anchor) return missing('no-unique-releasing-scheduler-track');
  const marks = onThread.filter(e => e.name === pendingName && e.track === anchor.track).sort((a, b) => a.ts - b.ts);
  // A repeated open or close prevents identifying an individual pending frame.
  // The counter recorded beside a NestableAsync begin may include the merged end
  // arguments in exported Chrome JSON. Derive intervals from matched endpoints.
  if (marks.some((e, i) => e.reportedDepth > 1 || (i && (e.ph === marks[i - 1].ph || e.ts === marks[i - 1].ts))))
    return missing('ambiguous-or-multiple-pending-submissions');
  const regions = [], transitions = [];
  let previousFrame = null, lastAckUs = null;
  for (let i = 0; i < marks.length - 1; ++i) {
    const left = marks[i], right = marks[i + 1];
    if (right.ts < windowStart || windowEnd < left.ts) continue;
    if (onThread.some(e => e.name === 'Scheduler::DidLoseLayerTreeFrameSink' && left.ts <= e.ts && e.ts <= right.ts)) continue;
    const outstanding = left.ph === 'b';
    const open = outstanding ? left : right, close = outstanding ? right : left;
    const frame = submittedFrame(onThread, open);
    const ack = only(onThread.filter(e => e.name === ackName && (contains(e, close.ts) || e.ts === close.ts)));
    if (!frame || !ack) continue;
    // A clear gap needs a complete preceding single-frame cycle as well as
    // the next observed submission. A trace may have started mid-queue.
    const priorOpen = !outstanding && i > 0 ? marks[i - 1] : null;
    const prior = priorOpen && submittedFrame(onThread, priorOpen);
    if (!outstanding && (!prior || onThread.some(e => e.name === 'Scheduler::DidLoseLayerTreeFrameSink' &&
      priorOpen.ts <= e.ts && e.ts <= close.ts))) continue;
    regions.push({ start: left.ts, end: right.ts, depth: outstanding ? 1 : 0 });
    if (outstanding) {
      const details = tracePriorFrame(rows, onThread, frame, ack, close.ts);
      if (frame.pendingStartUs < windowEnd) previousFrame = details;
      if (windowStart <= open.ts && open.ts < windowEnd) transitions.push({ ts: open.ts, depth: 1 });
      if (windowStart <= close.ts && close.ts < windowEnd) {
        transitions.push({ ts: close.ts, depth: 0 });
        lastAckUs = close.ts;
      }
    } else if (!previousFrame) {
      previousFrame = tracePriorFrame(rows, onThread, prior, ack, close.ts);
    }
  }
  const depthAt = t => {
    const span = only(regions.filter(r => r.start <= t && t < r.end));
    return span?.depth ?? null;
  };
  const occupied = depth => regions.filter(r => r.depth === depth).reduce((sum, r) => sum + Math.max(0, Math.min(r.end, windowEnd) - Math.max(r.start, windowStart)), 0);
  const pending = occupied(1), clear = occupied(0), unknown = windowEnd - windowStart - pending - clear;
  return {
    status: unknown === 0 ? 'bounded-pending-and-clear-intervals' : 'partial-queue-coverage', depthAtActivation: depthAt(windowStart),
    depthAtDraw: depthAt(windowEnd), pendingMs: pending / 1000, clearMs: clear / 1000, unknownMs: unknown / 1000,
    previousFrame, lastAckToDrawMs: lastAckUs === null ? null : ms(lastAckUs, windowEnd),
    transitions, atDeadlines: [], depthAt
  };
}

export function summarizeDrawScheduler(rows, { rendererPid, callback }) {
  const activationUs = callback?.commit?.activationUs, drawUs = callback?.drawStartUs, begin = callback?.firstDrawBeginFrame;
  if (callback?.status !== 'matched-reply-in-submitted-draw' || callback.commit?.status !== 'matched-commit-activation-draw-chain' ||
    !Number.isFinite(activationUs) || !Number.isFinite(drawUs) || drawUs < activationUs || !Number.isFinite(callback.submitUs) ||
    !safe(begin?.sourceId) || !safe(begin?.sequenceNumber)) return { status: 'no-exact-activated-releasing-frame' };
  const draw = only(rows.filter(e => e.name === mainName && e.pid === rendererPid && e.ts === drawUs &&
    e.beginFrame?.sourceId === begin.sourceId && e.beginFrame.sequenceNumber === begin.sequenceNumber));
  if (!draw) return { status: 'no-unique-renderer-draw' };
  const onThread = rows.filter(e => sameThread(e, draw));
  const activation = only(onThread.filter(e => e.name === 'LayerTreeHostImpl::ActivateSyncTree' && e.ts === activationUs));
  const submit = only(onThread.filter(e => e.name === submitStep && e.ts === callback.submitUs && fits(draw, e)));
  if (!activation || !submit) return { status: 'unmatched-renderer-activation-or-submission' };
  const decisions = summarizeHarborDrawDecisions(rows, {
    pid: draw.pid, tid: draw.tid, activationUs, drawUs,
    sourceId: begin.sourceId, sequenceNumber: begin.sequenceNumber
  });
  const { depthAt, ...queue } = queueWindow(rows, onThread, draw, activationUs, drawUs, submit.ts);
  queue.atDeadlines = (decisions.deadlines ?? []).map(d => ({
    ts: d.ts, depth: depthAt?.(d.ts) ?? null, skippedAtUs: d.skippedAtUs ?? null,
    depthAtSkip: Number.isFinite(d.skippedAtUs) ? depthAt?.(d.skippedAtUs) ?? null : null
  }));
  const throttled = (decisions.deadlines ?? []).filter((d, i) => d.association === 'matched-frame-deadline' &&
    d.skippedReason === 'kDrawThrottled' && queue.atDeadlines[i].depthAtSkip === 1);
  const tracks = new Set(onThread.filter(e => e.name === pendingName && e.ts >= activationUs && e.ts <= draw.end)
    .map(e => e.track));
  const otherTracks = tracks.size > 1;
  const evidence = throttled.length && !otherTracks ? 'explicit-draw-throttling-with-outstanding-submission'
    : queue.pendingMs > 0 ? 'outstanding-submission-overlap' : queue.unknownMs === 0 ? 'no-outstanding-submission-in-window' : 'insufficient-queue-evidence';
  return {
    status: 'matched-activation-draw-window', rendererPid, rendererTid: draw.tid, activationUs, drawUs, windowMs: ms(activationUs, drawUs),
    sourceFrameNumber: callback.sourceFrameNumber, beginFrame: begin, queue, decisions, evidence,
    explicitThrottledDeadlines: otherTracks ? null : throttled.length
  };
}

// The reporter timestamp can fall just inside the native submission. The shared
// draw scope and originating source frame identify it across clock rounding.
export function findPresentedSubmission(rows, frame) {
  const anchor = frame.displayAnchor, origin = frame.originatingMainFrame;
  if (frame.status !== 'matched-pipeline' || origin?.status !== 'matched-originating-main-frame' ||
      !safe(origin.sourceFrameNumber) || !Number.isFinite(anchor?.submissionUs) || !Number.isFinite(anchor.feedbackUs))
    return { status: 'no-identified-originating-camera-frame' };
  const onThread = rows.filter(e => e.pid === anchor.rendererPid && e.tid === anchor.rendererTid);
  const draw = only(onThread.filter(e => e.name === mainName && contains(e, anchor.submissionUs)));
  if (!draw) return { status: 'no-unique-submitting-renderer-draw' };
  const prepare = only(onThread.filter(e => e.name === 'LayerTreeHostImpl::PrepareToDraw' && fits(draw, e)));
  const submit = only(onThread.filter(e => e.name === submitStep && fits(draw, e)));
  if (!submit || !prepare || prepare.sourceFrameNumber !== origin.sourceFrameNumber || prepare.ts > submit.ts)
    return { status: 'no-unique-submission-for-originating-source-frame' };
  return { status: 'matched-renderer-submission', pid: draw.pid, tid: draw.tid, submitUs: submit.ts,
    feedbackUs: anchor.feedbackUs };
}
