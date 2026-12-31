import test from 'node:test';
import assert from 'node:assert/strict';
import { retainWorkloadEvent, summarizeInputWorkload } from '../scripts/input-workload.mjs';

const name = 'orbit:cold:pointermove:1', label = 'cold';
const trial = { label, firstMoveMark: name, moveDispatchDelayMs: 10 };
const marker = (name, ts, tid = 2) => ({ ph: 'I', name, ts, pid: 10, tid });
const meta = (name, tid) => ({ ph: 'M', name: 'thread_name', pid: 10, tid, args: { name } });
const span = (name, ts, dur, tid = 2, more) => ({ ph: 'X', name, ts, dur, pid: 10, tid, ...more });

test('isolates the exact delivered move thread and unions nested/clipped work without charging partial CPU', () => {
  const task = 'ThreadControllerImpl::RunTask', frame = 'orbit:cold:frame:31';
  const events = [meta('CrRendererMain', 2), meta('CrGpuMain', 4), meta('Compositor', 5), marker(name, 20000), marker(frame, 9500),
    span(task, 9000, 3000, 2, { tts: 1000, tdur: 1000 }), span(task, 11000, 2000, 2, { tts: 2800, tdur: 400 }),
    span(task, 15000, 1000, 2, { tts: 4000, tdur: 300 }), span('FunctionCall', 11500, 300),
    span('FireAnimationFrame', 11500, 500), span(task, 9000, 13000, 3), span(task, 18000, 3000, 4),
    span('Scheduler::RunTask', 18500, 1000, 4)];
  const captures = [{ label, frames: [{ mark: frame, at: 5, finishedAt: 7 }, { mark: 'unknown', at: 7, finishedAt: 8 }] }];
  const [r] = summarizeInputWorkload(events, [trial], captures).cases;
  assert.equal(r.renderer.tasks.wallMs, 4);
  assert.equal(r.renderer.tasks.pairedWholeWallMs, 3);
  assert.equal(r.renderer.tasks.pairedWholeThreadCpuMs, .7);
  assert.equal(r.renderer.outsideRecordedTasksMs, 6);
  assert.equal(r.renderer.animationCallbacks.wallMs, .5);
  assert.equal(r.renderer.scriptCallbacks.wallMs, .3);
  assert.deepEqual(r.renderer.sceneRenders, { capturedFrames: 2, missingFrameClockPairs: 1, overlaps: 1, observedWallMs: 1.5 });
  assert.equal(r.otherThreads[0].gpuCommands.wallMs, 1);
  assert.equal(r.otherThreads[0].tasks.wallMs, 2);
  assert.equal(r.otherThreads[0].tasks.pairedWholeThreadCpuMs, null);
  assert.equal(r.otherThreads[1].hasTaskEventsInTrace, false);
});

test('truncated, missing or ambiguous timing anchors cannot silently create workload estimates', () => {
  const mark = marker(name, 99999);
  const summarize = (events, t = trial) => summarizeInputWorkload(events, [t]).cases[0];
  assert.equal(summarize([]).status, 'missing-or-ambiguous-move-mark');
  assert.equal(summarize([mark, mark]).status, 'missing-or-ambiguous-move-mark');
  assert.equal(summarize([mark], { ...trial, moveDispatchDelayMs: null }).status, 'no-measured-move-interval');
  assert.equal(summarize([mark]).renderer.outsideRecordedTasksMs, null);
  assert.equal(summarize([mark]).renderer.sceneRenders, null);
});

test('collector preserves only trace timing and thread metadata', () => {
  const s = span('FunctionCall', 100, 100, 1, { tdur: 30, args: { url: 'private' } });
  assert(!Object.hasOwn(retainWorkloadEvent(s), 'args'));
  assert.equal(retainWorkloadEvent(s).tdur, 30);
  assert.equal(retainWorkloadEvent({ ...s, ph: 'B' }), null);
  assert.equal(retainWorkloadEvent({ ...s, name: 'Unrelated' }), null);
  assert.deepEqual(retainWorkloadEvent(meta('CrGpuMain', 4)), meta('CrGpuMain', 4));
});
