import assert from 'node:assert/strict';
import test from 'node:test';
import { changedFrameTable, compareChangedFrames } from '../scripts/compare-changed-frames.mjs';

const labels = ['touch-first-impact', 'touch-settled-wreck', 'touch-healthy-exterior', 'touch-empty-canvas'];
const arms = ['baseline', 'observed', 'drain', 'drain', 'observed', 'baseline'];
const digest = { sha256: 'test-digest' };

function fixture() {
  return arms.map((arm, i) => {
    const scene = 'scene-' + i, camera = 'camera-' + i;
    const trials = labels.map(label => ({ label, status: 'responded', firstMoveAt: 8, firstMoveMark: label + '-move',
      firstChangedFrameMark: label + '-frame', firstChangedFrame: 1 }));
    const captures = trials.map(trial => ({ label: trial.label, events: [{ mark: trial.firstMoveMark, type: 'pointermove',
      trusted: true, canvas: true, at: 8 }], frames: [{ mark: trial.firstChangedFrameMark, at: 10, finishedAt: 13, render: 1, scene, camera }] }));
    const presented = trials.map(trial => ({ ...trial, frameId: 'feedback-' + trial.label,
      status: 'matched-browser-frame', renderMarkToPresentationMs: 900 }));
    const pipeline = presented.map(row => ({ label: row.label, frameId: row.frameId, status: 'matched-pipeline',
      renderToFeedbackMs: 900, intervalsMs: { renderToSubmit: 100, submitToReceive: 20, receiveToStartDraw: 400,
        startDrawToFeedback: 380 }, nativeStageMs: { startDrawToSwapStart: null } }));
    const home = { body: [0, 0, 0], x: 0, y: 2, z: 5.6, lookYaw: 0, camera, scene, mode: 'DEFAULT', defeated: true };
    const road = { map: 'harbor_gate', world: 7, visual: 127, fallback: 0, scene };
    const data = { anchor: 'fatal-snapshot', point: { x: 280, y: 100 }, dx: 96, angleThresholdRadians: Math.PI / 360,
      settings: { touchOrbit: true, inputLatency: true, multiprocess: true, coldFirstRecoveryOnly: true,
        frameDelivery: arm !== 'baseline', framePipelineOnly: arm === 'baseline', drainFrameBacklog: arm === 'drain' },
      environment: { productionBase: 'commit', chromiumArguments: ['--use-angle=swiftshader'] },
      source: { build: { productionParity: { commit: 'commit', verifiedInputs: 100 }, sourceReceiptSha256: 'src', bundleReceiptSha256: 'build' },
        framePipelineAnalysis: digest, map: digest, brz: digest, hero: digest, roads: Array(6).fill(digest) },
      inputControls: { processes: { mode: 'standard-multiprocess', separateRenderer: true, separateGpu: true },
        canvas: { bufferWidth: 422, bufferHeight: 195 }, syntheticPointerActionsEnabled: false,
        reference: { trial: trials[3], capture: captures[3] } },
      trials: trials.slice(0, 3), captures: captures.slice(0, 3), presentation: { cases: presented, changedFramePipeline: { cases: pipeline } },
      roads: { wreck: road, healthy: road }, controls: { wreck: { frames: [home] }, healthy: { frames: [{ ...home, defeated: false }] } } };
    if (arm !== 'baseline') {
      data.source.frameGpuObserver = digest;
      data.frameGpu = { drainRequested: arm === 'drain', trials: data.trials.map(({ label, firstChangedFrameMark }, index) => {
        const raw = { status: 'bracketed', frameMark: firstChangedFrameMark, elapsed: { status: 'available', milliseconds: 12 },
          pre: { status: 'signaled', lastTimeoutAt: 15, observedAt: 16 }, post: { status: 'signaled', lastTimeoutAt: null, observedAt: 30 } };
        if (arm === 'drain') raw.drain = { status: 'completed', method: 'finish-and-read-pixel' };
        captures[index].frameGpu = raw;
        return { status: 'matched-render', label, firstChangedFrameMark, observedFrameMark: firstChangedFrameMark,
          drainMs: arm === 'drain' ? 2 : null };
      }) };
    }
    return data;
  });
}

test('reports independent mirrored controls, exact frame intervals and overlapping WebGL observations', () => {
  const reports = fixture();
  reports[2].captures[0].frameGpu.elapsed = { status: 'disjoint', milliseconds: 9999 };
  const result = compareChangedFrames(reports);
  assert.equal(result.rows.length, 24);
  const cold = result.rows.filter(row => row.label === labels[0]);
  assert.deepEqual(cold.map(row => row.arm), arms);
  assert.equal(cold[0].webglMs, undefined);
  assert.equal(cold[1].webglMs, 12);
  assert.equal(cold[2].webglMs, undefined);
  assert.equal(cold[2].drainMs, 2);
  assert.equal(cold[2].pre.observedSignalMs, 6);
  assert.equal(cold[2].post.lastTimeoutMs, null);
  assert.equal(cold[2].nativeStageMs.startDrawToSwapStart, null);
  assert.match(changedFrameTable(result), /finish-and-read-pixel/);
  assert.match(changedFrameTable(result), /disjoint/);
});

test('reports missing control substages and protects render, move, feedback and pipeline identity', () => {
  const reports = fixture();
  reports[0].presentation.changedFramePipeline.cases[0].intervalsMs.receiveToStartDraw = null;
  reports[1].frameGpu.trials[1].observedFrameMark = 'other';
  reports[3].presentation.cases[2].firstMoveMark = 'other-move';
  reports[4].presentation.changedFramePipeline.cases[3].frameId = 'other-feedback';
  const { rows } = compareChangedFrames(reports);
  assert.equal(rows[0].intervalsMs.receiveToStartDraw, null);
  assert.equal(rows[5].gpuJoined, undefined);
  assert.equal(rows[5].webglMs, undefined);
  assert.equal(rows[14].status, 'no-unique-presentation');
  assert.equal(rows[19].status, 'inconsistent-frame-identity');
  assert.equal(rows[19].intervalsMs, undefined);
});

test('supports in-world finish for GPU arms and exact service flows and native substages in either reference', () => {
  const reports = fixture();
  for (const r of reports.slice(1, 5)) delete r.inputControls.reference;
  const coldQueue = { label: labels[0], frameMark: labels[0] + '-frame', status: 'partially-matched', distinctWebglHandlers: 1,
    rendererFlushes: 3, verifiedWebglBatches: 1, batches: [{ clientToServiceFlowMs: 185.1 }] };
  reports[0].presentation.changedFrameWebglQueue = { cases: [coldQueue] };
  reports[5].presentation.changedFrameWebglQueue = { cases: [{ ...coldQueue, frameMark: 'other-render' }] };
  reports[0].presentation.changedFramePipeline.cases[0].originatingMainFrame = { status: 'matched-originating-main-frame',
    intervalsMs: { renderToCommitEnd: 20, commitEndToActivationEnd: 50, activationEndToSubmit: 30 } };
  const result = compareChangedFrames(reports);
  assert.equal(result.rows.length, 20);
  const cold = result.rows.filter(row => row.label === labels[0]);
  assert.equal(cold[0].firstBatchWaitMs, 185.1);
  assert.equal(cold[0].originatingMs.commitEndToActivationEnd, 50);
  assert.equal(cold[5].firstBatchWaitMs, undefined);
  assert.equal(cold[5].batchStatus, 'different-render');
  delete reports[0].inputControls.reference;
  assert.throws(() => compareChangedFrames(reports), /unloaded 2D canvas/);
});

test('requires comparable measurements and two independent cold repetitions per arm', () => {
  const reject = mutate => {
    const reports = fixture();
    mutate(reports);
    assert.throws(() => compareChangedFrames(reports));
  };
  reject(r => { r[0] = r[5]; });
  reject(r => { [r[0], r[1]] = [r[1], r[0]]; });
  reject(r => { r[1].source.build.bundleReceiptSha256 = 'different'; });
  reject(r => { r[5].environment.chromiumArguments = ['--single-process']; });
  reject(r => { r[2].inputControls.canvas.bufferWidth = 512; });
  reject(r => { r[2].controls.healthy.frames[0].x = 4; });
  reject(r => { r[1].captures[0].frameGpu.frameMark = 'different'; });
  reject(r => { r[3].captures[0].frameGpu.drain.status = 'unconfirmed'; });
  reject(r => { r[2].presentation.changedFramePipeline.cases[0].status = 'no-exact-pipeline-reporter'; });
});
