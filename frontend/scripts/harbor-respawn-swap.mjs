import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { retainChangedFrameEvent, summarizeChangedFramePipeline } from './changed-frame-pipeline.mjs';
import { summarizeOrbitPresentation } from './orbit-presentation.mjs';
import { isHarborSwapDependencyEvent, resolveHarborSwapDependency } from './harbor-swap-dependency.mjs';

import { retainHarborPresentEvent, summarizeHarborPresentGl } from './harbor-present-gl.mjs';

const contextName = 'GLContextEGL::MakeCurrent';
const us = ms => Math.round(ms * 1000);
const toMs = microseconds => microseconds / 1000;

function unionLength(intervals) {
  let total = 0, right = -Infinity;
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(start, right));
    right = Math.max(right, end);
  }
  return total;
}

// A thread clock covers a complete event. A clipped event can establish
// occupancy in the queue but cannot assign its CPU time to that interval.
export function summarizeContextActivation(events, gpu, startUs, endUs) {
  const wall = [], timedWall = [], cpu = [];
  for (const e of events) {
    if (e.name !== contextName || e.ph !== 'X' || e.pid !== gpu.pid || e.tid !== gpu.tid ||
        !Number.isFinite(e.ts) || !Number.isFinite(e.dur) || e.dur <= 0) continue;
    const start = Math.max(e.ts, startUs), end = Math.min(e.ts + e.dur, endUs);
    if (start >= end) continue;
    wall.push([start, end]);
    if (start === e.ts && end === e.ts + e.dur && Number.isFinite(e.tts) &&
        Number.isFinite(e.tdur) && e.tdur >= 0 && e.tdur <= e.dur) {
      timedWall.push([start, end]);
      cpu.push([e.tts, e.tts + e.tdur]);
    }
  }
  return { observedSpans: wall.length, observedWallMs: wall.length ? toMs(unionLength(wall)) : null,
    wholeTimedSpans: cpu.length, wholeTimedWallMs: cpu.length ? toMs(unionLength(timedWall)) : null,
    wholeThreadCpuMs: cpu.length ? toMs(unionLength(cpu)) : null };
}

function unresolved(reason) { return { status: 'unresolved-swap', reason }; }

export async function analyzeRespawnSwapTrace(tracePath, recovery, control) {
  const endpoint = recovery?.seatMirrorAndNeedleDom;
  const frame = recovery?.frames?.find(f => f.render === endpoint?.firstRender);
  if (recovery?.status !== 'captured' || endpoint?.status !== 'matched-first-qualifying-render' ||
      !frame?.matched || !frame.seat || !frame.mirror || !frame.originalNeedles)
    return unresolved('The first seated render with a fresh mirror and original needles lacks unique presentation feedback.');

  const anchor = 'orbit:confirmed-respawn:snapshot';
  const trial = { label: 'confirmed-respawn', firstMoveMark: anchor, firstChangedFrameMark: frame.marker };
  const marks = new Set([anchor, frame.marker]);
  if (control) {
    marks.add(control.trial.firstMoveMark);
    marks.add(control.trial.firstChangedFrameMark);
  }
  const events = [], pipelineEvents = [], animation = [], contexts = [], presentEvents = [];
  const driverCallsByThread = new Map();
  const raw = createReadStream(tracePath);
  const input = tracePath.endsWith('.gz') ? raw.compose(createGunzip()) : raw;
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      const event = JSON.parse(line);
      if (isHarborSwapDependencyEvent(event)) events.push(event);
      if (retainHarborPresentEvent(event)) presentEvents.push(event);
      // Count service tracing coverage without retaining every graphics call.
      if (event.ph === 'X' && event.cat?.split(',').includes('gpu') &&
          (event.name.startsWith('TraceGLAPI::') || event.name.startsWith('TraceEGLAPI::'))) {
        const key = event.pid + '/' + event.tid;
        driverCallsByThread.set(key, (driverCallsByThread.get(key) ?? 0) + 1);
      }
      if (event.name === contextName && event.ph === 'X') contexts.push(event);
      const retained = retainChangedFrameEvent(event);
      if (retained) pipelineEvents.push(retained);
      if (event.name === 'AnimationFrame' || event.name === 'AnimationFrame::Presentation' ||
          (retained && marks.has(event.name))) animation.push(event);
    }
  } finally {
    lines.close();
    input.destroy();
    raw.destroy();
  }

  const retained = { animation, pipelineEvents, events, contexts, presentEvents, driverCallsByThread };
  const result = scoreSwap(retained, trial, frame.presentation, frame.pipeline, endpoint.firstFrameId, endpoint.snapshotToPresentationMs);
  if (result.frameId) {
    result.render = frame.render;
    result.snapshotToFeedbackMs = frame.presentation.moveToBrowserPresentationMs;
  }
  // The final reference is a 16px 2D paint after the game document has been replaced.
  // Score its own native swap so it cannot supply a missing gameplay observation.
  if (control?.trial?.label === 'touch-empty-canvas' && control.trial.status === 'responded' &&
      control.presentation?.frameId && control.presentation.frameId !== result.frameId) {
    const ref = scoreSwap(retained, control.trial, control.presentation, control.pipeline,
      control.presentation.frameId, control.presentation.moveToBrowserPresentationMs);
    result.emptyCanvas = { status: ref.status, reason: ref.reason, frameId: ref.frameId ?? null,
      sourceFrame: ref.sourceFrame ?? null,
      renderToFeedbackMs: ref.frameId ? toMs(ref.feedbackUs - ref.renderUs) : null,
      postToFinishMs: ref.postSubmit?.postToFinishMs ?? null,
      readbackStatus: ref.postSubmit?.readback?.status ?? null,
      driverCallsOnGpuThread: ref.postSubmit?.observedDriverCallsOnGpuThread ?? null,
      readback: ref.postSubmit?.readback?.longestCall ?? null };
  }
  return result;
}

export function scoreSwap(retained, trial, expectedPresentation, expected, expectedId, expectedFeedbackMs) {
  const { animation, pipelineEvents, events, contexts, presentEvents, driverCallsByThread } = retained;
  // Rebuild the animation-frame and originating compositor identities directly
  // from the supplied trace. Similar intervals from a different run cannot qualify.
  const [presentation] = summarizeOrbitPresentation(animation, [trial]).cases;
  const [pipeline] = summarizeChangedFramePipeline(pipelineEvents, [presentation]).cases;
  const source = pipeline.originatingMainFrame;
  if (presentation.status !== 'matched-browser-frame' || presentation.frameId !== expectedId ||
      presentation.frameId !== expectedPresentation?.frameId || pipeline.frameId !== expected?.frameId ||
      pipeline.status !== 'matched-pipeline' || !pipeline.complete || pipeline.animationFramesSharingFeedback !== 1 ||
      source?.status !== 'matched-originating-main-frame' || !Number.isSafeInteger(source.sourceFrameNumber) ||
      source.sourceFrameNumber !== expected?.originatingMainFrame?.sourceFrameNumber ||
      source.sourceId !== expected.originatingMainFrame.sourceId || source.sequenceNumber !== expected.originatingMainFrame.sequenceNumber ||
      pipeline.sourceId !== expected.sourceId || pipeline.sequenceNumber !== expected.sequenceNumber ||
      presentation.moveToBrowserPresentationMs !== expectedFeedbackMs ||
      presentation.moveToRenderMarkMs !== expectedPresentation.moveToRenderMarkMs ||
      Object.entries(pipeline.intervalsMs).some(([key, value]) => expected.intervalsMs?.[key] !== value))
    return unresolved('The capture and game report do not identify the same presented scene and compositor frame.');

  const render = animation.find(e => e.name === trial.firstChangedFrameMark);
  const i = pipeline.intervalsMs;
  const receiveUs = render.ts + us(i.renderToSubmit) + us(i.submitToReceive);
  const drawUs = receiveUs + us(i.receiveToStartDraw);
  const feedbackUs = drawUs + us(i.startDrawToFeedback);
  const identity = { frameId: presentation.frameId, sourceFrame: source.sourceFrameNumber, renderUs: render.ts, receiveUs, drawUs, feedbackUs };
  const swap = resolveHarborSwapDependency(events, identity);
  const result = { ...swap, ...identity,
    drawToFeedbackMs: i.startDrawToFeedback };
  if (swap.status === 'matched-swap') {
    result.postSubmit = summarizeHarborPresentGl(presentEvents, swap, feedbackUs);
    result.postSubmit.observedDriverCallsOnGpuThread = driverCallsByThread.get(swap.gpu.pid + '/' + swap.gpu.tid) ?? 0;
    result.swapQueueMs = toMs(swap.taskStartUs - swap.sendUs);
    result.queuedContextActivation = summarizeContextActivation(contexts, swap.gpu, swap.sendUs, swap.taskStartUs);
    if (Number.isFinite(swap.swapCallUs))
      result.preSwapContextActivation = summarizeContextActivation(contexts, swap.gpu, swap.taskStartUs, swap.swapCallUs);
  }
  return result;
}
