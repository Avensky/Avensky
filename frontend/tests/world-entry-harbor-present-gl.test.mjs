import assert from 'node:assert/strict';
import test from 'node:test';
import { retainHarborPresentEvent, summarizeHarborPresentGl } from '../scripts/harbor-present-gl.mjs';

function fixture() {
  const gpu = { pid: 12, tid: 14 }, events = [];
  const match = { status: 'matched-swap', gpu, swapCallUs: 98, postUs: 100, finishUs: 620 };
  function span(name, ts, dur, extra = {}) {
    const event = { ...gpu, ph: 'X', cat: 'gpu', name, ts, dur, ...extra };
    events.push(event);
    return event;
  }
  const graphics = (name, ts, dur) => span('Graphics.Pipeline', ts, dur, {
    args: { chrome_graphics_pipeline: { step: name } }, cat: 'viz,benchmark,graphics.pipeline'
  });
  const wrapper = span('SkiaOutputSurfaceImplOnGpu::SwapBuffers', 98, 550, { tdur: 23 });
  const post = graphics('STEP_BUFFER_SWAP_POST_SUBMIT', 100, 530);
  const finish = graphics('STEP_FINISH_BUFFER_SWAP', 620, 2);
  const read = (ts, dur, extra) => span('TraceGLAPI::glReadPixels', ts, dur, extra);
  return { events, match, read, span, wrapper, post, finish, score: (feedback = 619) => summarizeHarborPresentGl(events, match, feedback) };
}

test('binds readback wall/CPU to the exact GPU thread and qualified swap wrapper', () => {
  const r = fixture();
  r.read(99, 1); // Before post.
  r.read(105, 500, { tdur: 5 });
  r.read(300, 200, { pid: 7 });
  r.read(400, 120, { tid: 15 });
  r.span('GLES2::ReadPixels', 110, 490); // Client-side readback does not establish a native GL call.
  const s = r.score();
  assert.equal(s.status, 'matched-present');
  assert.equal(s.postToFinishMs, .520);
  assert.equal(s.postToFeedbackMs, .519);
  assert.equal(s.finishMinusFeedbackMs, .001);
  assert.equal(s.swapCall.returnUs, 648);
  assert.equal(s.swapCall.threadCpuMs, .023);
  assert.equal(s.postSpan.threadCpuMs, null);
  assert.equal(s.readback.status, 'observed-readback-in-swap');
  assert.equal(s.readback.callsInSwapOverlappingWindow, 1);
  assert.equal(s.readback.toFinish.observedWallMs, .5);
  assert.equal(s.readback.toFinish.threadCpuMs, .005);
});

test('separates asynchronous finish after swap return and ignores a later call inside another swap', () => {
  const r = fixture();
  r.post.dur = 9; r.wrapper.dur = 22;
  r.read(102, 5);
  r.span(r.wrapper.name, 400, 200);
  r.read(430, 100);
  const s = r.score();
  assert.equal(s.postToFinishInsideSwapMs, .020);
  assert.equal(s.afterSwapReturnToFinishMs, .500);
  assert.equal(s.readback.callsInSwapOverlappingWindow, 1);
  assert.equal(s.readback.outsideSwapOverlappingWindow, 1);
  assert.equal(s.readback.toFinish.observedWallMs, .005);
  assert.equal(s.readback.toFinish.threadCpuMs, null);
});

test('partial readback spans yield clipped elapsed intervals with unknown clipped CPU time', () => {
  const r = fixture();
  r.read(600, 40, { tdur: 15 });
  const s = r.score();
  assert.equal(s.readback.toFinish.observedWallMs, .020);
  assert.equal(s.readback.toFeedback.observedWallMs, .019);
  assert.equal(s.readback.longestCall.threadCpuMs, .015);
  assert.equal(s.readback.toFinish.threadCpuMs, null);
});

test('handles duplicate or nested spans through interval union and withholds ambiguous attribution', () => {
  const r = fixture();
  r.read(250, 300, { tdur: 30 }); r.read(320, 100, { tdur: 15 });
  assert.equal(r.score().readback.status, 'ambiguous-readback-coverage');
  assert.equal(r.score().readback.toFinish.observedWallMs, .3);
  assert.equal(r.score().readback.toFinish.threadCpuMs, null);
  r.span(r.wrapper.name, 300, 150);
  assert.equal(r.score().readback.ambiguousOwnership, 1);
  assert.equal(r.score().readback.callsInSwapOverlappingWindow, 1);
});

test('requires a unique typed GPU post and finish, and the exact enclosing swap selected earlier', () => {
  for (const change of [
    r => r.match.status = 'unresolved-swap', r => r.match.swapCallUs++, r => r.finish.tid++,
    r => r.events.push({ ...r.post }), r => r.events.push({ ...r.wrapper }), r => r.wrapper.dur = 2,
    r => r.match.finishUs = 98, r => r.match.gpu = {}, r => r.match.gpu = null,
  ]) {
    const r = fixture(); change(r);
    assert.equal(r.score().status, 'unresolved-present');
  }
});

test('reports unavailable native instrumentation, unobserved readbacks and incomplete GL slices separately', () => {
  const r = fixture();
  assert.equal(r.score().readback.status, 'no-native-gl-probe-evidence');
  assert.equal(r.score().readback.toFinish.observedWallMs, null);
  r.span('TraceGLAPI::glFlush', 80, 2);
  assert.equal(r.score().readback.status, 'no-observed-readback-in-swap');
  r.read(302, 0, { ph: 'B' });
  assert.equal(r.score().readback.status, 'ambiguous-readback-coverage');
  assert.equal(retainHarborPresentEvent({ name: 'TraceGLAPI::glReadPixels', ph: 'X', cat: 'fake' }), false);
  assert.equal(retainHarborPresentEvent({ name: 'GLES2::ReadPixels', ph: 'X', cat: 'gpu' }), false);
});

test('keeps native EGL swap and ANGLE robust readback separate and reports their union without duplicated nested wall time', () => {
  const r = fixture();
  r.span('TraceEGLAPI::eglSwapBuffersWithDamageKHR', 130, 400, { tdur: 40 });
  r.span('TraceGLAPI::glReadPixelsRobustANGLE', 140, 300, { tdur: 8 });
  r.read(200, 180);
  r.span('GLES2::ReadPixels', 350, 200);
  r.span('TraceEGLAPI::eglSwapInterval', 140, 400);
  const s = r.score();
  assert.equal(s.robustReadback.status, 'observed-robust-readback-in-swap');
  assert.equal(s.robustReadback.toFinish.observedWallMs, .3);
  assert.equal(s.robustReadback.longestCall.name, 'TraceGLAPI::glReadPixelsRobustANGLE');
  assert.equal(s.eglSwap.status, 'observed-egl-swap-in-swap');
  assert.equal(s.eglSwap.longestCall.name, 'TraceEGLAPI::eglSwapBuffersWithDamageKHR');
  assert.equal(s.eglSwap.toFinish.observedWallMs, .4);
  assert.equal(s.readback.toFinish.observedWallMs, .18);
  assert.equal(s.observedNativeCallUnion.toFinish.observedWallMs, .4);
  assert.equal(s.observedNativeCallUnion.toFinish.threadCpuMs, null);
  assert.equal(s.observedNativeCallUnion.toFinish.overlappingSpans, true);
});
