import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeReadback, workerEvidence } from '../scripts/harbor-angle-readback.mjs';

const event = (name, ts, dur, tts, tdur, cat = 'gpu.angle') => ({ ph: 'X', pid: 5, tid: 8, name, ts, dur, tts, tdur, cat });
const native = 'TraceGLAPI::glReadPixels';
const swap = { status: 'matched-swap', gpu: { pid: 5, tid: 8 }, postSubmit: { status: 'matched-present', readback: {
  status: 'observed-readback-in-swap', callsInSwapOverlappingWindow: 1, ambiguousOwnership: 0, incompleteEventsOnThread: 0,
  toFinish: { overlappingSpans: false }, longestCall: { name: native, startUs: 10, returnUs: 1010 } } } };
const events = [
  event(native, 10, 1000, 0, 400, 'gpu'),
  event('ImageHelper::readPixelsImpl - CPU Readback', 20, 970, 1, 365),
  event('ContextVk::finishImpl', 40, 900, 12, 310),
  event('ContextVk::flushAndSubmitCommands', 50, 120, 17, 92),
  event('ContextVk::clearAllGarbage', 870, 45, 267, 30),
];

test('unique regular GL read identifies the completion interval and post-finish upper bound', () => {
  const result = analyzeReadback([...events, { ...events[2], tid: 7 }], swap);
  assert.equal(result.status, 'matched-angle-readback');
  assert.deepEqual(result.resourceCompletionBounds, { wallMs: .7, threadCpuMs: .158 });
  assert.deepEqual(result.resourceWindowUs, [170, 870]);
  assert.equal(result.invalidateAndPackUpperMs, .05);
});
test('incomplete or ambiguous native, ANGLE and category joins are unresolved', () => {
  for (const bad of [events.slice(1), [...events, events[1]], [...events, events[3]],
    events.map((e, i) => i === 0 ? { ...e, name: native + 'RobustANGLE' } : e),
    events.map((e, i) => i === 2 ? { ...e, cat: 'gpu' } : e),
    events.map((e, i) => i === 4 ? { ...e, ts: 125 } : e)]) {
    assert.equal(analyzeReadback(bad, swap).status, 'unresolved-angle-readback');
  }
});
test('workers only count process snapshots wholly inside the completion window', () => {
  const sample = (us, runtime) => ({ start: us, end: us + 1, pid: 5,
    tasks: { 8: ['CrGpuMain', runtime, 0], 9: ['Worker', runtime * 4, runtime * 2] } });
  const rows = [sample(90, 0), sample(105, 2000), sample(180, 9000), sample(204, 12000)];
  const result = workerEvidence(rows, swap.gpu, [100, 200], .008);
  assert.equal(result.status, 'measured-gpu-process-threads');
  assert.equal(result.threads[0].cpuMs, .028);
  assert.equal(result.uncoveredBoundaryMs, .024);
  assert.equal(workerEvidence(rows, swap.gpu, [106, 179], .008).status, 'unresolved-scheduler-samples');
});
