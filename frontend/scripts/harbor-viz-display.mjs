// CDP preserves flow marker IDs, while numeric 64-bit display/surface IDs can round.
// Follow typed flow endpoints and check the owning thread and enclosing display draw.
import { retainChangedFrameEvent } from './changed-frame-pipeline.mjs';

const submit = 'STEP_SUBMIT_COMPOSITOR_FRAME', sendFrame = 'STEP_SEND_SUBMIT_COMPOSITOR_FRAME_MOJO_MESSAGE';
const receive = 'STEP_RECEIVE_COMPOSITOR_FRAME', aggregate = 'STEP_SURFACE_AGGREGATION';
const sendSwap = 'STEP_SEND_BUFFER_SWAP', post = 'STEP_BUFFER_SWAP_POST_SUBMIT';
const finish = 'STEP_FINISH_BUFFER_SWAP', ack = 'STEP_SWAP_BUFFERS_ACK';
const draw = 'Display::DrawAndSwap', pending = 'DisplayScheduler:pending_swaps';
const begin = 'DisplayScheduler::BeginFrame', deadline = 'DisplayScheduler::OnBeginFrameDeadline';
const skiaSwap = 'SkiaOutputSurfaceImplOnGpu::SwapBuffers';
const throttle = 'Swap throttled', plan = 'DisplayScheduler::ScheduleBeginFrameDeadline';
const delivery = 'SubmitCompositorFrameToPresentationCompositorFrame', transfer = 'SubmitToReceiveCompositorFrame';
const steps = new Set([submit, sendFrame, receive, aggregate, sendSwap, post, finish, ack]);
const nativeNames = new Set(['PipelineReporter', delivery, transfer, 'ReceiveCompositorFrameToStartDraw']);
const same = (a, b) => a.pid === b.pid && a.tid === b.tid;
const at = (a, b) => same(a, b) && a.ts === b.ts;
const one = a => a.length === 1 ? a[0] : null;
const ms = (a, b) => (b - a) / 1000;
const measured = t => Number.isFinite(t);
const fits = (s, e) => same(s, e) && s.ts <= e.ts && e.ts < s.end && (e.end ?? e.ts) <= s.end;
const valid = id => (typeof id === 'string' && id.length > 0) || (Number.isSafeInteger(id) && id >= 0);
const order = (a, b) => a.ts - b.ts;

export function retainVizDisplayEvent(e) {
  const { name, ph, pid, tid, ts } = e;
  if (!measured(ts) || !Number.isSafeInteger(pid) || !Number.isSafeInteger(tid)) return null;
  if (nativeNames.has(name)) return retainChangedFrameEvent(e);
  const row = { name, ph, pid, tid, ts };
  if (name === pending && (ph === 'b' || ph === 'e')) {
    const ns = e.id2?.local != null ? 'local' : e.id2?.global != null ? 'global' : 'id';
    const id = ns === 'id' ? e.id : e.id2[ns];
    return valid(id) ? { ...row, track: JSON.stringify([pid, tid, e.cat, e.scope ?? '', ns, id]) } : null;
  }
  if (name === throttle && ph === 'I') {
    return { ...row, depth: e.args?.pending_swaps, max: e.args?.max_pending_swaps };
  }
  if (name === 'Graphics.Pipeline' && ['s', 't', 'f'].includes(ph)) {
    return valid(e.id) ? { ...row, flow: JSON.stringify([e.cat, e.scope ?? '', e.id]) } : null;
  }
  if (ph !== 'X' || !measured(e.dur) || e.dur < 0) return null;
  row.end = ts + e.dur;
  if (name === 'Graphics.Pipeline') {
    const step = e.args?.chrome_graphics_pipeline?.step;
    if (!steps.has(step)) return null;
    if (step === post) row.postTaskStartUs = e.args?.current_task?.task_start_time_us ?? null;
    return { ...row, name: step };
  }
  if (name === begin) {
    const a = e.args?.args ?? {};
    return { ...row, sequence: a.sequence_number, suppliedDeadlineUs: a.deadline_us };
  }
  return [draw, deadline, plan, skiaSwap].includes(name) ? row : null;
}

function flowPeers(rows, event, expectedName, backwards = false) {
  if (!event) return [];
  const outgoing = backwards ? 'f' : 's', incoming = backwards ? 's' : 'f', hits = [];
  for (const node of rows.filter(r => r.flow && r.ph === outgoing && at(r, event))) {
    const pair = rows.filter(r => r.flow === node.flow);
    const opposite = one(pair.filter(r => r.ph === incoming));
    if (pair.length !== 2 || !opposite || (backwards ? opposite.ts > node.ts : opposite.ts < node.ts)) continue;
    hits.push(...rows.filter(r => r.name === expectedName && at(r, opposite)));
  }
  return hits;
}

function link(rows, event, expectedName, backwards = false) {
  return one(flowPeers(rows, event, expectedName, backwards));
}

function frameReceipt(rows, event, backwards = false) {
  const middle = link(rows, event, sendFrame, backwards);
  return link(rows, middle ?? event, backwards ? submit : receive, backwards);
}

// Forked reporters can describe the same presentation. Every accepted reporter
// must independently match this exact renderer submission, Viz receipt and draw.
function feedback(rows, submitted, received, display, expectedUs) {
  const unknown = { status: 'no-unique-renderer-presentation', feedbackUs: null };
  if (!submitted || !received) return unknown;
  const starts = rows.filter(r => r.name === delivery && r.ph === 'b' && fits(submitted, r));
  const endpoints = [];
  for (const start of starts) {
    const track = rows.filter(r => r.track === start.track && nativeNames.has(r.name)).sort(order);
    const ownerEvents = track.filter(r => r.name === 'PipelineReporter');
    const owner = ownerEvents.filter(r => r.ph === 'b' && r.ts <= start.ts).at(-1);
    if (!owner || !['STATE_PRESENTED_ALL', 'STATE_PRESENTED_PARTIAL'].includes(owner.reporterState)) continue;
    const close = ownerEvents.find(r => r.ph === 'e' && r.ts >= start.ts);
    if (!close || ownerEvents.some(r => r !== owner && r !== close && owner.ts < r.ts && r.ts < close.ts)) continue;
    const stages = track.filter(r => owner.ts <= r.ts && r.ts <= close.ts);
    const edge = (name, ph) => one(stages.filter(r => r.name === name && r.ph === ph));
    const transferStart = edge(transfer, 'b'), transferEnd = edge(transfer, 'e');
    const waitStart = edge('ReceiveCompositorFrameToStartDraw', 'b'), drawStart = edge('ReceiveCompositorFrameToStartDraw', 'e');
    const end = edge(delivery, 'e');
    if (!transferStart || !transferEnd || !waitStart || !drawStart || !end ||
        edge(delivery, 'b') !== start || transferStart.ts !== start.ts || waitStart.ts !== transferEnd.ts ||
        transferEnd.ts < received.ts || transferEnd.ts >= received.end || drawStart.ts < display.ts ||
        drawStart.ts >= display.end || end.ts < drawStart.ts) continue;
    endpoints.push(end.ts);
  }
  const unique = [...new Set(endpoints)];
  if (unique.length !== 1) return unknown;
  return measured(expectedUs) && expectedUs !== unique[0]
    ? { status: 'changed-frame-feedback-mismatch', feedbackUs: null }
    : { status: 'matched-renderer-presentation', feedbackUs: unique[0] };
}

function findSwap(rows, display, surface) {
  const send = link(rows, surface, sendSwap);
  if (!send || !fits(display, send)) return null;
  const gpuPost = link(rows, send, post), gpuFinish = link(rows, gpuPost, finish);
  const swapAck = link(rows, gpuFinish, ack);
  if (!gpuPost || !gpuFinish || !same(gpuPost, gpuFinish) || !swapAck || !same(display, swapAck)) return null;
  const taskUs = gpuPost.postTaskStartUs;
  const taskStartsInWindow = measured(taskUs) && send.ts <= taskUs && taskUs <= gpuPost.ts;
  const skia = one(rows.filter(r => r.name === skiaSwap && fits(r, gpuPost)));
  return { send, gpuPost, gpuFinish, swapAck, timing: {
    sendToPostSubmitMs: ms(send.ts, gpuPost.ts), postSubmitToFinishMs: ms(gpuPost.ts, gpuFinish.ts),
    finishToAckMs: ms(gpuFinish.ts, swapAck.ts),
    sendToPostTaskStartMs: taskStartsInWindow ? ms(send.ts, taskUs) : null,
    postTaskStartToPostMs: taskStartsInWindow ? ms(taskUs, gpuPost.ts) : null,
    gpuSwapCallToPostMs: skia ? ms(skia.ts, gpuPost.ts) : null
  } };
}

function pendingBegin(rows, swapSend) {
  return one(rows.filter(r => r.name === pending && r.ph === 'b' && fits(swapSend, r)));
}

function pendingPrior(rows, display, received, surface, submitted) {
  const missing = { status: 'no-unique-previous-display-swap' };
  const currentSend = link(rows, surface, sendSwap);
  const open = currentSend && fits(display, currentSend) && pendingBegin(rows, currentSend);
  if (!open) return missing;
  const marks = rows.filter(r => r.name === pending && r.track === open.track).sort(order);
  const i = marks.indexOf(open), left = marks[i - 2], right = marks[i - 1];
  if (!left || !right || left.ph !== 'b' || right.ph !== 'e' || left.ts >= right.ts || right.ts > display.ts ||
      (i > 2 && marks[i - 3].ph !== 'e') || marks.some((r, n) => n && r.ts === marks[n - 1].ts && n >= i - 2 && n <= i + 1)) return missing;
  const earlier = one(rows.filter(r => r.name === draw && fits(r, left)));
  if (!earlier || !same(earlier, display) || earlier.end > display.ts ||
      rows.some(r => r.name === draw && same(r, display) && earlier.ts < r.ts && r.ts < display.ts)) return missing;
  const priorSurface = one(rows.filter(r => r.name === aggregate && fits(earlier, r)));
  const swap = priorSurface && findSwap(rows, earlier, priorSurface);
  if (!swap || !fits(swap.send, left) || !fits(swap.swapAck, right)) return missing;
  const sources = flowPeers(rows, priorSurface, receive, true).map(frame => ({ frame, origin: frameReceipt(rows, frame, true) }));
  const priorFrame = submitted && one(sources.filter(s => s.origin && same(s.origin, submitted)));
  const fb = priorFrame ? feedback(rows, priorFrame.origin, priorFrame.frame, earlier)
    : { status: 'no-unique-renderer-presentation', feedbackUs: null };
  const overlap = Math.max(0, Math.min(right.ts, display.ts) - Math.max(left.ts, received.ts));
  return {
    status: 'matched-previous-display-swap', displayUs: earlier.ts, pendingStartUs: left.ts, pendingEndUs: right.ts,
    pendingOverlapMs: overlap / 1000, ...swap.timing,
    ackToDrawMs: ms(swap.swapAck.ts, display.ts), clearToDrawMs: ms(right.ts, display.ts),
    feedback: fb, feedbackToDrawMs: measured(fb.feedbackUs) ? ms(fb.feedbackUs, display.ts) : null
  };
}

function scheduler(rows, received, display, prior) {
  const thread = rows.filter(r => same(r, display));
  const deadlines = thread.filter(r => r.name === deadline).sort(order);
  const executed = one(deadlines.filter(r => fits(r, display)));
  const previous = executed && deadlines.filter(r => r.end <= executed.ts && r !== executed).at(-1);
  // A trace can start mid-cycle. Require a bounded, unique display BeginFrame
  // before attaching its args to this executed deadline.
  const hasOtherTrack = new Set(thread.filter(r => r.name === pending).map(r => r.track)).size > 1;
  const frame = !hasOtherTrack && previous && one(thread.filter(r => r.name === begin && previous.end <= r.ts && r.end <= executed.ts));
  const window = thread.filter(r => received.ts <= r.ts && r.ts <= display.ts);
  const restricted = window.filter(r => r.name === throttle && r.depth === 1 && r.max === 1 &&
    prior.pendingStartUs <= r.ts && r.ts < prior.pendingEndUs);
  const scoped = prior.status === 'matched-previous-display-swap' && !hasOtherTrack;
  const within = name => restricted.filter(mark => thread.some(r => r.name === name && fits(r, mark))).length;
  return {
    status: executed ? 'matched-enclosing-display-deadline' : 'no-unique-enclosing-display-deadline',
    deadlineCount: window.filter(r => r.name === deadline).length,
    scheduleCalls: window.filter(r => r.name === plan).length,
    throttledCount: scoped ? restricted.length : null,
    throttledAtScheduleCount: scoped ? within(plan) : null,
    throttledAtDeadlineCount: scoped ? within(deadline) : null,
    executedDeadlineUs: executed?.ts ?? null, beginUs: frame?.ts ?? null, beginSequence: frame?.sequence ?? null,
    beginToDrawMs: frame ? ms(frame.ts, display.ts) : null,
    deadlineOffsetMs: frame && measured(frame.suppliedDeadlineUs) ? ms(frame.suppliedDeadlineUs, executed.ts) : null
  };
}

export function summarizeVizDisplay(rows, { pid, tid, receiveUs, drawUs, ackSendUs, feedbackUs } = {}) {
  const received = one(rows.filter(r => r.name === receive && r.pid === pid && r.tid === tid && r.ts === receiveUs));
  if (!received) return { status: 'no-unique-viz-receipt' };
  const surface = link(rows, received, aggregate);
  const display = surface && one(rows.filter(r => r.name === draw && fits(r, surface)));
  if (!display || !same(display, received)) return { status: 'no-exact-receipt-to-display-flow' };
  if ((measured(drawUs) && drawUs !== display.ts) ||
      (measured(ackSendUs) && (ackSendUs < display.ts || ackSendUs >= display.end)))
    return { status: 'ack-and-aggregation-draw-differ', aggregationDrawUs: display.ts, ackDisplayUs: drawUs ?? null };
  const submitted = frameReceipt(rows, received, true);
  const priorSwap = pendingPrior(rows, display, received, surface, submitted);
  const swap = findSwap(rows, display, surface), fb = feedback(rows, submitted, received, display, feedbackUs);
  return {
    status: 'matched-receipt-to-display-draw', receiveUs: received.ts, drawUs: display.ts,
    receiveToDrawMs: ms(received.ts, display.ts), receiptInsideDraw: display.ts <= received.ts,
    receiveToAggregationMs: ms(received.ts, surface.ts), drawToAckSendMs: measured(ackSendUs) ? ms(display.ts, ackSendUs) : null,
    feedback: fb, drawToFeedbackMs: measured(fb.feedbackUs) ? ms(display.ts, fb.feedbackUs) : null,
    swap: swap ? { status: 'matched-buffer-swap-flow', ...swap.timing }
      : { status: 'no-complete-buffer-swap-flow' },
    scheduler: scheduler(rows, received, display, priorSwap), priorSwap
  };
}

export function summarizeSubmittedVizDisplay(rows, { pid, tid, submitUs, feedbackUs } = {}) {
  const submitted = one(rows.filter(r => r.name === submit && r.pid === pid && r.tid === tid && r.ts === submitUs));
  const received = submitted && frameReceipt(rows, submitted);
  return received ? summarizeVizDisplay(rows, { ...received, receiveUs: received.ts, feedbackUs })
    : { status: 'no-exact-submission-to-viz-flow' };
}
