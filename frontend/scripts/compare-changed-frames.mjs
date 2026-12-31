import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const arms = ['baseline', 'observed', 'drain', 'drain', 'observed', 'baseline'];
const labels = ['touch-first-impact', 'touch-settled-wreck', 'touch-healthy-exterior', 'touch-empty-canvas'];
const nonnegative = value => Number.isFinite(value) && value >= 0;
const format = value => Number.isFinite(value) ? value.toFixed(1) : '—';
const exactlyOne = (list, predicate) => {
  const found = list.filter(predicate);
  return found.length === 1 ? found[0] : null;
};

export function changedFrameConditions(data) {
  const { frameDelivery, drainFrameBacklog, framePipelineOnly, ...settings } = data.settings;
  const { build, frameGpuObserver, ...inputs } = data.source;
  const { processes, canvas, syntheticPointerActionsEnabled } = data.inputControls;
  assert(settings.touchOrbit && settings.inputLatency && settings.multiprocess && settings.coldFirstRecoveryOnly &&
    !settings.firstExterior && !settings.routeChallenge && !settings.synchronousGpu && data.anchor === 'fatal-snapshot',
  'Require the cold fatal-snapshot touch replay');
  assert(processes.mode === 'standard-multiprocess' && processes.separateRenderer && processes.separateGpu &&
    syntheticPointerActionsEnabled === false, 'Require the standard Chromium process layout and input route');
  assert(build.sourceReceiptSha256 && build.bundleReceiptSha256 && build.productionParity?.verifiedInputs > 0 &&
    build.productionParity.commit === data.environment.productionBase && inputs.framePipelineAnalysis?.sha256 &&
    inputs.map?.sha256 && inputs.brz?.sha256 && inputs.hero?.sha256 && inputs.roads?.length === 6,
  'Missing production, bundle, analysis or real asset receipt');
  assert(canvas.bufferWidth > 0 && canvas.bufferHeight > 0 && data.dx > 0 && data.angleThresholdRadians > 0,
    'Missing canvas or stimulus');
  const { map, world, visual, fallback } = data.roads.wreck;
  assert(map === 'harbor_gate' && visual > 0 && fallback === 0, 'Expected authored Harbor roads');
  const views = {};
  for (const label of ['wreck', 'healthy']) {
    const road = data.roads[label], home = data.controls[label].frames.at(-1);
    assert(road.scene && home.camera && road.scene === data.roads.wreck.scene && home.scene === road.scene &&
      home.camera === data.controls.wreck.frames.at(-1).camera, 'Scene and camera identity diverged');
    assert.deepEqual([road.map, road.world, road.visual, road.fallback], [map, world, visual, fallback], 'Road inventory diverged');
    const pose = [home.x, home.y, home.z, Math.sin(home.lookYaw), Math.cos(home.lookYaw)];
    assert(pose.every(Number.isFinite), 'Missing stationary exterior camera transform');
    views[label] = { body: home.body, mode: home.mode, defeated: home.defeated,
      cameraPose: pose.map(value => Number(value.toFixed(6)) || 0) };
  }
  return { inputs, sourceReceipt: build.sourceReceiptSha256, bundleReceipt: build.bundleReceiptSha256,
    productionParity: build.productionParity, environment: data.environment, settings, canvas, point: data.point, dx: data.dx,
    angleThresholdRadians: data.angleThresholdRadians, map, world, visual, fallback, views };
}

function fenceWindow(fence, renderAt) {
  if (!fence) return null;
  const offset = time => Number.isFinite(time) && time >= renderAt ? time - renderAt : null;
  return { status: fence.status, lastTimeoutMs: offset(fence.lastTimeoutAt), observedSignalMs: offset(fence.observedAt) };
}

function summarizeCase(data, arm, run, trial, capture) {
  const { label, firstChangedFrameMark, firstMoveMark } = trial;
  const row = { arm, run, label, status: trial.status };
  const move = exactlyOne(capture.events, event => event.mark === firstMoveMark && event.type === 'pointermove' && event.trusted && event.canvas);
  const frame = exactlyOne(capture.frames, frame => frame.mark === firstChangedFrameMark);
  const feedback = exactlyOne(data.presentation.cases, item => item.label === label);
  if (trial.status !== 'responded' || !firstChangedFrameMark || !firstMoveMark || !move || !frame ||
      move.at !== trial.firstMoveAt || frame.at < move.at) return { ...row, status: 'no-unique-changed-render' };
  const inGame = label !== 'touch-empty-canvas';
  if (inGame) {
    const home = data.controls[label === 'touch-healthy-exterior' ? 'healthy' : 'wreck'].frames.at(-1);
    assert(frame.scene === home.scene && frame.camera === home.camera && frame.render === trial.firstChangedFrame,
      label + ' diverged from scored render');
    if (Number.isFinite(frame.finishedAt) && frame.finishedAt >= frame.at) row.renderCallMs = frame.finishedAt - frame.at;
  }
  if (arm === 'baseline' && inGame) {
    const queue = exactlyOne(data.presentation.changedFrameWebglQueue?.cases ?? [], item => item.label === label);
    row.batchStatus = queue?.status ?? 'unavailable';
    if (queue?.frameMark === firstChangedFrameMark && ['matched', 'partially-matched'].includes(queue.status) &&
        queue.distinctWebglHandlers === 1 && queue.batches?.length > 0 && queue.batches.length === queue.verifiedWebglBatches) {
      row.batches = queue.batches.length;
      row.rendererFlushes = queue.rendererFlushes;
      const first = queue.batches[0];
      if (nonnegative(first.clientToServiceFlowMs)) row.firstBatchWaitMs = first.clientToServiceFlowMs;
      row.priorBatches = queue.firstBatchPriorWork?.earlierClientBatches;
      row.priorSceneBatches = queue.firstBatchPriorWork?.earlierSceneBatches;
      row.priorScenes = queue.firstBatchPriorWork?.distinctEarlierSceneRenders;
      if (queue.firstBatchMakeCurrent?.status === 'observed-service-thread')
        row.makeCurrentMs = queue.firstBatchMakeCurrent.unionMs;
    } else if (queue && queue.frameMark !== firstChangedFrameMark) row.batchStatus = 'different-render';
  }
  if (arm !== 'baseline' && inGame) {
    const gpu = exactlyOne(data.frameGpu.trials, item => item.label === label);
    const raw = capture.frameGpu;
    row.gpuStatus = gpu?.status ?? 'missing';
    if (gpu?.status === 'matched-render' && gpu.firstChangedFrameMark === firstChangedFrameMark &&
        gpu.observedFrameMark === firstChangedFrameMark && raw?.frameMark === firstChangedFrameMark && raw.status === 'bracketed') {
      row.gpuJoined = true;
      row.timerStatus = raw.elapsed?.status ?? 'missing';
      if (row.timerStatus === 'available' && nonnegative(raw.elapsed.milliseconds)) row.webglMs = raw.elapsed.milliseconds;
      if (arm === 'drain' && raw.drain?.status === 'completed' && nonnegative(gpu.drainMs)) {
        row.drainMs = gpu.drainMs;
        row.drainMethod = raw.drain.method;
      }
      row.pre = fenceWindow(raw.pre, frame.at);
      row.post = fenceWindow(raw.post, frame.at);
    } else if (gpu?.status === 'matched-render') row.gpuStatus = 'different-render-or-incomplete-bracket';
  }
  if (feedback?.status !== 'matched-browser-frame' || feedback.firstChangedFrameMark !== firstChangedFrameMark ||
      feedback.firstMoveMark !== firstMoveMark || !nonnegative(feedback.renderMarkToPresentationMs))
    return { ...row, status: 'no-unique-presentation' };
  row.renderToFeedbackMs = feedback.renderMarkToPresentationMs;
  const pipeline = exactlyOne(data.presentation.changedFramePipeline.cases, item => item.label === label);
  if (pipeline?.status !== 'matched-pipeline' || !feedback.frameId || pipeline.frameId !== feedback.frameId ||
      pipeline.renderToFeedbackMs !== row.renderToFeedbackMs)
    return { ...row, status: pipeline?.status === 'matched-pipeline' ? 'inconsistent-frame-identity' : pipeline?.status ?? 'no-pipeline' };
  row.status = 'matched-pipeline';
  row.intervalsMs = pipeline.intervalsMs;
  row.nativeStageMs = pipeline.nativeStageMs;
  const originating = pipeline.originatingMainFrame;
  if (originating?.status === 'matched-originating-main-frame') row.originatingMs = originating.intervalsMs;
  for (const time of Object.values({ ...row.intervalsMs, ...row.nativeStageMs, ...row.originatingMs }))
    assert(time === null || nonnegative(time), 'Invalid pipeline interval');
  return row;
}

export function compareChangedFrames(reports) {
  assert.equal(reports.length, arms.length, 'Require six mirrored runs: baseline, observed, drain, drain, observed, baseline');
  const reference = changedFrameConditions(reports[0]), observed = reports[1].source.frameGpuObserver;
  assert(observed?.sha256, 'Missing WebGL observer receipt');
  const scenes = new Set(), rows = [];
  for (const [index, data] of reports.entries()) {
    const arm = arms[index], run = index < 3 ? 1 : 2;
    assert.deepEqual(changedFrameConditions(data), reference, arm + ' changed the environment, build, assets or stimulus');
    assert(!scenes.has(data.roads.wreck.scene), 'A repeated world instance cannot count as a fresh run');
    scenes.add(data.roads.wreck.scene);
    assert.deepEqual([data.settings.frameDelivery, data.settings.framePipelineOnly, data.settings.drainFrameBacklog],
      [arm !== 'baseline', arm === 'baseline', arm === 'drain'], 'Measurements must be in mirrored arm order');
    if (arm !== 'baseline') {
      assert.deepEqual(data.source.frameGpuObserver, observed, 'WebGL observer bytes must match');
      assert.equal(data.frameGpu?.drainRequested, arm === 'drain', 'Wrong WebGL intervention');
    } else assert(!data.source.frameGpuObserver && !data.frameGpu && data.captures.every(c => !c.frameGpu),
      'Baseline must exclude the WebGL observer');
    const empty = data.inputControls.reference;
    if (arm === 'baseline') assert(empty?.trial && empty.capture, 'Baseline requires the unloaded 2D canvas reference');
    const trials = empty ? [...data.trials, empty.trial] : data.trials;
    const captures = empty ? [...data.captures, empty.capture] : data.captures;
    const expected = empty ? labels : labels.slice(0, -1);
    assert.deepEqual(trials.map(row => row.label), expected);
    assert.deepEqual(captures.map(row => row.label), expected);
    for (const [i, trial] of trials.entries()) rows.push(summarizeCase(data, arm, run, trial, captures[i]));
  }
  const cold = rows.filter(row => row.label === labels[0]);
  for (const row of cold) {
    assert(row.status === 'matched-pipeline' && nonnegative(row.intervalsMs.renderToSubmit) && nonnegative(row.renderCallMs),
      row.arm + ' ' + row.run + ' missing a cold changed-render/pipeline match (' + row.status + ')');
    if (row.arm !== 'baseline') assert(row.gpuJoined, row.arm + ' ' + row.run + ' missing a cold changed-render WebGL bracket');
    if (row.arm === 'drain') assert(nonnegative(row.drainMs), 'Missing confirmed cold pre-render drain');
  }
  return { productionBase: reference.environment.productionBase, rows };
}

export function changedFrameTable({ productionBase, rows }) {
  const lines = ['## Harbor changed-frame delivery', '', 'Production reference `' + productionBase + '`. Times are milliseconds. Each run used a fresh browser. Rows follow execution order.', '',
    '| Arm / run | Gesture | Trace match | Scene render call | Render → submit | Submit → receive | Receive → draw | Draw → feedback | Render → feedback | WebGL timer | Pre-render drain |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  for (const row of rows) {
    const native = row.intervalsMs ?? {};
    lines.push('| ' + [row.arm + ' ' + row.run, row.label, row.status, ...[row.renderCallMs, native.renderToSubmit, native.submitToReceive,
      native.receiveToStartDraw, native.startDrawToFeedback, row.renderToFeedbackMs, row.webglMs, row.drainMs].map(format)].join(' | ') + ' |');
  }
  lines.push('', '### Uninstrumented WebGL command flow', '',
    'The first wait starts at the earliest verified renderer flush inside the changed scene call and ends at receipt of its exact flow on the GPU service. A partially matched row measures only the identified batches.', '',
    'Older batches were issued before the changed render and reached the same WebGL handler during the first verified batch’s wait. The prior-scene subset also has exact application render start and return marks. Context-switch time is wall time within that first wait.', '',
    '| Run | Gesture | Service trace | Verified batches / renderer flushes | First verified batch wait | Earlier batches | Batches from identified prior scenes | Prior scene renders | Context-switch time |',
    '| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of rows.filter(row => row.arm === 'baseline' && row.label !== 'touch-empty-canvas'))
    lines.push('| ' + [row.run, row.label, row.batchStatus ?? 'unavailable', row.batches ? row.batches + ' / ' + row.rendererFlushes : '—',
      format(row.firstBatchWaitMs), row.priorBatches ?? '—', row.priorSceneBatches ?? '—', row.priorScenes ?? '—',
      format(row.makeCurrentMs)].join(' | ') + ' |');
  lines.push('', '### Cold-impact native stages', '',
    '| Arm / run | Render → commit end | Commit end → activation end | Activation end → submit | Draw → swap start | Swap start → end | Swap end → feedback |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of rows.filter(row => row.label === labels[0])) {
    const origin = row.originatingMs ?? {}, native = row.nativeStageMs ?? {};
    lines.push('| ' + [row.arm + ' ' + row.run, ...[origin.renderToCommitEnd, origin.commitEndToActivationEnd, origin.activationEndToSubmit,
      native.startDrawToSwapStart, native.swapStartToSwapEnd, native.swapEndToFeedback].map(format)].join(' | ') + ' |');
  }
  lines.push('', '### WebGL fence observations', '',
    'Times are relative to the changed render mark. Each pair gives the last observed timeout and the first observed signal. Browser timer scheduling can delay either observation.', '',
    '| Arm / run | Gesture | GPU match | Timer | Drain method | Before render, last timeout / signal | After render, last timeout / signal |',
    '| --- | --- | --- | --- | --- | ---: | ---: |');
  const fence = row => row ? format(row.lastTimeoutMs) + ' / ' + format(row.observedSignalMs) + ' (' + row.status + ')' : '—';
  for (const row of rows.filter(row => row.arm !== 'baseline' && row.label !== 'touch-empty-canvas'))
    lines.push('| ' + [row.arm + ' ' + row.run, row.label, row.gpuJoined ? 'matched' : row.gpuStatus ?? 'unavailable',
      row.timerStatus ?? 'unavailable', row.drainMethod ?? '—', fence(row.pre), fence(row.post)].join(' | ') + ' |');
  lines.push('', 'The scene render call includes the diagnostic drain when enabled. The WebGL timer brackets commands submitted for the measured scene call. Its duration and the fence observations can overlap Chromium intervals. Dashes mark unavailable or inapplicable observations. The empty 2D canvas has no WebGL probe. Two repeated SwiftShader runs per arm describe this browser fixture. Physical display timing requires a separate measurement.');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  assert.equal(files.length, arms.length, 'Pass six touch-orbit.json paths in baseline, observed, drain, drain, observed, baseline order');
  const reports = await Promise.all(files.map(async path => JSON.parse(await readFile(path, 'utf8'))));
  console.log(changedFrameTable(compareChangedFrames(reports)));
}
