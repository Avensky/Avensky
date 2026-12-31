// Both processes run on one machine. Each evaluate round trip bounds the
// difference between their monotonic performance clocks without assuming
// symmetric IPC delay. A full millisecond covers document clock quantization.
const clockToleranceMs = 1;

export async function sampleHarborHostClock(page) {
  const samples = [];
  for (let index = 0; index < 4; ++index) {
    const before = performance.now();
    const reading = await page.evaluate(() => ({ now: performance.now(), origin: performance.timeOrigin }));
    const after = performance.now();
    samples.push({ before, ...reading, after });
  }
  return samples;
}

function validSamples(samples) {
  return Array.isArray(samples) && samples.length > 0 && samples.every((s, i) =>
    s && [s.before, s.now, s.origin, s.after].every(Number.isFinite) &&
    s.after >= s.before && (i === 0 || samples[i - 1].after <= s.before));
}

function clockRange(pre, post) {
  if (!validSamples(pre) || !validSamples(post) || pre.at(-1).after > post[0].before)
    return { status: 'invalid-calibration' };
  const samples = [...pre, ...post];
  if (!samples.every(s => s.origin === pre[0].origin))
    return { status: 'document-changed' };
  // Retain all offsets consistent with every observation. This assumes a
  // constant clock offset during the bounded run on the shared local host.
  const minOffsetMs = Math.max(...samples.map(s => s.now - s.after)) - clockToleranceMs;
  const maxOffsetMs = Math.min(...samples.map(s => s.now - s.before)) + clockToleranceMs;
  if (minOffsetMs > maxOffsetMs) return { status: 'inconsistent-clocks', minOffsetMs, maxOffsetMs };
  return { status: 'bounded', minOffsetMs, maxOffsetMs, widthMs: maxOffsetMs - minOffsetMs,
    shortestPreMs: Math.min(...pre.map(s => s.after - s.before)),
    shortestPostMs: Math.min(...post.map(s => s.after - s.before)) };
}

export function summarizeHarborHostClock(pre, post, trials, captures, presentations) {
  const calibration = clockRange(pre, post);
  function elapsed(pageEnd, hostStart) {
    if (calibration.status !== 'bounded' || !Number.isFinite(pageEnd) || !Number.isFinite(hostStart) ||
        hostStart < pre.at(-1).after || hostStart > post[0].before ||
        pageEnd + clockToleranceMs < pre.at(-1).now || pageEnd > post.at(-1).now + clockToleranceMs) return null;
    // The page timestamp at the host send may be anywhere inside this offset
    // interval. Clamp its sub-millisecond overlap with zero for causal events.
    // The DOM mark used to reconstruct the page end is independently coarsened.
    const earliest = pageEnd - hostStart - calibration.maxOffsetMs - clockToleranceMs;
    const latest = pageEnd - hostStart - calibration.minOffsetMs + clockToleranceMs;
    if (latest < 0) return null;
    return { minMs: Math.max(0, earliest), maxMs: latest };
  }
  const cases = trials.map(t => {
    const c = captures.filter(row => row.label === t.label), p = presentations.filter(row => row.label === t.label);
    const missing = { label: t.label, status: 'unmatched-presentation' };
    if (c.length !== 1 || p.length !== 1 || t.status !== 'responded' || p[0].status !== 'matched-browser-frame' ||
        !t.firstMoveMark || p[0].firstMoveMark !== t.firstMoveMark || !t.firstChangedFrameMark ||
        p[0].firstChangedFrameMark !== t.firstChangedFrameMark || !Number.isFinite(t.firstMoveAt) ||
        !Number.isFinite(p[0].moveToBrowserPresentationMs) || p[0].moveToBrowserPresentationMs < 0) return missing;
    const capture = c[0], end = t.firstMoveAt + p[0].moveToBrowserPresentationMs;
    const hostMove = capture.hostSentAtMs?.touchMove;
    const hostMoveToPresentation = elapsed(end, hostMove);
    const pageElapsed = stamp => Number.isFinite(stamp) && stamp <= end ? end - stamp : null;
    return { label: t.label, status: hostMoveToPresentation ? 'bounded' : 'unbounded-host-send',
      browserFrameId: p[0].frameId, hostMoveToPresentation, hostMoveToDom: elapsed(t.firstMoveAt, hostMove),
      hostContactToPresentation: elapsed(end, capture.hostSentAtMs?.touchStart),
      impactToPresentationMs: pageElapsed(capture.impactAt), readyRenderToPresentationMs: pageElapsed(capture.readyFrame?.at) };
  });
  return { method: 'Before/after page samples bound a constant host-to-document monotonic offset. First move is a page performance mark. Its traced presentation interval places feedback on the same document clock. Each range covers clock calibration uncertainty. Contact is the host touchStart command.',
    clockToleranceMs, pre, post, calibration, cases };
}
