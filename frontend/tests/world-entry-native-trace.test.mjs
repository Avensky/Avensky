import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { summarizeRecoveryNativeTrace, openRecoveryNativeTrace } from '../scripts/recovery-native-trace.mjs';

const meta = (name, pid, tid) => ({ ph: 'M', name: 'thread_name', pid, tid, args: { name } });
const mark = (name, ts, tid = 2) => ({ ph: 'I', cat: 'blink.user_timing', name, ts, pid: 1, tid });
const span = (name, ts, dur, pid, tid, extra = {}) => ({ ph: 'X', name, ts, dur, pid, tid, ...extra });
const sample = [
  meta('CrRendererMain', 1, 2), meta('CrGpuMain', 2, 3), meta('CrRendererMain', 4, 2),
  mark('start', 10000), mark('end', 20000),
  span('ThreadControllerImpl::RunTask', 9000, 3000, 2, 3, { tts: 6000, tdur: 200 }),
  span('ThreadControllerImpl::RunTask', 17000, 5000, 2, 3, { tts: 7300, tdur: 90 }),
  span('GLContextEGL::MakeCurrent', 11000, 500, 2, 3, { tts: 6600, tdur: 4 }),
  span('ThreadControllerImpl::RunTask', 13000, 5000, 1, 2),
  span('FunctionCall', 14000, 900, 1, 2, { tts: 3456, tdur: 70 }),
  span('OtherTab', 10000, 10000, 4, 2),
  span('unobserved thread', 10000, 10000, 8, 8),
];
const windows = [{ name: 'recovery', start: 'start', end: 'end' }];

test('native spans clip both boundaries, union nested events, and isolate the marked renderer', () => {
  const [result] = summarizeRecoveryNativeTrace({ traceEvents: sample }, windows).windows;
  assert.equal(result.windowMs, 10);
  assert.equal(result.gpuRecordedWallMs, 5);
  assert.equal(result.rendererRecordedWallMs, 5);
  assert.equal(result.gpuRecordedOutsideRendererMs, 4);
  const gpu = result.threads.find(thread => thread.role === 'gpu');
  assert.equal(gpu.completeEventsOverlapping, 3);
  assert.deepEqual(gpu.named['GLContextEGL::MakeCurrent'], { count: 1, unionWallMs: .5, maxClippedWallMs: .5,
    wholeThreadTimedEvents: 1, wholeThreadTimedWallMs: .5, wholeThreadCpuMs: .004 });
  assert.equal(gpu.named['ThreadControllerImpl::RunTask'].wholeThreadCpuMs, null);
  assert.equal(result.threads.length, 2);
});

test('absent GPU instrumentation is explicit and ambiguous or invalid boundaries fail', () => {
  const noGpuMeta = sample.filter(e => e.name !== 'thread_name' || e.args.name !== 'CrGpuMain');
  const [result] = summarizeRecoveryNativeTrace(noGpuMeta, windows).windows;
  assert.equal(result.gpuThreadObserved, false);
  assert.equal(result.gpuRecordedWallMs, null);
  assert.throws(() => summarizeRecoveryNativeTrace(sample.slice(0, 4), windows), /Missing native trace mark/);
  assert.throws(() => summarizeRecoveryNativeTrace([...sample, mark('end', 20000)], windows), /Duplicate native trace mark/);
  assert.throws(() => summarizeRecoveryNativeTrace(sample, [{ name: 'reversed', start: 'end', end: 'start' }]), /Invalid native/);
});

test('collector waits for final CDP chunks, rejects recorder data loss and detaches after use', async () => {
  const cdp = new EventEmitter();
  let dataLossOccurred = false, detached = false;
  cdp.send = async name => {
    if (name === 'Tracing.end') {
      cdp.emit('Tracing.dataCollected', { value: sample });
      cdp.emit('Tracing.tracingComplete', { dataLossOccurred });
    }
  };
  cdp.detach = async () => { detached = true; };
  const collector = await openRecoveryNativeTrace({ context: () => ({ newCDPSession: async () => cdp }) });
  await collector.start();
  const [result] = (await collector.stop(windows)).windows;
  assert.equal(result.gpuRecordedWallMs, 5);
  await collector.start();
  dataLossOccurred = true;
  await assert.rejects(collector.stop(windows), /data loss/);
  assert.equal(cdp.listenerCount('Tracing.dataCollected'), 0);
  await collector.close();
  assert.equal(detached, true);
});
