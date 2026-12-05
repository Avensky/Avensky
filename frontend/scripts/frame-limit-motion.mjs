import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { summarizeOrbitPresentation } from './orbit-presentation.mjs';
import { summarizeChangedFramePipeline } from './changed-frame-pipeline.mjs';

const settings = Object.freeze({ steps: 12, intervalMs: 250, dx: 96, holdMs: 1800, windowMs: 3000 });
const minTurn = Math.PI / 720; // A quarter degree of horizontal movement.
const turn = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const sameBody = (a, b) => a?.length === 3 && b?.length === 3 && Math.hypot(...a.map((v, i) => v - b[i])) < .01;

// CDP replies can depend on GPU work. Launch the moves on the host clock so
// a slow reply cannot deliberately reduce the input rate in only one arm.
async function drag(send, point, signal) {
  const { steps, intervalMs, dx, holdMs } = settings;
  const finger = x => [{ x, y: point.y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
  await send('touchStart', finger(point.x));
  const start = performance.now();
  try {
    const moves = await Promise.allSettled(Array.from({ length: steps }, async (_, i) => {
      const scheduledMs = i * intervalMs, x = point.x + dx * (i + 1) / steps;
      await delay(Math.max(0, start + scheduledMs - performance.now()), undefined, { signal });
      const sentMs = performance.now() - start;
      await send('touchMove', finger(x));
      return { x, scheduledMs, sentMs, ackMs: performance.now() - start };
    }));
    for (const move of moves) if (move.status === 'rejected') throw move.reason;
    await delay(Math.max(0, start + (steps - 1) * intervalMs + holdMs - performance.now()), undefined, { signal });
    return moves.map(move => move.value);
  } finally {
    if (!signal.aborted) await send('touchEnd', []);
  }
}

// A dead renderer can leave input commands awaiting Chromium's protocol
// timeout. Cancel scheduled moves and detach without waiting on that renderer.
export async function captureMotionContact(page, cdp, label, point, timeoutMs = 30_000) {
  const controller = new AbortController(), { signal } = controller;
  const stopped = new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
  const onCrash = () => controller.abort(Error(label + ' renderer crashed'));
  const onClose = () => controller.abort(Error(label + ' page closed'));
  const timer = setTimeout(() => controller.abort(Error(label + ' exceeded its motion timeout')), timeoutMs);
  page.on('crash', onCrash);
  page.on('close', onClose);
  async function bounded(work) {
    const result = await Promise.race([work, stopped]);
    signal.throwIfAborted();
    return result;
  }
  const send = (type, touchPoints) => {
    signal.throwIfAborted();
    return bounded(cdp.send('Input.dispatchTouchEvent', { type, touchPoints }));
  };
  try {
    if (page.isClosed()) onClose();
    signal.throwIfAborted();
    await bounded(cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 }));
    await bounded(page.evaluate(name => window.auditTouch.begin(name), label));
    const commands = await bounded(drag(send, point, signal));
    const capture = await bounded(page.evaluate(() => window.auditTouch.end()));
    return { commands, capture };
  } finally {
    try {
      const detached = cdp.detach().catch(error => { if (!signal.aborted) throw error; });
      if (!signal.aborted) await bounded(detached);
    } finally {
      clearTimeout(timer);
      page.off('crash', onCrash);
      page.off('close', onClose);
    }
  }
}

export async function captureFrameLimitMotion(context, page, point, phase) {
  assert(['wreck', 'healthy'].includes(phase));
  const label = 'motion-' + phase;
  const wait = count => page.evaluate(n => window.audit.waitForRenders(n), count);
  if (phase === 'wreck') {
    await page.getByRole('button', { name: 'Center recovery camera. Drag to orbit' }).click();
  } else {
    // In the healthy car the header button cycles views. Returning to the
    // chase camera establishes its neutral pose after the preceding swipe.
    await page.evaluate(() => window.audit.view('FIRST_PERSON'));
    await wait(3);
    await page.evaluate(() => window.audit.view('DEFAULT'));
  }
  await wait(5);
  const begin = value => page.evaluate(name => window.auditTouch.begin(name), value);
  const end = () => page.evaluate(() => window.auditTouch.end());
  await begin(label + '-rest');
  await wait(3);
  const rest = await end();
  const roads = await page.evaluate(() => window.audit.touchRoads());
  assert(await page.evaluate(({ x, y, dx, steps }) => Array.from({ length: steps + 1 }, (_, i) =>
    document.elementFromPoint(x + i * dx / steps, y) === document.querySelector('canvas')).every(Boolean),
    { ...point, dx: settings.dx, steps: settings.steps }), label + ' path must stay on the bare canvas');
  const cdp = await context.newCDPSession(page);
  const { commands, capture } = await captureMotionContact(page, cdp, label, point);
  return { label, point, roads, commands, rest, capture };
}

function inputAndView(data) {
  const { label, rest, capture, point, roads, commands } = data;
  const home = rest.frames.at(-1), defeated = label === 'motion-wreck';
  assert(home && rest.frames.length >= 3 && !rest.events.length && !Object.values(rest.dropped).some(Boolean),
    label + ' requires an intact stationary control');
  assert(roads.map === 'harbor_gate' && roads.scene === home.scene && roads.visual > 0 && roads.fallback === 0,
    label + ' requires the authored Harbor exterior');
  const exterior = f => f.scene === home.scene && f.camera === home.camera && f.visible && !f.covered && !f.loading &&
    !f.overlay && f.connected && f.defeated === defeated && (!defeated || f.orbitEnabled) &&
    f.mode === 'DEFAULT' && f.radius >= 3 && Number.isFinite(f.bearing) && sameBody(f.body, home.body);
  assert(rest.frames.every(f => exterior(f) && Math.abs(turn(f.bearing, home.bearing)) < minTurn),
    label + ' baseline camera moved');
  assert(capture.label === label && !Object.values(capture.dropped).some(Boolean), label + ' truncated motion capture');
  assert(commands.length === settings.steps && commands.every((m, i) =>
    m.scheduledMs === i * settings.intervalMs && Number.isFinite(m.sentMs) && m.ackMs >= m.sentMs &&
    m.x === point.x + settings.dx * (i + 1) / settings.steps && (!i || commands[i - 1].sentMs <= m.sentMs)), 'Invalid motion schedule');
  const down = capture.events.filter(e => e.type === 'pointerdown');
  const up = capture.events.filter(e => e.type === 'pointerup');
  const moves = capture.events.filter(e => e.type === 'pointermove');
  const first = moves[0], last = moves.at(-1);
  const fullDistanceDelivered = Boolean(last && Math.abs(last.x - (point.x + settings.dx)) < 1);
  const heldWindow = Boolean(first && up.length === 1 && up[0].at >= first.at + settings.windowMs);
  const validInput = down.length === 1 && up.length === 1 && moves.length >= 2 &&
    down[0] === capture.events[0] && up[0] === capture.events.at(-1) &&
    Math.abs(down[0].x - point.x) < 1 && moves.every((m, i) => m.x > (i ? moves[i - 1].x : down[0].x)) &&
    fullDistanceDelivered && capture.events.every(e => e.type !== 'pointercancel' && e.pointerType === 'touch' &&
      e.trusted && e.canvas && e.isPrimary && e.pointerId === down[0].pointerId && Math.abs(e.y - point.y) < 1);
  const frames = first ? capture.frames.filter(f => f.at >= first.at && f.at <= first.at + settings.windowMs) : [];
  assert(frames.every(f => exterior(f) && Number.isFinite(f.finishedAt)), label + ' changed camera, body, or world during gesture');
  const quiet = first && capture.frames.filter(f => f.at < first.at)
    .every(f => exterior(f) && Math.abs(turn(f.bearing, home.bearing)) < minTurn);
  return { home, first, frames, validInput: Boolean(validInput && quiet && heldWindow),
    metrics: { label, point, settings, attemptedMoves: commands.length, deliveredMoves: moves.length, fullDistanceDelivered, heldWindow,
      hostMoveSpanMs: commands.at(-1).sentMs - commands[0].sentMs,
      maxHostDispatchSlipMs: Math.max(...commands.map(m => Math.abs(m.sentMs - m.scheduledMs))),
      domMoveSpanMs: first ? last.at - first.at : null, heldAfterFirstMoveMs: first && up.length === 1 ? up[0].at - first.at : null,
      windowMs: settings.windowMs, submittedFrames: frames.length, tickAdvance: first && up.length === 1 ? up[0].tick - first.tick : null,
      homeBearing: home.bearing, body: home.body, scene: home.scene, camera: home.camera, roadVisualCount: roads.visual } };
}

// One common trace clock starts at the first delivered move. Include both
// edges when measuring pauses. Rendering or presenting the same camera bearing
// again cannot count as a camera update. Unmatched frames leave an upper bound
// on the gap between updates and a lower bound on their count.
export function scoreMotionCase(data, feedback, native) {
  const { home, frames, validInput, metrics } = inputAndView(data);
  const byMark = new Map(feedback.map(row => [row.firstChangedFrameMark, row]));
  const nativeByLabel = new Map(native.map(row => [row.label, row]));
  const matched = [];
  for (const frame of frames) {
    const row = byMark.get(frame.mark);
    const origin = nativeByLabel.get(frame.mark);
    if (row?.status === 'matched-browser-frame' && origin?.frameId === row.frameId &&
        origin?.originatingMainFrame?.status === 'matched-originating-main-frame') {
      matched.push({ frame: frame.render, bearing: frame.bearing, frameId: row.frameId, atMs: row.moveToBrowserPresentationMs });
    }
  }
  const unique = matched.filter(row => matched.every(other => other === row ||
    (row.atMs !== other.atMs && row.frameId !== other.frameId))).sort((a, b) => a.atMs - b.atMs);
  const ambiguousPresentations = matched.length - unique.length;
  const feedbackComplete = frames.length > 0 && unique.length === frames.length;
  const inWindow = unique.filter(r => r.atMs >= 0 && r.atMs <= settings.windowMs);
  const updates = [];
  let bearing = home.bearing, travel = 0;
  for (const row of inWindow) {
    const angle = turn(row.bearing, bearing);
    if (Math.abs(angle) < minTurn) continue;
    updates.push(row);
    travel += Math.abs(angle);
    bearing = row.bearing;
  }
  const edges = [0, ...updates.map(u => u.atMs), settings.windowMs];
  const longest = Math.max(...edges.slice(1).map((to, i) => to - edges[i]));
  return { ...metrics, status: !validInput ? 'incomplete-input' : !frames.length ? 'no-submitted-frames' :
    feedbackComplete ? 'measured' : 'partial-feedback',
    matchedFrames: unique.length, missingFeedback: frames.length - matched.length, ambiguousPresentations, feedbackComplete,
    presentedInWindow: inWindow.length, uniquePresentedUpdates: updates.length, firstUpdateMs: updates[0]?.atMs ?? null,
    lastUpdateMs: updates.at(-1)?.atMs ?? null, longestGapMs: longest, presentedTravelRadians: travel,
    finalBearingDeltaRadians: turn(bearing, home.bearing), presentedUpdates: updates };
}

export function summarizeFrameLimitMotion(captures, events, pipelineEvents) {
  const comparisons = captures.flatMap(data => {
    const { first, frames } = inputAndView(data);
    return frames.map(f => ({ label: f.mark, firstMoveMark: first.mark, firstChangedFrameMark: f.mark }));
  });
  const feedback = summarizeOrbitPresentation(events, comparisons).cases;
  const native = summarizeChangedFramePipeline(pipelineEvents, feedback).cases;
  return { settings, cases: captures.map(data => scoreMotionCase(data, feedback, native)) };
}
