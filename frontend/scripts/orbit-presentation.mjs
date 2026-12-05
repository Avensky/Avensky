// Chromium reports animation-frame presentation in its monotonic trace clock.
// A match identifies a browser frame. Physical panel scanout and touch hardware
// need an external camera. Headless Chromium may omit feedback or coalesce frames.
import { once } from 'node:events';

function group(rows, key) {
  const buckets = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!buckets.has(id)) buckets.set(id, []);
    buckets.get(id).push(row);
  }
  return buckets;
}

const thread = row => `${row.pid}/${row.tid}`;
function unique(bucket) { return bucket?.length === 1 ? bucket[0] : undefined; }
function duration(from, to) { return Math.round(to - from) / 1000; }

export function summarizeOrbitPresentation(events, trials) {
  const byName = group(events, e => e.name);
  const intervals = [];
  const groups = group(byName.get('AnimationFrame') ?? [], e => JSON.stringify([thread(e), e.id2 ?? e.id, e.scope]));
  for (const entries of groups.values()) {
    const stack = [];
    for (const e of entries.sort((a, b) => a.ts - b.ts)) {
      if (e.ph === 'b') stack.push(e);
      if (e.ph === 'e' && stack.length) {
        const start = stack.pop();
        if (typeof start.args?.id === 'string') intervals.push({ start, end: e.ts, id: start.args.id });
      }
    }
  }
  const feedback = group(byName.get('AnimationFrame::Presentation') ?? [], e => `${thread(e)}/${e.args?.id}`);
  const cases = trials.map(trial => {
    const entry = { label: trial.label, firstMoveMark: trial.firstMoveMark, firstChangedFrameMark: trial.firstChangedFrameMark };
    if (!trial.firstMoveMark || !trial.firstChangedFrameMark) return { ...entry, status: 'no-input-linked-render' };
    const move = unique(byName.get(trial.firstMoveMark));
    const render = unique(byName.get(trial.firstChangedFrameMark));
    if (!move || !render || thread(move) !== thread(render) || move.ts > render.ts) return { ...entry, status: 'missing-or-ambiguous-marker' };
    const window = unique(intervals.filter(frame => thread(frame.start) === thread(render) && frame.start.ts <= render.ts && render.ts <= frame.end));
    if (!window) return { ...entry, status: 'no-unique-animation-frame' };
    const presented = unique(feedback.get(`${thread(render)}/${window.id}`));
    if (!presented || presented.ts < window.end) return { ...entry, status: 'no-matching-presentation-feedback' };
    return { ...entry, status: 'matched-browser-frame', frameId: window.id,
      moveToRenderMarkMs: duration(move.ts, render.ts), renderMarkToPresentationMs: duration(render.ts, presented.ts),
      moveToBrowserPresentationMs: duration(move.ts, presented.ts) };
  });
  return { clock: 'Chromium tracing monotonic microseconds, differences reported in milliseconds',
    measurement: 'Browser feedback for the animation frame containing the first input-linked main render. Physical display scanout is outside this measurement.',
    animationFrames: intervals.length, presentationEvents: byName.get('AnimationFrame::Presentation')?.length ?? 0, cases };
}

export async function startOrbitPresentation(page, { inputLatency = false, frameDelivery = false, frameGpuObserved = false, visualStateAudit = false, drawSchedulerAudit = false, respawnVizAudit = false } = {}) {
  const input = inputLatency ? await import('./input-latency-trace.mjs') : null;
  const workload = inputLatency ? await import('./input-workload.mjs') : null;
  const visual = visualStateAudit ? await import('./harbor-visual-state.mjs') : null;
  const scheduler = drawSchedulerAudit ? await import('./harbor-draw-scheduler.mjs') : null;
  const ack = drawSchedulerAudit ? await import('./harbor-draw-ack.mjs') : null;
  const viz = respawnVizAudit ? await import('./harbor-viz-display.mjs') : null;
  const vizEvents = [];
  const pipeline = frameDelivery || visualStateAudit ? await import('./changed-frame-pipeline.mjs') : null;
  const queue = frameDelivery ? await import('./changed-frame-webgl-queue.mjs') : null;
  const cdp = await page.context().newCDPSession(page);
  const events = [];
  const inputs = [], work = [], visualEvents = [];
  const schedulerEvents = [], ackEvents = [];
  const frameEvents = [];
  const queueEvents = [];
  const categories = ['blink.user_timing', 'devtools.timeline'];
  if (inputLatency) categories.push(input.INPUT_TRACE_CATEGORIES, workload.WORKLOAD_TRACE_CATEGORIES);
  if (scheduler) categories.push(scheduler.DRAW_SCHEDULER_TRACE_CATEGORIES);
  if (visual) categories.push(visual.VISUAL_STATE_TRACE_CATEGORIES);
  if (pipeline) categories.push(pipeline.CHANGED_FRAME_TRACE_CATEGORIES);
  let ended = false;
  const collect = ({ value }) => {
    for (const e of value) {
      if (viz) {
        const row = viz.retainVizDisplayEvent(e);
        if (row) vizEvents.push(row);
      }
      if (scheduler) {
        const row = scheduler.retainDrawSchedulerEvent(e);
        if (row) schedulerEvents.push(row);
        const message = ack.retainDrawAckEvent(e);
        if (message) ackEvents.push(message);
      }
      if (visual) {
        const row = visual.retainVisualStateEvent(e);
        if (row) visualEvents.push(row);
      }
      if (pipeline) {
        const frameEvent = pipeline.retainChangedFrameEvent(e);
        if (frameEvent) frameEvents.push(frameEvent);
        if (queue && !frameGpuObserved) {
          const batch = queue.retainChangedFrameQueueEvent(e);
          if (batch) queueEvents.push(batch);
        }
      }
      if (inputLatency) {
        const native = input.retainInputEvent(e), span = workload.retainWorkloadEvent(e);
        if (native) inputs.push(native);
        if (span) work.push(span);
      }
      if (e.name === 'AnimationFrame' && (e.ph === 'b' || e.ph === 'e') ||
          e.name === 'AnimationFrame::Presentation' || e.cat?.split(',').includes('blink.user_timing') && e.name.startsWith('orbit:') && (e.ph === 'I' || e.ph === 'R')) {
        events.push({ name: e.name, pid: e.pid, tid: e.tid, ts: e.ts, ph: e.ph, id: e.id, id2: e.id2,
          scope: e.scope, args: { id: e.args?.id } });
      }
    }
  };
  cdp.on('Tracing.dataCollected', collect);
  const close = async () => {
    if (ended) return;
    ended = true;
    try {
      const completion = once(cdp, 'Tracing.tracingComplete', { signal: AbortSignal.timeout(60000) });
      const [[result]] = await Promise.all([completion, cdp.send('Tracing.end')]);
      if (result?.dataLossOccurred) throw Error('Chromium dropped orbit trace events');
    } finally {
      cdp.off('Tracing.dataCollected', collect);
      await cdp.detach();
    }
  };
  try {
    await cdp.send('Tracing.start', { categories: [...new Set(categories.join(',').split(','))].join(','), transferMode: 'ReportEvents' });
  } catch (error) {
    cdp.off('Tracing.dataCollected', collect);
    await cdp.detach();
    throw error;
  }
  return { close, async finish(trials, captures = [], motionCaptures = null, respawnTrial = null) {
    await close();
    const result = summarizeOrbitPresentation(events, trials);
    if (motionCaptures) {
      const { summarizeFrameLimitMotion } = await import('./frame-limit-motion.mjs');
      result.frameLimitMotion = summarizeFrameLimitMotion(motionCaptures, events, frameEvents);
    }
    if (pipeline) {
      const summarizePipeline = cases => pipeline.summarizeChangedFramePipeline(frameEvents, cases, { includeDisplayAnchor: Boolean(viz) });
      const cameraDisplay = frame => {
        const submission = scheduler.findPresentedSubmission(schedulerEvents, frame);
        return submission.status === 'matched-renderer-submission'
          ? viz.summarizeSubmittedVizDisplay(vizEvents, submission) : { status: submission.status };
      };
      result.changedFramePipeline = summarizePipeline(result.cases);
      if (viz) {
        for (const frame of result.changedFramePipeline.cases) frame.vizDisplay = cameraDisplay(frame);
        if (respawnTrial) {
          const presentation = summarizeOrbitPresentation(events, [respawnTrial]).cases[0];
          const frame = summarizePipeline([presentation]).cases[0];
          result.respawn = { presentation, changedFramePipeline: frame, vizDisplay: cameraDisplay(frame) };
        }
      }
      if (queue) result.changedFrameWebglQueue = queue.summarizeChangedFrameWebglQueue(
        queueEvents, events.filter(row => row.name.startsWith('orbit:')), trials, { instrumented: frameGpuObserved });
    }
    if (inputLatency) {
      const marks = events.filter(row => row.name.startsWith('orbit:'));
      result.inputLatency = input.summarizeInputTrace(inputs, trials, captures);
      result.inputWorkload = workload.summarizeInputWorkload(work.concat(marks), trials, captures);
    }
    if (visual) {
      const cases = result.inputLatency.cases.map(inputCase => {
        const { label, stages, firstMoveMark, visualState } = inputCase;
        if (visualState?.status !== 'matched-visual-state-handoff')
          return { label, status: visualState?.status ?? inputCase.status, callback: { status: 'unattributed' } };
        const nativeStartUs = stages[0].startUs;
        const native = unique(inputs.filter(e => e.name === 'InputLatency::TouchMove' && e.originalUs === nativeStartUs && e.ts === nativeStartUs));
        const mark = unique(events.filter(e => e.name === firstMoveMark));
        if (!native || !mark) return { label, status: 'missing-endpoint', callback: { status: 'unattributed' } };
        const attribution = visual.summarizeVisualState(visualEvents, { rendererPid: mark.pid, browserPid: native.pid,
          nativeStartUs, browserMainUs: stages[0].endUs, domUs: mark.ts });
        return { label, ...attribution };
      });
      result.visualStateAudit = { cases };
      if (scheduler) {
        const mojoFlows = visualEvents.filter(e => e.name === 'Send mojo message');
        const schedulerCases = cases.map(visualState => {
          const { label, callback } = visualState;
          const trial = trials.find(t => t.label === label);
          const mark = trial && unique(events.filter(e => e.name === trial.firstMoveMark));
          if (!mark || visualState.status !== 'matched-renderer-reply-flow' || !callback)
            return { label, status: 'missing-releasing-draw', visualStateStatus: visualState.status };
          const window = scheduler.summarizeDrawScheduler(schedulerEvents, { rendererPid: mark.pid, callback, visualState });
          const ackTransport = ack.summarizeDrawAck(ackEvents, mojoFlows, window);
          const receipt = { label, ...window, ackTransport };
          if (viz) {
            const prior = window.queue?.previousFrame;
            const linked = ackTransport.status === 'matched-ack-message-flow' && ackTransport.sentDuringDisplayDraw &&
              Number.isFinite(ackTransport.previousVizReceiveToSendMs) && prior?.vizReceiveTid === ackTransport.senderTid;
            receipt.vizDisplay = linked ? viz.summarizeVizDisplay(vizEvents, { pid: prior.vizReceivePid, tid: prior.vizReceiveTid,
              receiveUs: prior.vizReceiveUs, drawUs: ackTransport.displayDrawStartUs, ackSendUs: ackTransport.sendUs })
              : { status: 'no-identified-ack-display-draw' };
          }
          return receipt;
        });
        result.drawScheduler = { cases: schedulerCases };
      }
    }
    return result;
  } };
}
