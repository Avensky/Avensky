import assert from 'node:assert/strict';
import { installDrawControl } from './recovery-draw-control.mjs';

// Use Chromium's monotonic main-thread counters for each window. Script, style
// and layout are subsets of task time. These counters cannot measure GPU time.
const cdpMetrics = ['Timestamp', 'TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'];
const framesPerWindow = 13;
export async function openCadenceSession(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable', { timeDomain: 'timeTicks' });
  return cdp;
}

export async function measureCadenceWindow(page, cdp, phase, mode, defeated) {
  const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]));
  const state = await page.evaluate(() => {
    const { cameraMode, camera, look, body, health, weather, connected, identities, renderer } = window.audit.state();
    const gl = document.querySelector('canvas').getContext('webgl2');
    return { rasterizerDiscard: gl.isEnabled(gl.RASTERIZER_DISCARD), drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      mode: cameraMode, camera, look, body, defeated: health.defeated, weather, connected, identities, renderer,
      visible: document.visibilityState, viewport: [innerWidth, innerHeight] };
  });
  assert.equal(state.mode, mode, phase + ' camera');
  assert.equal(state.defeated, defeated, phase + ' health');
  assert(state.connected && state.visible === 'visible' && !state.weather.visible, phase + ' connected, foreground, clear');
  const start = await read();
  const span = await page.evaluate(async ({ phase, frames }) => {
    window.audit.mark(phase);
    performance.mark(phase + '-start');
    window.auditDrawControl?.start();
    const first = window.audit.renderCount();
    const end = await window.audit.waitForRenders(frames);
    performance.mark(phase + '-end');
    window.audit.mark(phase + '-complete');
    return { first: first + 1, last: end.render, draws: window.auditDrawControl?.end() };
  }, { phase, frames: framesPerWindow });
  const end = await read();
  assert.equal(span.last - span.first + 1, framesPerWindow, phase + ' consecutive render count');
  const chromiumMs = Object.fromEntries(cdpMetrics.map(name => {
    assert(Number.isFinite(end[name]) && Number.isFinite(start[name]), 'Missing Chromium metric ' + name);
    return [name, (end[name] - start[name]) * 1000];
  }));
  return { phase, ...span, state, chromiumMs };
}

function stats(numbers) {
  const sorted = numbers.filter(Number.isFinite).sort((a, b) => a - b);
  const quantile = q => sorted.length ? sorted[Math.ceil(sorted.length * q) - 1] : null;
  return { n: sorted.length, p50: quantile(.5), p95: quantile(.95), max: sorted.at(-1) ?? null };
}

function overlap(a, b, start, end) { return Math.max(0, Math.min(b, end) - Math.max(a, start)); }

export function summarizeCadence(trace, windows) {
  const { cadence } = trace;
  assert(cadence, 'Missing frame cadence probe');
  const byRaf = new Map(cadence.rafs.map(item => [item.id, item]));
  const byLoop = new Map(cadence.loops.map(item => [item.id, item]));
  const byRender = new Map(cadence.renders.map(item => [item.render, item]));
  const byWorld = new Map(trace.frames.map(item => [item.render, item]));
  return windows.map(({ phase, first, last, state, chromiumMs, draws }) => {
    const samples = [];
    for (let n = first; n < last; n++) {
      const render = byRender.get(n), next = byRender.get(n + 1);
      const raf = byRaf.get(render?.raf), nextRaf = byRaf.get(next?.raf), loop = byLoop.get(render?.loop);
      const world = byWorld.get(n);
      assert(render && next && raf && nextRaf && loop && world, phase + ' incomplete trace at render ' + n);
      assert.equal(raf.phase, phase, 'rAF crossed the start of ' + phase);
      assert.equal(nextRaf.phase, phase, 'rAF crossed the end of ' + phase);
      assert.equal(world.mode, state.mode);
      assert.equal(world.defeated, state.defeated);
      assert.equal(loop.raf, raf.id, 'R3F loop shares its owning native callback');
      for (const field of ['scene', 'roster', 'drivers', 'avatar'])
        assert.equal(world[field], state.identities[field], phase + ' stable ' + field);
      assert(world.connected && !world.covered && !world.loading, phase + ' uninterrupted world');
      assert(raf.at <= render.at && render.at <= render.end && render.end <= raf.end && raf.end <= nextRaf.at,
        phase + ' invalid render/RAF timestamps');
      const snapshots = cadence.work.filter(span => span.kind === 'snapshot' && span.end > raf.end && span.at < nextRaf.at);
      const stateReads = cadence.work.filter(span => span.kind === 'state' && span.end > raf.at && span.at < nextRaf.at);
      const loaf = cadence.longAnimationFrames.filter(span => span.at < nextRaf.at && span.end > raf.end);
      const tasks = trace.longTasks.filter(span => span.at < nextRaf.at && span.at + span.duration > raf.end);
      const sample = { render: n, frameMs: nextRaf.at - raf.at,
        // These four disjoint partitions exhaust each actual wall-clock interval.
        beforeRendererMs: render.at - raf.at, rendererMs: render.end - render.at,
        afterRendererMs: raf.end - render.end, outsideRafMs: nextRaf.at - raf.end,
        // The following nested/cross-thread counters must not be added to those partitions.
        nativeStampGapMs: nextRaf.stamp - raf.stamp, deliveryLagMs: raf.at - raf.stamp,
        alreadyRequestedWaitMs: Math.max(0, nextRaf.at - Math.max(raf.end, nextRaf.requestedAt)),
        subscriberMs: loop.subscriberMs, finishMs: Number.isFinite(render.finishAt) && Number.isFinite(render.finishEnd) ? render.finishEnd - render.finishAt : 0,
        snapshotCallsOutside: snapshots.length,
        snapshotMsOutside: snapshots.reduce((sum, span) => sum + overlap(span.at, span.end, raf.end, nextRaf.at), 0),
        stateReads: stateReads.length,
        longAnimationFrameMsOutside: loaf.reduce((sum, span) => sum + overlap(span.at, span.end, raf.end, nextRaf.at), 0),
        longTaskMsOutside: tasks.reduce((sum, span) => sum + overlap(span.at, span.at + span.duration, raf.end, nextRaf.at), 0),
        heartbeatTicks: trace.heartbeats.filter(at => at >= raf.at && at < nextRaf.at).length };
      samples.push(sample);
    }
    assert(samples.length > 0, phase + ' has no complete intervals');
    assert(samples.every(sample => sample.stateReads === 0), phase + ' includes a full fixture state traversal');
    if (trace.glAttribution) {
      const typedFrames = trace.glAttribution.passes.filter(pass => pass.main && pass.phase === phase);
      for (let n = first; n <= last; n++)
        assert(typedFrames.some(pass => pass.render === n), phase + ' missing GL observer frame ' + n);
    }
    const distributions = Object.fromEntries(Object.keys(samples[0]).filter(key => key !== 'render').map(key => [key, stats(samples.map(row => row[key]))]));
    return { phase, first, last, state, chromiumMs, draws, transportTicks: [byWorld.get(first).tick, byWorld.get(last).tick], ...distributions, samples };
  });
}

// Keep the world, transport, R3F subscribers, vertex submission and camera live.
// RASTERIZER_DISCARD suppresses primitive rasterization on the same context.
// Drain three real renders at each switch to limit carryover from queued work.
export async function measureRasterControl(page, cdp) {
  const toggle = async value => page.evaluate(enabled => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    if (enabled) gl.enable(gl.RASTERIZER_DISCARD);
    else gl.disable(gl.RASTERIZER_DISCARD);
    return gl.isEnabled(gl.RASTERIZER_DISCARD);
  }, value);
  const wait = () => page.evaluate(() => window.audit.waitForRenders(3));
  const read = () => page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    return gl.isEnabled(gl.RASTERIZER_DISCARD);
  });
  assert.equal(await read(), false, 'Wreck starts with rasterization enabled');
  await wait();
  const before = await measureCadenceWindow(page, cdp, 'cadence-wreck', 'DEFAULT', true);
  let discard;
  try {
    assert.equal(await toggle(true), true);
    await wait();
    discard = await measureCadenceWindow(page, cdp, 'cadence-wreck-discard', 'DEFAULT', true);
    assert.equal(await read(), true, 'Discard remained enabled through the control');
  } finally {
    assert.equal(await toggle(false), false, 'Restore ordinary rasterization');
  }
  await wait();
  const after = await measureCadenceWindow(page, cdp, 'cadence-wreck-restored', 'DEFAULT', true);
  for (const window of [discard, after]) {
    assert.deepEqual(window.state.body, before.state.body, 'same wreck body pose');
    assert.deepEqual(window.state.identities, before.state.identities, 'same mounted world and camera');
    assert.deepEqual(window.state.drawingBuffer, before.state.drawingBuffer, 'same rendering resolution');
  }
  return [before, discard, after];
}

export function summarizeImpact(trace) {
  const impact = trace.marks.find(mark => mark.phase === 'fatal-impact-destruction');
  const index = trace.frames.findIndex(frame => frame.at >= impact.at && frame.defeated && frame.mode === 'DEFAULT');
  assert(index > 0, 'No cold defeated exterior after a prior world frame');
  const prior = trace.frames[index - 1], first = trace.frames[index];
  const render = trace.cadence.renders.find(render => render.render === first.render);
  const priorRender = trace.cadence.renders.find(render => render.render === prior.render);
  const raf = trace.cadence.rafs.find(raf => raf.id === render?.raf);
  const priorRaf = trace.cadence.rafs.find(raf => raf.id === priorRender?.raf);
  assert(raf && priorRaf && prior.mode === 'FIRST_PERSON' && !prior.defeated, 'Cold transition needs matched adjacent callbacks');
  return { mark: impact.at, prior: prior.render, first: first.render,
    fromMarkToFirstCallbackMs: raf.at - impact.at, fromMarkToFirstRendererEndMs: render.end - impact.at,
    fromPriorCallbackStartMs: raf.at - priorRaf.at, fromPriorCallbackEndMs: raf.at - priorRaf.end,
    beforeRendererMs: render.at - raf.at, rendererMs: render.end - render.at, afterRendererMs: raf.end - render.end,
    finishMs: Number.isFinite(render.finishEnd) ? render.finishEnd - render.finishAt : 0 };
}

export async function measureDrawControl(page, cdp) {
  await page.evaluate(installDrawControl);
  try {
    const windows = [];
    for (const [phase, suppress] of [['cadence-draw-before', false], ['cadence-draw-suppressed', true], ['cadence-draw-restored', false]]) {
      await page.evaluate(async disabled => {
        window.auditDrawControl.setSuppression(disabled);
        await window.audit.waitForRenders(3);
      }, suppress);
      const window = await measureCadenceWindow(page, cdp, phase, 'DEFAULT', true);
      const { calls } = window.draws;
      assert.equal(window.draws.suppress, suppress);
      const geometry = Object.values(calls).filter(row => row.geometry);
      assert(geometry.some(row => row.attempted > 0), phase + ' attempted actual geometry');
      for (const row of geometry) {
        assert.equal(row.delivered, suppress ? 0 : row.attempted);
        assert.equal(row.suppressed, suppress ? row.attempted : 0);
      }
      const clears = Object.values(calls).filter(row => !row.geometry);
      assert(clears.some(row => row.delivered > 0), phase + ' continued clearing the scene');
      assert(clears.every(row => row.delivered === row.attempted && row.suppressed === 0));
      assert.equal(window.state.rasterizerDiscard, false);
      if (windows.length) {
        const state = windows[0].state;
        for (const field of ['body', 'identities', 'drawingBuffer']) assert.deepEqual(window.state[field], state[field], phase + ' ' + field);
        const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
        assert(distance(window.state.camera, state.camera) < .01 && distance(window.state.look, state.look) < .001,
          phase + ' fixed camera position and direction');
      }
      windows.push(window);
    }
    return windows;
  } finally { await page.evaluate(() => window.auditDrawControl.dispose()); }
}
