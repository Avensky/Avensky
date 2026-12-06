// Times here are Chromium trace clocks. A synchronous GL call can wait for
// previously submitted work; a recorded span measures the call, not the cost
// of copying pixels or time spent executing on the GPU.
const graphics = 'Graphics.Pipeline';
const swapCall = 'SkiaOutputSurfaceImplOnGpu::SwapBuffers';
const reads = new Set(['TraceGLAPI::glReadPixels']);
const robustReads = new Set(['TraceGLAPI::glReadPixelsRobustANGLE']);
// Older Chromium bindings used the TraceGLAPI prefix for EGL as well.
const eglSwaps = new Set(['TraceEGLAPI::eglSwapBuffers', 'TraceEGLAPI::eglSwapBuffersWithDamageKHR',
  'TraceGLAPI::eglSwapBuffers', 'TraceGLAPI::eglSwapBuffersWithDamageKHR']);
const trackedCalls = new Set([...reads, ...robustReads, ...eglSwaps]);
const sentinels = new Set(['TraceGLAPI::glFinish', 'TraceGLAPI::glFlush']);
const postStep = 'STEP_BUFFER_SWAP_POST_SUBMIT', finishStep = 'STEP_FINISH_BUFFER_SWAP';
const step = e => e.args?.chrome_graphics_pipeline?.step;
const end = e => e.ts + e.dur;
const ms = us => us / 1000;
const count = n => Number.isSafeInteger(n) && n >= 0;
const span = e => e.ph === 'X' && count(e.ts) && count(e.dur) && Number.isSafeInteger(end(e));
const contains = (outer, inner) => outer.ts <= inner.ts && inner.ts < end(outer) && end(inner) <= end(outer);
const overlap = (e, from, to) => Math.max(0, Math.min(end(e), to) - Math.max(e.ts, from));

export function retainHarborPresentEvent(e) {
  if (e?.name === graphics) return ['s', 't', 'f'].includes(e.ph) || (e.ph === 'X' && [postStep, finishStep].includes(step(e)));
  if (e?.name === swapCall) return e.ph === 'X';
  return (trackedCalls.has(e?.name) || sentinels.has(e?.name)) && (e.cat ?? '').split(',').includes('gpu');
}

function describe(e) {
  return { startUs: e.ts, returnUs: end(e), wallMs: ms(e.dur),
    threadCpuMs: count(e.tdur) && e.tdur <= e.dur ? ms(e.tdur) : null };
}

// Calculate the union before reporting coverage. Overlapping or duplicated
// synchronous readback spans cannot independently identify additive CPU time.
function coverage(calls, from, to) {
  let right = from, occupied = 0, cpu = 0, completeCpu = true, overlaps = false;
  for (const e of calls) {
    const lo = Math.max(e.ts, from), hi = Math.min(end(e), to);
    if (hi <= lo) continue;
    if (lo < right) overlaps = true;
    occupied += Math.max(0, hi - Math.max(lo, right));
    right = Math.max(hi, right);
    if (lo === e.ts && hi === end(e) && count(e.tdur) && e.tdur <= e.dur) cpu += e.tdur;
    else completeCpu = false;
  }
  return { observedWallMs: calls.length ? ms(occupied) : null, overlappingSpans: overlaps,
    threadCpuMs: calls.length && occupied && !overlaps && completeCpu ? ms(cpu) : null };
}

export function summarizeHarborPresentGl(events, matchedSwap, feedbackUs) {
  const unknown = reason => ({ status: 'unresolved-present', reason });
  if (matchedSwap?.status !== 'matched-swap' || !count(matchedSwap.gpu?.pid) || !count(matchedSwap.gpu?.tid))
    return unknown('Missing previously matched display swap and GPU thread');
  const { gpu, postUs, finishUs, swapCallUs } = matchedSwap;
  if (![postUs, finishUs, swapCallUs, feedbackUs].every(count) || swapCallUs > postUs || postUs > finishUs || postUs > feedbackUs)
    return unknown('Missing or inconsistent post, finish, swap or feedback time');
  const native = events.filter(e => e?.pid === gpu.pid && e.tid === gpu.tid && retainHarborPresentEvent(e));
  // The existing swap resolver verifies the explicit typed flow between these
  // two anchors. Re-select exactly those spans on its proven GPU thread.
  const typed = (name, ts) => native.filter(e => span(e) && e.name === graphics && step(e) === name && e.ts === ts);
  const posts = typed(postStep, postUs), finishes = typed(finishStep, finishUs);
  if (posts.length !== 1 || finishes.length !== 1) return unknown('Ambiguous typed post or finish anchor');
  const post = posts[0];
  const wrappers = native.filter(e => e.name === swapCall && span(e));
  const owners = wrappers.filter(e => contains(e, post));
  if (owners.length !== 1 || owners[0].ts !== swapCallUs) return unknown('Ambiguous enclosing GPU swap call');
  const wrapper = owners[0], last = Math.max(finishUs, feedbackUs);
  const hints = native.filter(e => sentinels.has(e.name) && span(e)).length;
  const hasProbes = hints > 0 || native.some(e => trackedCalls.has(e.name) && span(e));
  const accepted = [];
  const summarize = (names, family) => {
    const probes = native.filter(e => names.has(e.name));
    const target = probes.filter(e => span(e) &&
      (overlap(e, postUs, last) > 0 || (e.dur === 0 && e.ts >= postUs && e.ts < last)));
    const owned = [], outside = [], ambiguous = [];
    for (const call of target) {
      if (end(call) <= wrapper.ts && call.ts < wrapper.ts || call.ts >= end(wrapper)) { outside.push(call); continue; }
      const candidates = wrappers.filter(e => contains(e, call));
      if (candidates.length !== 1 || candidates[0] !== wrapper || call.ts < postUs) { ambiguous.push(call); continue; }
      owned.push(call);
    }
    owned.sort((a, b) => a.ts - b.ts);
    accepted.push(...owned);
    const toFinish = coverage(owned, postUs, finishUs), toFeedback = coverage(owned, postUs, feedbackUs);
    const incomplete = probes.filter(e => !span(e)).length;
    const longest = owned.reduce((best, e) => !best || overlap(e, postUs, last) > overlap(best, postUs, last) ? e : best, null);
    let status = owned.length ? 'observed-' + family + '-in-swap' : 'no-observed-' + family + '-in-swap';
    if (!hasProbes) status = 'no-native-gl-probe-evidence';
    if (ambiguous.length || incomplete || toFinish.overlappingSpans || toFeedback.overlappingSpans)
      status = 'ambiguous-' + family + '-coverage';
    return { status, sameThreadRecordedSpans: probes.filter(span).length,
      incompleteEventsOnThread: incomplete, callsInSwapOverlappingWindow: owned.length,
      outsideSwapOverlappingWindow: outside.length, ambiguousOwnership: ambiguous.length, toFinish, toFeedback,
      longestCall: longest ? { name: longest.name, ...describe(longest) } : null };
  };
  const readback = summarize(reads, 'readback'), robustReadback = summarize(robustReads, 'robust-readback');
  const eglSwap = summarize(eglSwaps, 'egl-swap');
  // EGL and GL spans may nest. These union totals describe observed call time
  // across all three families without assigning overlapping time to either.
  accepted.sort((a, b) => a.ts - b.ts);
  return { status: 'matched-present', postToFinishMs: ms(finishUs - postUs), postToFeedbackMs: ms(feedbackUs - postUs),
    postSpan: describe(post), swapCall: describe(wrapper), finishMinusFeedbackMs: ms(finishUs - feedbackUs),
    postToFinishInsideSwapMs: ms(overlap(wrapper, postUs, finishUs)),
    afterSwapReturnToFinishMs: ms(Math.max(0, finishUs - end(wrapper))),
    sameThreadFlushOrFinishSpans: hints, readback, robustReadback, eglSwap,
    observedNativeCallUnion: { toFinish: coverage(accepted, postUs, finishUs), toFeedback: coverage(accepted, postUs, feedbackUs) } };
}
