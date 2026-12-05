import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePixelExperiment, pixelTable, compareRespawnViz, coverageFor, measureRespawn, respawnVizTable } from '../scripts/compare-respawn-viz.mjs';

function receipt() {
  return {
    label: 'confirmed-respawn', anchor: 'confirmed-safe-spawn-snapshot', status: 'matched-visible-recovery',
    snapshotToRenderStartMs: 10, snapshotToRenderEndMs: 20, snapshotToPresentationMs: 82,
    receipt: { snapshotMark: 'orbit:confirmed-respawn:snapshot' }, firstChangedFrameMark: 'orbit:confirmed-respawn:frame:42',
    presentation: { label: 'confirmed-respawn', status: 'matched-browser-frame', frameId: 'f1',
      firstMoveMark: 'orbit:confirmed-respawn:snapshot', firstChangedFrameMark: 'orbit:confirmed-respawn:frame:42',
      renderMarkToPresentationMs: 62, moveToBrowserPresentationMs: 82 },
    changedFramePipeline: { label: 'confirmed-respawn', status: 'matched-pipeline', complete: true, frameId: 'f1', renderToFeedbackMs: 62,
      intervalsMs: { renderToSubmit: 12, submitToReceive: 1, receiveToStartDraw: 24, startDrawToFeedback: 25 }, originatingMainFrame: {
      status: 'matched-originating-main-frame', reporterState: 'STATE_PRESENTED_ALL' } },
    vizDisplay: { status: 'matched-receipt-to-display-draw', receiveToDrawMs: 24, priorSwap: {
      status: 'matched-previous-display-swap', pendingOverlapMs: 0, postSubmitToFinishMs: 2, ackToDrawMs: 25,
      feedback: { status: 'matched-renderer-presentation' }, feedbackToDrawMs: -1.25 },
      scheduler: { deadlineOffsetMs: -0.5, throttledCount: 0, deadlineCount: 1 } },
  };
}

test('pairs a healthy respawn render with its own frame and separates optional display matches', () => {
  const r = receipt();
  const measured = measureRespawn(r);
  assert.equal(measured.presentationStatus, 'matched-originating-frame');
  assert.equal(measured.frameId, 'f1');
  assert.equal(measured.anchorToPresentationMs, 82);
  assert.deepEqual(measured.vizDisplay, r.vizDisplay);
  delete r.vizDisplay;
  assert.equal(measureRespawn(r).anchorToPresentationMs, 82);
  assert.equal(measureRespawn(r).vizDisplay, undefined);
});

test('retains a verified cockpit render when presentation feedback is missing', () => {
  const r = receipt();
  r.status = 'unmatched-restored-cockpit-presentation';
  delete r.presentation;
  const measured = measureRespawn(r);
  assert.equal(measured.snapshotToRenderEndMs, 20);
  assert.equal(measured.anchorToPresentationMs, undefined);
  assert.equal(measured.vizDisplay, undefined);
});

test('rejects mismatched frames, partial presentations, invalid anchors and out-of-order response times', () => {
  for (const change of [
    r => { r.anchor = 'timeout'; }, r => { r.presentation.frameId = 'other'; },
    r => { r.changedFramePipeline.originatingMainFrame.reporterState = 'STATE_PRESENTED_PARTIAL'; },
    r => { r.changedFramePipeline.status = 'ambiguous'; }, r => { r.presentation.firstChangedFrameMark = 'different'; },
    r => { r.presentation.renderMarkToPresentationMs = 40; }, r => { r.changedFramePipeline.complete = false; }, r => { r.snapshotToRenderStartMs = -1; },
    r => { r.snapshotToRenderEndMs = 9; }, r => { r.snapshotToPresentationMs = 19; },
  ]) {
    const r = receipt();
    change(r);
    const measured = measureRespawn(r);
    assert.equal(measured.presentationStatus, 'unverified-respawn-frame');
    assert.equal(measured.anchorToPresentationMs, undefined);
    assert.equal(measured.vizDisplay, undefined);
  }
  assert.equal(measureRespawn()?.presentationStatus, 'missing-respawn');
});

test('counts exact visible presentations independently of acknowledgments and leaves unknown and zero distinct', () => {
  const respawn = measureRespawn(receipt());
  const settled = { label: 'settled', presentationStatus: 'missing-presentation', anchor: 'first-trusted-pointer-move',
    previousFrameAckViz: { status: 'matched-receipt-to-display-draw' } };
  const impact = { label: 'impact', presentationStatus: 'matched-originating-frame', anchor: 'fatal-snapshot',
    anchorToPresentationMs: 1500, previousFrameAckViz: { status: 'ambiguous' } };
  const rows = [{ repetition: 1, impact, settled, respawn }];
  const coverage = coverageFor(rows);
  assert.equal(coverage.presentations, 2);
  assert.equal(coverage.pairedImpactAndRespawn, 1);
  assert.deepEqual(coverage.visibleDisplay, { expected: 3, receiptToDraw: 1, previousSwap: 1 });
  assert.deepEqual(coverage.previousSubmissionDisplay, { expected: 2, receiptToDraw: 1, previousSwap: 0 });
  const text = respawnVizTable({ productionBase: 'test', chromium: '1', rows, coverage });
  assert.match(text, /Respawn \| Visible camera frame \| matched-receipt-to-display-draw \| 24\.00 \| — \| -0\.50 \| 0 \| 1/);
  assert.match(text, /matched-previous-display-swap \| 0\.00 \| 25\.00 \| matched-renderer-presentation \| -1\.25/);
  assert.match(text, /Settled swipe \| Previous frame’s ACK draw \| matched-receipt-to-display-draw/);
  assert.match(text, /Respawn \| Visible camera frame \| Previous \| — \| — \| — \| 2\.00 \| —/);
  assert.match(text, /Respawn \| 12\.00 \| — \| 1\.00 \| 24\.00 \| 25\.00/);
  assert.doesNotMatch(text, /Respawn \| Previous frame/);
});

test('requires two fresh pairs and explicit opt-in to both measurements', () => {
  assert.throws(() => compareRespawnViz([]), /Two independent/);
  assert.throws(() => compareRespawnViz([{ settings: { drawSchedulerAudit: true } }, {}]), /Require the respawn/);
});

function pixelReports() {
  const hash = { sha256: 'digest' };
  const source = Object.fromEntries(['harbor-respawn', 'harbor-viz-display', 'harbor-draw-scheduler', 'harbor-draw-decisions',
    'harbor-draw-ack', 'harbor-host-clock', 'harbor-visual-state', 'framePipelineAnalysis', 'inputRouteLauncher', 'brz', 'hero', 'map'].map(name => [name, hash]));
  source.roads = Array(6).fill(hash);
  source.build = { sourceReceiptSha256: 'inputs', bundleReceiptSha256: 'bundle', productionParity: { verifiedInputs: 10, commit: 'ref' } };
  return [.5, .25, .25, .5].map((dpr, index) => {
    const scene = 'scene-' + index, body = [1, 2, 3];
    const respawn = receipt();
    respawn.seatReference = [1, 4 + Number.EPSILON * index, 3];
    respawn.receipt.body = body;
    respawn.vizDisplay.swap = { status: 'matched-buffer-swap-flow', postSubmitToFinishMs: 100 * dpr };
    return {
      source: structuredClone(source), environment: { productionBase: 'ref', chromium: '151', playwright: '1.62' },
      settings: { dpr, firstExterior: false, routeChallenge: false, respawnVizAudit: true, drawSchedulerAudit: true,
        visualStateAudit: true, inputLatency: true, multiprocess: true, touchOrbit: true, coldFirstRecoveryOnly: true },
      anchor: 'fatal-snapshot', dx: 96, angleThresholdRadians: .01, point: { x: 100, y: 110 },
      inputControls: { canvas: { bufferWidth: 844 * dpr, bufferHeight: Math.floor(390 * dpr), cssWidth: 844, cssHeight: 390 },
        processes: { mode: 'standard-multiprocess', separateRenderer: true, separateGpu: true }, syntheticPointerActionsEnabled: false },
      roads: { wreck: { map: 'harbor_gate', world: 7, scene, visual: 10, fallback: 0 } },
      controls: { wreck: { frames: [{ x: 1, y: 2, z: 3, lookYaw: 1, body, camera: 'eye', scene, mode: 'DEFAULT', defeated: true, connected: true }] } },
      presentation: { inputLatency: { routes: { emulatedForwards: 6, syntheticPlatformDispatches: 0, syntheticGestureRuns: 0 } } }, respawn,
    };
  });
}

test('pixel experiment keeps unmatched gestures and only compares an identified visible frame’s own swap', () => {
  const reports = pixelReports();
  reports[1].respawn.vizDisplay.swap.status = 'no-complete-buffer-swap-flow';
  const { standard, reduced, experiment } = comparePixelExperiment(reports);
  assert.equal(standard.coverage.presentations, 2);
  assert.equal(reduced.coverage.presentations, 2);
  assert.equal(experiment.standardSize.pixels, 422 * 195);
  assert.equal(experiment.reducedSize.pixels, 211 * 97);
  assert.equal(experiment.rows[0].standard.anchorToPresentationMs, undefined);
  assert.equal(experiment.rows[2].standard.ownPostSubmitToFinishMs, 50);
  assert.equal(experiment.rows[2].reduced.ownPostSubmitToFinishMs, null);
  assert.equal(experiment.rows[5].reduced.ownPostSubmitToFinishMs, 25);
  assert.match(pixelTable(experiment), /211 × 97/);
  assert.match(pixelTable(experiment), /82\.00 \| 82\.00 \| 50\.00 \| —/);
});

test('rejects ineffective DPR changes, reused scenes, and source, pose, stimulus or CSS differences between arms', () => {
  for (const change of [
    r => { r[1].inputControls.canvas.bufferWidth = 422; },
    r => { for (const i of [1, 2]) r[i].inputControls.canvas.cssWidth = 845; },
    r => { for (const i of [1, 2]) r[i].source.build.bundleReceiptSha256 = 'different'; },
    r => { for (const i of [1, 2]) r[i].dx++; },
    r => { for (const i of [1, 2]) r[i].respawn.seatReference[0]++; },
    r => { r[1].roads.wreck.scene = r[0].roads.wreck.scene; r[1].controls.wreck.frames[0].scene = r[0].roads.wreck.scene; },
    r => { [r[0], r[1]] = [r[1], r[0]]; },
  ]) {
    const reports = pixelReports();
    change(reports);
    assert.throws(() => comparePixelExperiment(reports));
  }
});
