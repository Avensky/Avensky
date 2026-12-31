// Chromium EventLatency tracks carry contiguous monotonic-time slices. The same
// local track ID is reused for later fingers and gestures. Scope it to the
// thread, the specific TOUCH_MOVED interval, and the actual DOM dispatch.
export const INPUT_TRACE_CATEGORIES = 'input,latencyInfo,toplevel';
const emulatedForward = 'RenderWidgetHostInputEventRouter::ForwardEmulatedTouchEvent';
const syntheticRun = 'SyntheticGestureController::running';
const syntheticDispatch = 'SyntheticGestureTarget::DispatchInputEventToPlatform';
// Chromium's stable IPC hash is the first four bytes of the SHA-256 of
// blink::mojom::WidgetCompositor::VisualStateRequest, in network byte order.
const visualStateHash = 0x6c46dbc2;

const stageNames = [
  'GenerationToBrowserMain',
  'BrowserMainToRendererCompositor',
  'RendererCompositorQueueingDelay',
  'RendererCompositorProcessing',
  'RendererCompositorToMain',
  'RendererMainProcessing',
];
const stages = new Set(stageNames);
const byThread = row => row.pid + ':' + row.tid;
const ms = microseconds => Math.round(microseconds) / 1000;
const contains = (range, ts) => range.ts <= ts && ts <= range.end;
const unique = rows => rows.length === 1 ? rows[0] : undefined;

export function retainInputEvent(e) {
  const { name, ph, ts, pid, tid } = e;
  if (!Number.isFinite(ts)) return null;
  const base = { name, ph, ts, pid, tid };
  if (e.cat?.includes('blink.user_timing') && (ph === 'I' || ph === 'R') && /^orbit:[^:]+:pointermove:\d+$/.test(name)) return base;
  if (name === 'EventDispatch' && ph === 'X' && e.args?.data?.type === 'pointermove' && Number.isFinite(e.dur)) {
    return { ...base, end: ts + e.dur };
  }
  if (name === syntheticRun && (ph === 'b' || ph === 'S')) return base;
  if (name === syntheticDispatch && ph === 'X') return base;
  if (ph === 'X' && Number.isFinite(e.dur)) {
    const info = e.args?.chrome_mojo_event_info;
    if ((name === 'Receive mojo message' || name === 'Receive mojo reply') &&
        info?.mojo_interface_tag === 'blink.mojom.WidgetCompositor' && info.ipc_hash === visualStateHash) {
      return { ...base, end: ts + e.dur };
    }
    if (name === emulatedForward) return { ...base, end: ts + e.dur };
    if (e.args?.src_func === 'VisualStateRequest' &&
        e.args.src_file === 'third_party/blink/renderer/platform/widget/compositing/widget_compositor.cc') {
      return { ...base, name: 'VisualStateRequest task', end: ts + e.dur };
    }
  }
  if (name === 'InputLatency::TouchMove' && ph === 'b') {
    const info = e.args?.chrome_latency_info;
    const original = unique((info?.component_info ?? []).filter(c => c.component_type === 'COMPONENT_INPUT_EVENT_LATENCY_ORIGINAL'));
    return { ...base, originalUs: original?.time_us ?? null, coalesced: info?.is_coalesced ?? null };
  }
  if ((name !== 'EventLatency' && !stages.has(name)) || (ph !== 'b' && ph !== 'e')) return null;
  const id = e.id2?.local ?? e.id2?.global ?? e.id;
  if (id == null || (typeof id === 'number' && !Number.isSafeInteger(id))) return null;
  return { ...base, track: JSON.stringify([pid, tid, e.scope ?? '', e.id2?.local != null ? 'local' : 'global', id]),
    ...(name === 'EventLatency' && ph === 'b' ? { eventType: e.args?.event_latency?.event_type ?? null } : {}) };
}

function pairSlices(events) {
  const pending = new Map(), ranges = [];
  for (const e of events.filter(e => e.track).sort((a, b) => a.ts - b.ts)) {
    const key = e.track + '/' + e.name;
    if (e.ph === 'b') {
      if (!pending.has(key)) pending.set(key, []);
      pending.get(key).push(e);
    } else {
      const begin = pending.get(key)?.pop();
      if (begin) ranges.push({ ...begin, end: e.ts });
    }
  }
  return ranges;
}

// Match the named compositor IPC and the reply that actually forwarded this
// emulated touch. The receiving widget and replying browser may be separate
// processes. A shared method hash alone cannot distinguish concurrent calls.
function visualStateHandoff(events, native, mark, browserMain) {
  const forward = unique(events.filter(e => e.name === emulatedForward && byThread(e) === byThread(native) && contains(e, browserMain)));
  if (!forward) return { status: 'no-unique-emulated-forward' };
  const evidence = { forwardToDomMs: ms(mark.ts - forward.ts) };
  const reply = unique(events.filter(e => e.name === 'Receive mojo reply' && byThread(e) === byThread(forward) &&
    e.ts >= native.ts && contains(e, forward.ts) && contains(e, browserMain)));
  if (!reply) return { ...evidence, status: 'no-enclosing-visual-state-reply' };
  const request = unique(events.filter(e => e.name === 'Receive mojo message' && e.pid === mark.pid &&
    native.ts <= e.ts && e.ts <= reply.ts));
  if (!request) return { ...evidence, status: 'no-unique-visual-state-request' };
  const task = unique(events.filter(e => e.name === 'VisualStateRequest task' && e.pid === request.pid &&
    e.ts >= request.ts && e.ts <= reply.ts));
  return { ...evidence, status: 'matched-visual-state-handoff', methodHash: visualStateHash,
    originToRequestMs: ms(request.ts - native.ts), requestToReplyMs: ms(reply.ts - request.ts),
    replyToForwardMs: ms(forward.ts - reply.ts), requestToNamedTaskMs: task ? ms(task.ts - request.ts) : null };
}

export function summarizeInputTrace(events, trials) {
  const ranges = pairSlices(events);
  const moves = ranges.filter(r => r.name === 'EventLatency' && r.eventType === 'TOUCH_MOVED');
  const originals = events.filter(e => e.name === 'InputLatency::TouchMove');
  const dispatches = events.filter(e => e.name === 'EventDispatch');
  const cases = trials.map(trial => {
    const entry = { label: trial.label, firstMoveMark: trial.firstMoveMark ?? null };
    if (!trial.firstMoveMark || !Number.isFinite(trial.moveDispatchDelayMs)) return { ...entry, status: 'no-delivered-move' };
    const mark = unique(events.filter(e => e.name === trial.firstMoveMark));
    if (!mark) return { ...entry, status: 'missing-or-ambiguous-pointer-marker' };
    const dispatch = unique(dispatches.filter(e => byThread(e) === byThread(mark) && contains(e, mark.ts)));
    if (!dispatch) return { ...entry, status: 'no-unique-pointer-dispatch' };
    // DOMHighResTimeStamp has reduced precision. Never choose the closest
    // neighboring event. Require a unique embedded native input timestamp,
    // same-thread DOM dispatch and enclosing typed event on the same renderer.
    // The EventLatency virtual track may live on the compositor thread, even
    // though the enclosed pointer listener runs on the renderer main thread.
    const expected = mark.ts - trial.moveDispatchDelayMs * 1000;
    const move = unique(moves.filter(e => e.pid === mark.pid && contains(e, dispatch.ts) &&
      contains(e, mark.ts) && Math.abs(e.ts - expected) <= 1000));
    if (!move) return { ...entry, status: 'no-unique-native-touch-move' };
    // Chromium also emits this browser-side latency record for the touch.
    // Its native origin is an exact clock value. The potentially 64-bit
    // trace_id in CDP's JSON cannot serve as a lossless join key.
    const native = unique(originals.filter(e => e.ts === move.ts && e.originalUs === move.ts));
    if (!native || native.coalesced !== false) return { ...entry, status: 'missing-or-coalesced-native-touch' };
    const rows = ranges.filter(r => r.track === move.track && stages.has(r.name) && r.ts >= move.ts && r.end <= move.end);
    let cursor = move.ts;
    const measured = [];
    for (const name of stageNames) {
      const row = unique(rows.filter(r => r.name === name));
      const main = name === 'RendererMainProcessing';
      if (!row || row.ts !== cursor || (main && (!contains(row, dispatch.ts) || !contains(row, mark.ts)))) {
        return { ...entry, status: 'incomplete-or-ambiguous-input-stages' };
      }
      const end = main ? mark.ts : row.end;
      measured.push({ name: main ? 'RendererMainToDomMarker' : name,
        startUs: row.ts, endUs: end, durationMs: ms(end - row.ts) });
      cursor = end;
    }
    return { ...entry, status: 'matched-input-stages', stages: measured,
      generationToDomMs: ms(mark.ts - move.ts), domClockResidualMs: ms(move.ts - expected),
      dispatchStartToMarkerMs: ms(mark.ts - dispatch.ts),
      browserMainToDomMs: ms(mark.ts - measured[0].endUs),
      visualState: visualStateHandoff(events, native, mark, measured[0].endUs) };
  });
  return { clock: 'Chromium monotonic microseconds; durations are milliseconds',
    measurement: 'Native TOUCH_MOVED stages up to the pointermove capture listener. The first stage begins at Chromium’s generated event timestamp.',
    // Counts include all touch actions while tracing, including legacy recovery checks.
    routes: { emulatedForwards: events.filter(e => e.name === emulatedForward).length,
      syntheticGestureRuns: events.filter(e => e.name === syntheticRun).length,
      syntheticPlatformDispatches: events.filter(e => e.name === syntheticDispatch).length },
    nativeTouchMoves: moves.length, cases };
}
