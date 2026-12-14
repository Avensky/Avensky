import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCadence, summarizeImpact } from '../scripts/recovery-frame-cadence.mjs';
import { compareCadence } from '../scripts/compare-recovery-cadence.mjs';

function traceFixture() {
  const identities = { scene: 'A', roster: 'B', drivers: 'C', avatar: 'D' };
  const phase = 'cadence-wreck';
  const frames = [0, 1, 2, 3].map(n => ({ render: n, at: n * 100 + 12, mode: n ? 'DEFAULT' : 'FIRST_PERSON',
    defeated: n > 0, connected: true, covered: false, loading: false, ...identities }));
  return { windows: [{ phase, first: 1, last: 3, state: { mode: 'DEFAULT', defeated: true, identities }, chromiumMs: {} }],
    trace: { frames, marks: [{ phase: 'fatal-impact-destruction', at: 48 }],
      heartbeats: [111, 211], longTasks: [{ at: 80, duration: 60 }, { at: 198, duration: 60 }],
      cadence: {
        rafs: frames.map(({ render: n }) => ({ id: n, at: n * 100, end: n * 100 + 30, stamp: n * 100 - 1,
          requestedAt: (n - 1) * 100 + 1, phase })),
        loops: frames.map(({ render: n }) => ({ id: n, raf: n, subscriberMs: 5 })),
        renders: frames.map(({ render: n }) => ({ render: n, raf: n, loop: n,
          at: n * 100 + 10, end: n * 100 + 25, finishAt: n * 100 + 20, finishEnd: n * 100 + 22 })),
        work: [{ kind: 'state', at: 90, end: 95 }, { kind: 'snapshot', at: 126, end: 132 },
          { kind: 'snapshot', at: 196, end: 207 }],
        longAnimationFrames: [{ at: 125, end: 150 }],
      } } };
}

test('partitions consecutive same-phase rAF intervals and clips nested work at actual endpoints', () => {
  const { trace, windows } = traceFixture();
  const [window] = summarizeCadence(trace, windows);
  assert.equal(window.frameMs.n, 2);
  const [first, second] = window.samples;
  assert.deepEqual([first.beforeRendererMs, first.rendererMs, first.afterRendererMs, first.outsideRafMs], [10, 15, 5, 70]);
  assert.equal(first.frameMs, first.beforeRendererMs + first.rendererMs + first.afterRendererMs + first.outsideRafMs);
  assert.equal(first.finishMs, 2);
  assert.equal(first.snapshotMsOutside, 6);
  assert.equal(first.longTaskMsOutside, 12);
  assert.equal(first.longAnimationFrameMsOutside, 20);
  assert.equal(first.snapshotCallsOutside, 2);
  assert.equal(second.longTaskMsOutside, 28);
  assert.equal(second.snapshotMsOutside, 0);
  assert.equal(window.alreadyRequestedWaitMs.p50, 70);
  assert.deepEqual(window.stateReads, { n: 2, p50: 0, p95: 0, max: 0 });
  const impact = summarizeImpact(trace);
  assert.equal(impact.fromMarkToFirstCallbackMs, 52);
  assert.equal(impact.fromMarkToFirstRendererEndMs, 77);
  assert.equal(impact.fromPriorCallbackEndMs, 70);
});

test('rejects dropped frames, phase crossings, state reads and partially observed GL controls', () => {
  const rejects = mutate => {
    const { trace, windows } = traceFixture();
    mutate(trace);
    assert.throws(() => summarizeCadence(trace, windows));
  };
  rejects(trace => { trace.cadence.renders.pop(); });
  rejects(trace => { trace.cadence.rafs[1].phase = 'previous'; });
  rejects(trace => { trace.cadence.work.push({ kind: 'state', at: 150, end: 152 }); });
  rejects(trace => { trace.glAttribution = { passes: [{ phase: 'cadence-wreck', main: true, render: 1 }] }; });
  rejects(trace => { trace.frames[1].scene = 'different'; });
});

function matrixFixture() {
  const { trace, windows } = traceFixture();
  const [base] = summarizeCadence(trace, windows);
  const phases = ['cadence-driving', 'cadence-wreck', 'cadence-wreck-discard', 'cadence-wreck-restored',
    'cadence-restored', 'cadence-alive-exterior'];
  return [0, 1, 2].map(index => ({
    source: { checkoutHead: 'head', build: { sourceReceiptSha256: 'input', bundleReceiptSha256: 'bundle' } },
    environment: { chromium: 'pinned' }, settings: { frameCadence: true, synchronousGpu: index > 0, glAttribution: index === 2 },
    windows: phases.map(phase => ({ ...base, phase, state: { ...base.state, camera: [0, 2, 0], look: [0, 0, -1], body: [0, 0, 0],
      renderer: { calls: 20, triangles: 100 } }, chromiumMs: { TaskDuration: 15, Timestamp: 100 } })),
  }));
}

test('compares matching fresh process arms and catches asset, source, geometry and camera mismatches', () => {
  const arms = matrixFixture();
  assert.equal(compareCadence(...arms).windows[0].plain.outsideRafFraction, 0.7);
  arms[1].source.hero = { sha256: 'other' };
  assert.throws(() => compareCadence(...arms), /Mismatched hero/);
  delete arms[1].source.hero;
  arms[1].source.build.sourceReceiptSha256 = 'other';
  assert.throws(() => compareCadence(...arms), /sourceReceipt/);
  arms[1].source.build.sourceReceiptSha256 = 'input';
  arms[1].windows[0].state.body = [3, 4, 5];
  assert.throws(() => compareCadence(...arms), /control body/);
  arms[1].windows[0].state.body = [0, 0, 0];
  arms[1].windows[2].state.camera = [0, 3, 0];
  assert.throws(() => compareCadence(...arms), /camera moved/);
});

test('cadence comparisons require the same road models in all three captures', () => {
  const arms = matrixFixture();
  for (const arm of arms) arm.source.roads = [
    { url: '/models/roads/narrow.glb', sha256: 'narrow' },
    { url: '/models/roads/wide.glb', sha256: 'wide' },
  ];
  assert.doesNotThrow(() => compareCadence(...arms));
  arms[2].source.roads[1].sha256 = 'changed';
  assert.throws(() => compareCadence(...arms), /Mismatched roads/);
  arms[2].source.roads.pop();
  assert.throws(() => compareCadence(...arms), /Mismatched roads/);
  delete arms[2].source.roads;
  assert.throws(() => compareCadence(...arms), /Mismatched roads/);
});
