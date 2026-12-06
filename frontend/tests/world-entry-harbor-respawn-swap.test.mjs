import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeRespawnSwapTrace, summarizeContextActivation } from '../scripts/harbor-respawn-swap.mjs';

const gpu = { pid: 2, tid: 3 };
const span = (ts, dur, tts, tdur, extra = {}) =>
  ({ name: 'GLContextEGL::MakeCurrent', ph: 'X', ...gpu, ts, dur, tts, tdur, ...extra });

test('unions overlapping context calls and pairs only complete recorded CPU and wall intervals', () => {
  const events = [span(0, 400, 0, 40), span(300, 300, 30, 30), span(350, 160, 38, 16),
    span(900, 200, 500, 100), span(600, 50, undefined, undefined), span(615, 80, 100, 3, { tid: 7 })];
  assert.deepEqual(summarizeContextActivation(events, gpu, 100, 1000),
    { observedSpans: 5, observedWallMs: .65, wholeTimedSpans: 2, wholeTimedWallMs: .3, wholeThreadCpuMs: .03 });
});

test('missing event family and missing thread clock return distinguishable coverage', () => {
  assert.deepEqual(summarizeContextActivation([], gpu, 0, 100),
    { observedSpans: 0, observedWallMs: null, wholeTimedSpans: 0, wholeTimedWallMs: null, wholeThreadCpuMs: null });
  assert.deepEqual(summarizeContextActivation([span(0, 100)], gpu, 0, 100),
    { observedSpans: 1, observedWallMs: .1, wholeTimedSpans: 0, wholeTimedWallMs: null, wholeThreadCpuMs: null });
});

test('a later verified cockpit cannot substitute for the unresolved first qualifying cockpit', async () => {
  const result = await analyzeRespawnSwapTrace('unused.ndjson', { status: 'captured', frames: [],
    seatMirrorAndNeedleDom: { status: 'unresolved-first-qualifying-render', earliestVerifiedRender: 45 } });
  assert.equal(result.status, 'unresolved-swap');
});
