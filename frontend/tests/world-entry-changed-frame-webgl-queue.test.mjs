import assert from 'node:assert/strict';
import test from 'node:test';
import { retainChangedFrameQueueEvent as retain, summarizeChangedFrameWebglQueue as summarize } from '../scripts/changed-frame-webgl-queue.mjs';

const frameMark = 'orbit:cold:frame:19';
const trials = [{ label: 'cold', firstChangedFrameMark: frameMark }];
const marks = [{ name: frameMark, pid: 1, tid: 2, ts: 1000 },
  { name: frameMark + ':return', pid: 1, tid: 2, ts: 1200 }];
function batch(id = 7, client = 1020, service = 400000, offset = 123, handler = '.WebGL-a') {
  return [
    { name: 'CommandBufferProxyImpl::Flush', ph: 'X', dur: 15, pid: 1, tid: 2, ts: client, args: { put_offset: offset } },
    { name: 'GpuChannel::Flush', ph: 's', id, pid: 1, tid: 2, ts: client + 2 },
    { name: 'GpuChannel::Flush', ph: 'f', id, pid: 3, tid: 4, ts: service },
    { name: 'CommandBuffer::Flush', ph: 'X', pid: 3, tid: 4, dur: 50, ts: service },
    { name: 'CommandBufferService:PutChanged', ph: 'X', pid: 3, tid: 4, dur: 40, ts: service + 3, args: { put_offset: offset, handler } },
  ].map(e => ({ ...e, cat: 'gpu,toplevel.flow' }));
}
const analyze = (raw, m = marks, options) => summarize(raw.map(retain).filter(Boolean), m, trials, options).cases[0];

test('follows an in-scene client flow to its WebGL handler and matching command ring offset', () => {
  const result = analyze([...batch(), ...batch(8, 1220, 1500, 123)]);
  assert.equal(result.status, 'matched');
  assert.equal(result.rendererFlushes, 1);
  assert.deepEqual(result.batches, [{ putOffset: 123, issuedAfterRenderMarkMs: 0.022, serviceAfterRenderMarkMs: 399.003,
    clientToServiceFlowMs: 398.978, serviceDecodeSpanMs: 0.04 }]);
});

test('declines ambiguous, off-thread, wrong-handler and offset-only joins', () => {
  const src = batch();
  for (const changed of [
    src.filter(e => e.ph !== 'f'), [...src, src[2]], [...src, src[0]],
    src.map((e, i) => i === 4 ? { ...e, tid: 2 } : e),
    src.map((e, i) => i === 4 ? { ...e, args: { handler: '.Raster-a', put_offset: 123 } } : e),
    src.map((e, i) => i === 4 ? { ...e, args: { handler: '.WebGL-a', put_offset: 234 } } : e),
    src.map(e => e.id ? { ...e, id: undefined, id2: { local: '0x5' } } : e),
    src.map(e => e.id ? { ...e, id: Number.MAX_SAFE_INTEGER + 1 } : e),
  ]) assert.equal(analyze(changed).status, 'no-verified-webgl-batch');
  assert.equal(analyze([...src, ...batch(11, 1050, 410000, 2, '.WebGL-b')]).status, 'ambiguous-webgl-context');
});

test('requires a unique original scene interval and excludes challenge flushes', () => {
  assert.equal(analyze(batch(), [marks[0]]).status, 'missing-unique-render-window');
  assert.equal(analyze(batch(), [...marks, marks[0]]).status, 'missing-unique-render-window');
  assert.equal(analyze(batch(), [marks[0], { ...marks[1], tid: 42 }]).status, 'missing-unique-render-window');
  assert.equal(analyze(batch(), marks, { instrumented: true }).status, 'instrumented-window');
  assert.equal(analyze([...batch(), ...batch(8, 1040, 410000).filter(e => e.ph !== 'f')]).status, 'partially-matched');
});

test('clips and unions MakeCurrent on the first flow’s exact GPU-service destination thread', () => {
  const span = (ts, dur, tdur, tid = 4) => ({ name: 'GLContextEGL::MakeCurrent', ph: 'X',
    cat: 'gpu', pid: 3, tid, ts, dur, tdur });
  const result = analyze([...batch(), span(1010, 100, 8), span(1080, 80, 5), span(399900, 200, 10), span(1200, 300000, 5, 17)]);
  assert.deepEqual(result.firstBatchMakeCurrent, { status: 'observed-service-thread', spans: 3,
    unionMs: 0.238, longestOverlapMs: 0.1, threadCpuUpperMs: 0.023 });
  assert.equal(analyze(batch()).firstBatchMakeCurrent.status, 'no-make-current-events-on-service-thread');
});

test('finds earlier same-context receipts during the changed batch wait and attributes separately numbered scene callbacks', () => {
  const window = (render, from, to) => [
    { name: 'orbit:cold:frame:' + render, pid: 1, tid: 2, ts: from },
    { name: 'orbit:cold:frame:' + render + ':return', pid: 1, tid: 2, ts: to }];
  const raw = [
    ...batch(), ...batch(8, 110, 1300), ...batch(9, 145, 1400), ...batch(10, 310, 1500),
    ...batch(11, 550, 1600), // earlier than changed, outside marked renders
    ...batch(12, 340, 1700, 123, '.WebGL-other'), ...batch(13, 350, 1800).filter(e => e.ph !== 's'),
    ...batch(14, 450, 700), ...batch(15, 600, 410000),
  ];
  const marked = [...marks, ...window(17, 100, 200), ...window(18, 300, 500)];
  const result = analyze(raw, marked).firstBatchPriorWork;
  assert.deepEqual(result, { earlierClientBatches: 4, observedEarlierSceneWindows: 2,
    earlierSceneBatches: 3, distinctEarlierSceneRenders: 2, batchesByEarlierScene: { 'orbit:cold:frame:17': 2, 'orbit:cold:frame:18': 1 },
    latestReceiptAfterRenderMarkMs: .6, latestReceiptBeforeChangedReceiptMs: 398.4 });
  const unbounded = analyze(raw, marks).firstBatchPriorWork;
  assert.equal(unbounded.earlierClientBatches, 4);
  assert.equal(unbounded.earlierSceneBatches, null);
  assert.equal(unbounded.distinctEarlierSceneRenders, null);
  const overlapping = analyze(raw, [...marked, ...window(16, 100, 180)]).firstBatchPriorWork;
  assert.equal(overlapping.earlierClientBatches, 4);
  assert.equal(overlapping.earlierSceneBatches, 1);
});
