import { once } from 'node:events';

const categories = 'blink.user_timing,devtools.timeline,toplevel,cc,viz,gpu,benchmark,renderer.scheduler,disabled-by-default-devtools.timeline.frame';
const gpuThreadNames = new Set(['Chrome_InProcGpuThread', 'CrGpuMain', 'GpuMain']);
const compositorThreadNames = new Set(['Compositor', 'VizCompositorThread']);
const knownEvents = new Set([
  'ThreadControllerImpl::RunTask', 'Scheduler::RunTask', 'GpuChannel::ExecuteDeferredRequest',
  'GLContextEGL::MakeCurrent', 'CommandBuffer::Flush', 'CommandBufferStub::OnAsyncFlush', 'WebGL',
  'RasterDecoderImpl::DoEndRasterCHROMIUM', 'SkiaOutputSurfaceImplOnGpu::SwapBuffers',
  'ProxyMain::BeginMainFrame', 'FireAnimationFrame', 'FunctionCall', 'TimerFire',
  'CommandBufferHelper::Finish', 'GLES2Implementation::GetProgramiv', 'GLES2Implementation::GetShaderiv',
  'DirectRenderer::DrawFrame', 'Display::DrawAndSwap',
]);

const threadKey = event => event.pid + '/' + event.tid;
const isTimingMark = event => (event.ph === 'I' || event.ph === 'R') && event.cat?.split(',').includes('blink.user_timing');
const isSpan = event => event.ph === 'X' && Number.isFinite(event.ts) && Number.isFinite(event.dur) && event.dur > 0;
const ms = microseconds => Math.round(microseconds) / 1000;

function mergeIntervals(intervals) {
  const merged = [];
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    const previous = merged.at(-1);
    if (previous && previous[1] >= start) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

const duration = intervals => intervals.reduce((total, [start, end]) => total + end - start, 0);

function summarizeThread(events, start, end) {
  const intervals = [], buckets = new Map();
  for (const event of events) {
    const from = Math.max(event.ts, start), to = Math.min(event.ts + event.dur, end);
    if (from >= to) continue;
    intervals.push([from, to]);
    if (!knownEvents.has(event.name)) continue;
    if (!buckets.has(event.name)) buckets.set(event.name, { wall: [], pairedWall: [], cpu: [], count: 0, timedCount: 0, longest: 0 });
    const bucket = buckets.get(event.name);
    bucket.count++;
    bucket.longest = Math.max(bucket.longest, to - from);
    bucket.wall.push([from, to]);
    // CPU work is uneven within a wall-time interval. Only pair CPU and
    // wall spans of fully contained events with the recorder's thread clock.
    if (from === event.ts && to === event.ts + event.dur && Number.isFinite(event.tts) &&
        Number.isFinite(event.tdur) && event.tdur >= 0) {
      bucket.timedCount++;
      bucket.pairedWall.push([from, to]);
      bucket.cpu.push([event.tts, event.tts + event.tdur]);
    }
  }
  const union = mergeIntervals(intervals);
  const named = Object.fromEntries([...buckets].map(([name, b]) => [name, {
    count: b.count, unionWallMs: ms(duration(mergeIntervals(b.wall))), maxClippedWallMs: ms(b.longest),
    wholeThreadTimedEvents: b.timedCount,
    wholeThreadTimedWallMs: b.timedCount ? ms(duration(mergeIntervals(b.pairedWall))) : null,
    wholeThreadCpuMs: b.timedCount ? ms(duration(mergeIntervals(b.cpu))) : null,
  }]));
  return { union, summary: { completeEventsOverlapping: intervals.length, recordedWallMs: ms(duration(union)), named } };
}

// Accept CDP ReportEvents data or a Chrome trace-event JSON object. Every
// duration is in Chromium's monotonic time domain, aligned by page marks.
export function summarizeRecoveryNativeTrace(trace, windows) {
  const events = Array.isArray(trace) ? trace : trace.traceEvents;
  if (!Array.isArray(events) || !Array.isArray(windows) || !windows.length) throw Error('Native trace needs events and marked windows.');
  const names = new Map(), marks = new Map();
  const requestedMarks = new Set(windows.flatMap(({ start, end }) => [start, end]));
  for (const event of events) {
    if (event.ph === 'M' && event.name === 'thread_name') names.set(threadKey(event), event.args.name);
    if (isTimingMark(event) && requestedMarks.has(event.name)) {
      if (marks.has(event.name)) throw Error('Duplicate native trace mark: ' + event.name);
      marks.set(event.name, event);
    }
  }
  for (const mark of requestedMarks) if (!marks.has(mark)) throw Error('Missing native trace mark: ' + mark);
  const rendererKeys = new Set([...marks.values()].map(threadKey));
  const threads = new Map();
  for (const [key, name] of names) {
    const role = rendererKeys.has(key) ? 'renderer' : gpuThreadNames.has(name) ? 'gpu' :
      compositorThreadNames.has(name) ? 'compositor' : null;
    if (role) threads.set(key, { name, role, events: [] });
  }
  for (const key of rendererKeys) if (!threads.has(key)) throw Error('Missing renderer thread metadata: ' + key);
  for (const event of events) if (isSpan(event)) threads.get(threadKey(event))?.events.push(event);

  return {
    clock: 'Milliseconds of traced wall time, clipped to performance marks. Overlapping complete events are unioned per thread. Named event spans can nest. CPU values use thread-clock intervals for fully contained stamped events. GPU-thread wall time includes blocking and scheduling and cannot identify a draw, shader or device execution time.',
    windows: windows.map(({ name, start, end }) => {
      const first = marks.get(start), last = marks.get(end), renderer = threadKey(first);
      if (renderer !== threadKey(last) || !(first.ts < last.ts)) throw Error('Invalid native trace boundaries: ' + name);
      const result = [], gpu = [], render = [];
      for (const [key, thread] of threads) {
        if (thread.role === 'renderer' && key !== renderer) continue;
        const { summary, union } = summarizeThread(thread.events, first.ts, last.ts);
        result.push({ thread: key, name: thread.name, role: thread.role, ...summary });
        if (thread.role === 'gpu') gpu.push(...union);
        if (thread.role === 'renderer') render.push(...union);
      }
      const gpuObserved = result.some(t => t.role === 'gpu');
      const gpuUnion = duration(mergeIntervals(gpu)), rendererUnion = duration(render);
      const combined = duration(mergeIntervals([...gpu, ...render]));
      return { name, start, end, windowMs: ms(last.ts - first.ts), gpuThreadObserved: gpuObserved,
        gpuRecordedWallMs: gpuObserved ? ms(gpuUnion) : null, rendererRecordedWallMs: ms(rendererUnion),
        gpuRecordedOutsideRendererMs: gpuObserved ? ms(combined - rendererUnion) : null, threads: result };
    }),
  };
}

export async function openRecoveryNativeTrace(page) {
  const cdp = await page.context().newCDPSession(page);
  const events = [];
  let recording = false, closed = false;
  // Avoid retaining large serialized event arguments and keep this trace
  // entirely in memory. Only compact window summaries leave the collector.
  function collect({ value }) {
    for (const event of value) {
      if (event.ph === 'M' && event.name === 'thread_name' || isTimingMark(event)) events.push(event);
      else if (isSpan(event)) {
        const { name, ph, pid, tid, ts, dur, tts, tdur } = event;
        events.push({ name, ph, pid, tid, ts, dur, tts, tdur });
      }
    }
  }
  async function finish() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const [result] = await Promise.all([
        once(cdp, 'Tracing.tracingComplete', { signal: controller.signal }),
        cdp.send('Tracing.end'),
      ]);
      if (result[0]?.dataLossOccurred) throw Error('Chromium reported data loss in the native recovery trace.');
    } finally {
      recording = false;
      controller.abort();
      clearTimeout(timer);
      cdp.off('Tracing.dataCollected', collect);
    }
  }
  return {
    async start() {
      if (closed || recording) throw Error('Native trace session is closed or recording.');
      events.length = 0;
      cdp.on('Tracing.dataCollected', collect);
      try {
        await cdp.send('Tracing.start', { categories, transferMode: 'ReportEvents' });
        recording = true;
      } catch (error) {
        cdp.off('Tracing.dataCollected', collect);
        throw error;
      }
    },
    async mark(label) {
      if (!recording) throw Error('Native trace is not recording.');
      await page.evaluate(name => { performance.mark(name); }, label);
    },
    async stop(windows) {
      if (!recording) throw Error('Native trace is not recording.');
      try {
        await finish();
        return summarizeRecoveryNativeTrace(events, windows);
      } finally { events.length = 0; }
    },
    async close() {
      if (closed) return;
      closed = true;
      try {
        if (recording) await finish();
      } finally {
        events.length = 0;
        await cdp.detach();
      }
    },
  };
}
