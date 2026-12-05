// Follow Chromium's client -> GPU-service flow. A ring-buffer offset alone is
// reused by other contexts and on wrap, so it cannot identify a submission.
export function retainChangedFrameQueueEvent(e) {
  const { name, ph, ts, dur, pid, tid } = e;
  if (!e.cat?.split(',').includes('gpu') || !Number.isFinite(ts)) return null;
  const base = { name, ph, ts, pid, tid };
  if (name === 'GpuChannel::Flush' && (ph === 's' || ph === 'f')) {
    const local = e.id2?.local, global = e.id2?.global, id = local ?? global ?? e.id;
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) return null;
    return { ...base, flow: JSON.stringify([e.cat, e.scope ?? '', local != null ? ['local', pid] :
      global != null ? 'global' : 'legacy', id]) };
  }
  if (ph !== 'X' || !Number.isFinite(dur) || dur <= 0) return null;
  if (name === 'GLContextEGL::MakeCurrent') return { ...base, dur, tdur: e.tdur };
  if (name === 'CommandBuffer::Flush') return { ...base, dur };
  const offset = e.args?.put_offset;
  if (!Number.isSafeInteger(offset) || offset < 0) return null;
  if (name === 'CommandBufferProxyImpl::Flush') return { ...base, dur, offset };
  if (name === 'CommandBufferService:PutChanged' && typeof e.args?.handler === 'string') {
    return { ...base, dur, offset, handler: e.args.handler };
  }
  return null;
}

const sameThread = (a, b) => a.pid === b.pid && a.tid === b.tid;
const contains = (span, event) => sameThread(span, event) && span.ts <= event.ts &&
  event.ts < span.ts + span.dur && event.ts + (event.dur ?? 0) <= span.ts + span.dur;
const ms = us => Math.round(us) / 1000;
function only(items) { return items.length === 1 ? items[0] : null; }
function group(items, key) {
  const groups = new Map();
  for (const item of items) {
    const value = item[key];
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(item);
  }
  return groups;
}

// Clip switching on the verified destination thread to the first observed
// client's wait. tdur on a clipped span is an upper bound for its CPU time.
function contextSwitchCoverage(events, start, finish) {
  const onThread = events.filter(row => sameThread(row, finish));
  if (!onThread.length) return { status: 'no-make-current-events-on-service-thread' };
  const overlaps = onThread.filter(row => row.ts < finish.ts && row.ts + row.dur > start.ts).sort((a, b) => a.ts - b.ts);
  let covered = 0, longest = 0, last = start.ts, cpuUpper = 0;
  for (const row of overlaps) {
    const a = Math.max(row.ts, start.ts), b = Math.min(row.ts + row.dur, finish.ts);
    covered += Math.max(0, b - Math.max(last, a));
    longest = Math.max(longest, b - a);
    last = Math.max(last, b);
    cpuUpper += Number.isFinite(row.tdur) && row.tdur >= 0 ? row.tdur : NaN;
  }
  return { status: 'observed-service-thread', spans: overlaps.length, unionMs: ms(covered),
    longestOverlapMs: ms(longest), threadCpuUpperMs: Number.isFinite(cpuUpper) ? ms(cpuUpper) : null };
}

// Native start/return pairs are present only in the dedicated frame audit.
function earlierRenderWindows(byMark, begin) {
  const target = /^(.+:frame:)(\d+)$/.exec(begin.name);
  const windows = [];
  if (!target) return windows;
  for (const [name, entries] of byMark) {
    const scene = /^(.+:frame:)(\d+)$/.exec(name);
    if (!scene || scene[1] !== target[1] || Number(scene[2]) >= Number(target[2])) continue;
    const from = only(entries), to = only(byMark.get(name + ':return') ?? []);
    if (from && to && sameThread(from, begin) && sameThread(to, begin) && from.ts < to.ts && to.ts <= begin.ts)
      windows.push({ ...from, dur: to.ts - from.ts });
  }
  return windows;
}

function priorWork(begin, first, finishes, windows, resolveFinish) {
  const byScene = new Map();
  let earlierClientBatches = 0, earlierSceneBatches = 0, latest = null;
  for (const finish of finishes) {
    if (!sameThread(finish, first.finish) || finish.ts < first.start.ts || finish.ts >= first.finish.ts) continue;
    const prior = resolveFinish(finish);
    if (!prior || !sameThread(prior.start, begin) || prior.start.ts >= begin.ts ||
        prior.command.handler !== first.command.handler) continue;
    earlierClientBatches++;
    latest = latest === null ? finish.ts : Math.max(latest, finish.ts);
    const scene = only(windows.filter(window => contains(window, prior.submit)));
    if (scene) {
      earlierSceneBatches++;
      byScene.set(scene.name, 1 + (byScene.get(scene.name) ?? 0));
    }
  }
  return { earlierClientBatches, observedEarlierSceneWindows: windows.length,
    earlierSceneBatches: windows.length ? earlierSceneBatches : null,
    distinctEarlierSceneRenders: windows.length ? byScene.size : null,
    batchesByEarlierScene: Object.fromEntries(byScene),
    latestReceiptAfterRenderMarkMs: latest === null ? null : ms(latest - begin.ts),
    latestReceiptBeforeChangedReceiptMs: latest === null ? null : ms(first.finish.ts - latest) };
}

export function summarizeChangedFrameWebglQueue(rows, marks, trials, { instrumented = false } = {}) {
  const byMark = group(marks, 'name');
  const producers = rows.filter(row => row.name === 'CommandBufferProxyImpl::Flush');
  const serviceSpans = rows.filter(row => row.name === 'CommandBuffer::Flush');
  const serviceCommands = group(rows.filter(row => row.name === 'CommandBufferService:PutChanged'), 'offset');
  const flows = rows.filter(row => row.name === 'GpuChannel::Flush');
  const contextSwitches = rows.filter(row => row.name === 'GLContextEGL::MakeCurrent');
  const starts = flows.filter(row => row.ph === 's');
  const byFlow = group(flows, 'flow');
  const finishes = flows.filter(row => row.ph === 'f');
  // Reuse identical provenance checks for commands issued inside the changed
  // callback and for earlier commands arriving on the same service thread.
  function resolveFromStart(start) {
    const endpoints = byFlow.get(start.flow);
    const finish = endpoints.length === 2 && only(endpoints.filter(row => row.ph === 'f'));
    if (!finish || finish.ts < start.ts) return null;
    const submit = only(producers.filter(row => contains(row, start)));
    if (!submit || only(starts.filter(row => contains(submit, row))) !== start) return null;
    const batch = only(serviceSpans.filter(row => contains(row, finish)));
    if (!batch) return null;
    const command = only((serviceCommands.get(submit.offset) ?? []).filter(row => contains(batch, row) && row.ts >= finish.ts));
    return command?.handler.startsWith('.WebGL-') ? { start, finish, submit, command } : null;
  }
  function resolveFromFinish(finish) {
    const start = only(byFlow.get(finish.flow).filter(row => row.ph === 's'));
    return start ? resolveFromStart(start) : null;
  }
  const cases = trials.map(trial => {
    const frameMark = trial.firstChangedFrameMark;
    const base = { label: trial.label, frameMark, batches: [] };
    // Fence creation, timer queries and a deliberate synchronous readback can
    // all generate interleaved command flushes inside an observed scene.
    if (instrumented) return { ...base, status: 'instrumented-window' };
    if (!frameMark) return { ...base, status: 'no-changed-frame' };
    const begin = only(byMark.get(frameMark) ?? []), end = only(byMark.get(frameMark + ':return') ?? []);
    if (!begin || !end || !sameThread(begin, end) || end.ts <= begin.ts) return { ...base, status: 'missing-unique-render-window' };
    const window = { ...begin, dur: end.ts - begin.ts };
    const emitted = producers.filter(row => contains(window, row));
    const handlers = new Set();
    let first;
    for (const submit of emitted) {
      const start = only(starts.filter(row => contains(submit, row)));
      const batch = start && resolveFromStart(start);
      if (!batch || batch.submit !== submit) continue;
      const { finish, command } = batch;
      handlers.add(command.handler);
      if (!first || start.ts < first.start.ts) first = batch;
      base.batches.push({ putOffset: submit.offset, issuedAfterRenderMarkMs: ms(start.ts - begin.ts),
        serviceAfterRenderMarkMs: ms(command.ts - begin.ts), clientToServiceFlowMs: ms(finish.ts - start.ts),
        serviceDecodeSpanMs: ms(command.dur) });
    }
    const result = { ...base, rendererFlushes: emitted.length, verifiedWebglBatches: base.batches.length,
      distinctWebglHandlers: handlers.size };
    if (handlers.size > 1) return { ...result, status: 'ambiguous-webgl-context', batches: [] };
    if (!base.batches.length) return { ...result, status: 'no-verified-webgl-batch' };
    base.batches.sort((a, b) => a.issuedAfterRenderMarkMs - b.issuedAfterRenderMarkMs);
    return { ...result, firstBatchMakeCurrent: contextSwitchCoverage(contextSwitches, first.start, first.finish),
      firstBatchPriorWork: priorWork(begin, first, finishes, earlierRenderWindows(byMark, begin), resolveFromFinish),
      status: base.batches.length === emitted.length ? 'matched' : 'partially-matched' };
  });
  return { measurement: 'Renderer flush inside the changed scene callback to GPU-service receipt on the same flow, checked against the WebGL decoder and command-buffer offset. Earlier batch counts cover verified same-handler receipts during the first verified changed batch’s client-to-service wait. Scene attribution requires a unique earlier native start/return pair in the same gesture. Counts are lower bounds. Each duration covers that batch only. Graphics execution and compositor presentation can follow service receipt.', cases };
}
