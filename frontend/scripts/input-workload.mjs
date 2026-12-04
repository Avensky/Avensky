// Orbit pointer marks and named Chromium events use the trace monotonic clock in
// microseconds. Performance API readings use milliseconds with browser precision.
export const WORKLOAD_TRACE_CATEGORIES = 'toplevel,cc,viz,gpu';

const task = ['ThreadControllerImpl::RunTask', 'RunTask'];
const callbacks = ['FireAnimationFrame', 'FunctionCall', 'TimerFire'];
const waits = ['ImplementationBase::WaitForCmd', 'CommandBufferHelper::Finish', 'CommandBufferProxyImpl::WaitForGetOffset'];
const gpuCommands = ['Scheduler::RunTask', 'GpuChannel::ExecuteDeferredRequest', 'CommandBuffer::Flush', 'CommandBufferStub::OnAsyncFlush'];
const compositorDraw = ['Display::DrawAndSwap', 'DirectRenderer::DrawFrame', 'ProxyImpl::ScheduledActionDraw'];
const keep = new Set([...task, ...callbacks, ...waits, ...gpuCommands, ...compositorDraw]);
const compositorNames = new Set(['Compositor', 'VizCompositorThread']);
const gpuNames = new Set(['Chrome_InProcGpuThread', 'CrGpuMain', 'GpuMain']);
const threadKey = e => e.pid + '/' + e.tid;
const ms = us => Math.round(us) / 1000;

// No URLs, function arguments, command contents, or event payloads leave CDP.
export function retainWorkloadEvent(e) {
  const { name, ph, pid, tid, ts, dur, tts, tdur } = e;
  if (ph === 'M' && name === 'thread_name' && typeof e.args?.name === 'string')
    return { name, ph, pid, tid, args: { name: e.args.name } };
  if (ph !== 'X' || !keep.has(name) || !Number.isFinite(ts) || !(Number.isFinite(dur) && dur > 0)) return null;
  return { name, ph, pid, tid, ts, dur, tts, tdur };
}

function unionDuration(spans) {
  let duration = 0, end = -Infinity;
  for (const [a, b] of spans.sort((left, right) => left[0] - right[0])) {
    duration += Math.max(0, b - Math.max(end, a));
    end = Math.max(end, b);
  }
  return duration;
}

function spanStats(events, from, until) {
  const wall = [], cpu = [], paired = [];
  let longest = 0;
  for (const e of events) {
    const finish = e.ts + e.dur;
    const a = Math.max(e.ts, from), b = Math.min(finish, until);
    if (!(a < b)) continue;
    wall.push([a, b]);
    longest = Math.max(longest, b - a);
    // A partial wall slice gives no information on where its CPU work fell.
    if (e.ts >= from && finish <= until && Number.isFinite(e.tts) && Number.isFinite(e.tdur) && e.tdur >= 0) {
      paired.push([a, b]);
      cpu.push([e.tts, e.tts + e.tdur]);
    }
  }
  return { count: wall.length, wallMs: ms(unionDuration(wall)), longestClippedMs: ms(longest),
    threadTimedWholeEvents: paired.length, pairedWholeWallMs: paired.length ? ms(unionDuration(paired)) : null,
    pairedWholeThreadCpuMs: paired.length ? ms(unionDuration(cpu)) : null };
}

function gameRenderStats(capture, marks, pointer, from) {
  if (!capture) return null;
  const intervals = [];
  let missing = 0;
  for (const frame of capture.frames) {
    const refs = marks.get(frame.mark);
    if (refs?.length !== 1 || threadKey(refs[0]) !== threadKey(pointer) ||
        !Number.isFinite(frame.at) || !Number.isFinite(frame.finishedAt) || frame.finishedAt < frame.at) {
      missing++;
      continue;
    }
    const start = refs[0].ts;
    const end = start + 1000 * (frame.finishedAt - frame.at);
    if (start < pointer.ts && from < end) intervals.push([Math.max(from, start), Math.min(end, pointer.ts)]);
  }
  return { capturedFrames: capture.frames.length, missingFrameClockPairs: missing, overlaps: intervals.length,
    observedWallMs: ms(unionDuration(intervals)) };
}

export function summarizeInputWorkload(events, trials, captures = []) {
  const names = new Map(), marks = new Map(), byThread = new Map();
  for (const e of events) {
    if (e.ph === 'M' && e.name === 'thread_name') names.set(threadKey(e), e.args.name);
    if ((e.ph === 'I' || e.ph === 'R') && e.name.startsWith('orbit:')) {
      if (!marks.has(e.name)) marks.set(e.name, []);
      marks.get(e.name).push(e);
    }
    if (e.ph === 'X' && keep.has(e.name)) {
      const key = threadKey(e);
      if (!byThread.has(key)) byThread.set(key, []);
      byThread.get(key).push(e);
    }
  }
  const cases = trials.map(trial => {
    const base = { label: trial.label };
    if (!trial.firstMoveMark || !Number.isFinite(trial.moveDispatchDelayMs) || trial.moveDispatchDelayMs < 0)
      return { ...base, status: 'no-measured-move-interval' };
    const hits = marks.get(trial.firstMoveMark);
    if (hits?.length !== 1) return { ...base, status: 'missing-or-ambiguous-move-mark' };
    const pointer = hits[0], rendererKey = threadKey(pointer);
    const until = pointer.ts, from = until - trial.moveDispatchDelayMs * 1000;
    const stats = (key, allow) => spanStats((byThread.get(key) ?? []).filter(e => allow.includes(e.name)), from, until);
    const observedTasks = key => (byThread.get(key) ?? []).some(e => task.includes(e.name));
    const renderer = { thread: rendererKey, name: names.get(rendererKey) ?? null, hasTaskEventsInTrace: observedTasks(rendererKey),
      tasks: stats(rendererKey, task), animationCallbacks: stats(rendererKey, ['FireAnimationFrame']),
      scriptCallbacks: stats(rendererKey, ['FunctionCall']), timerCallbacks: stats(rendererKey, ['TimerFire']),
      graphicsCommandWaits: stats(rendererKey, waits),
      sceneRenders: gameRenderStats(captures.find(capture => capture.label === trial.label), marks, pointer, from) };
    // These intervals have no observed task coverage. The thread may be asleep,
    // runnable but unscheduled, or executing work outside the enabled categories.
    renderer.outsideRecordedTasksMs = renderer.hasTaskEventsInTrace
      ? Math.max(0, ms(until - from - renderer.tasks.wallMs * 1000)) : null;
    const otherThreads = [];
    for (const [key, name] of names) {
      if (key === rendererKey) continue;
      const role = name === 'CrBrowserMain' ? 'browser' : gpuNames.has(name) ? 'gpu' : compositorNames.has(name) ? 'compositor' : null;
      if (role) otherThreads.push({ role, thread: key, name, hasTaskEventsInTrace: observedTasks(key), tasks: stats(key, task),
        ...(role === 'gpu' ? { gpuCommands: stats(key, gpuCommands) } : {}),
        ...(role === 'compositor' ? { draws: stats(key, compositorDraw) } : {}) });
    }
    return { ...base, status: 'measured', moveMark: pointer.name, windowMs: ms(until - from), renderer, otherThreads };
  });
  return { clock: 'Trace time at the first delivered move minus the page-measured event timestamp-to-mark interval. Boundaries inherit browser timestamp precision.',
    interpretation: 'Overlapping spans are unioned within each category and thread. Categories and threads can overlap. Task wall time may include blocking and scheduling. Thread CPU covers only fully contained stamped events. Scene render intervals cover CPU-side submission. GPU-process tasks can include work from other frames.',
    cases };
}
