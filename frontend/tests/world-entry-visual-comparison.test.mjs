import assert from 'node:assert/strict';
import test from 'node:test';
import { compareVisualState, visualStateTable } from '../scripts/compare-visual-state.mjs';

const mirrored = ['default-impact', 'synthetic-impact', 'default-ready', 'synthetic-ready',
  'synthetic-ready', 'default-ready', 'synthetic-impact', 'default-impact'];

function fixture(arm, n) {
  const [route, anchor] = arm.split('-');
  const ready = anchor === 'ready', synthetic = route === 'synthetic';
  const digest = { sha256: 'fixture-digest' }, scene = 'scene-' + n, camera = 'camera-' + n;
  const home = { scene, camera, mode: 'DEFAULT', x: 0, y: 2, z: 3, lookYaw: Math.PI, body: [0, 0, 0],
    visible: true, covered: false, loading: false, overlay: null, defeated: true, connected: true, orbitEnabled: true, radius: 5 };
  const coldLabel = ready ? 'touch-first-ready-exterior' : 'touch-first-impact';
  const cases = [], pipeline = [], native = [], visual = [], hosts = [], captures = [], trials = [];
  for (const [i, label] of [coldLabel, 'touch-settled-wreck'].entries()) {
    const entered = { ...home, at: 106, mark: label + '-ready', render: 1 };
    const changed = { ...home, at: 131, mark: label + '-render', render: 3 };
    const move = { at: 129, mark: label + '-move', type: 'pointermove', isPrimary: true, trusted: true, pointerType: 'touch', canvas: true };
    const frameId = 'frame-' + n + '-' + i;
    captures.push({ label, events: [move], frames: [entered, changed], impactAt: i ? undefined : 100,
      readyFrame: ready && !i ? entered : null, commandRoundTripMs: { touchMove: 21 } });
    trials.push({ label, status: 'responded', delivery: 'complete', fullSwipe: true, touchEnded: true, canceled: false,
      firstMoveMark: move.mark, firstMoveAt: move.at, firstChangedFrameMark: changed.mark, firstChangedFrame: 3,
      impactToDownMs: i ? null : 22, downBeforeFirstObservedExterior: i ? null : false });
    cases.push({ label, firstMoveMark: move.mark, firstChangedFrameMark: changed.mark,
      status: 'matched-browser-frame', frameId, moveToBrowserPresentationMs: 30, renderMarkToPresentationMs: 28 });
    pipeline.push({ label, status: 'matched-pipeline', frameId, renderToFeedbackMs: 28,
      originatingMainFrame: { status: 'matched-originating-main-frame', reporterState: 'STATE_PRESENTED_ALL' } });
    native.push({ label, firstMoveMark: move.mark, status: 'matched-input-stages', generationToDomMs: 12 });
    visual.push(synthetic ? { label, status: 'synthetic-route', callback: { status: 'not-applicable' } }
      : { label, status: 'matched-request', requestToReplyMs: 9, requestToNamedTaskMs: 1,
        namedTaskToReplySendMs: 6, replyTransitMs: 2,
        callback: { status: 'matched-reply-in-submitted-draw', sourceFrameNumber: 5, firstDrawBeginFrame: { sourceId: 'a', sequenceNumber: 17 } } });
    hosts.push({ label, status: 'bounded', browserFrameId: frameId,
      hostMoveToPresentation: { minMs: 43, maxMs: 45 }, hostContactToPresentation: { minMs: 49, maxMs: 51 },
      hostMoveToDom: { minMs: 13, maxMs: 15 } });
  }
  return {
    environment: { productionBase: 'ref', chromium: '1.2.3', playwright: '1.2' },
    settings: { visualStateAudit: true, touchOrbit: true, inputLatency: true, multiprocess: true,
      coldFirstRecoveryOnly: true, firstExterior: ready, routeChallenge: synthetic, dpr: .5 },
    source: { build: { productionParity: { commit: 'ref', verifiedInputs: 1000 }, sourceReceiptSha256: 'inputs', bundleReceiptSha256: 'bundle' },
      framePipelineAnalysis: digest, inputRouteLauncher: digest, 'harbor-host-clock': digest, 'harbor-visual-state': digest,
      brz: digest, hero: digest, map: digest,
      roads: Array.from({ length: 6 }, () => ({ ...digest })) },
    point: { x: 280, y: 100 }, dx: 96, angleThresholdRadians: .01,
    anchor: ready ? 'first-interactive-exterior' : 'fatal-snapshot',
    controls: { wreck: { frames: [home] } }, roads: { wreck: { map: 'harbor_gate', world: 7, scene, visual: 120, fallback: 0 } },
    inputControls: { routeVerified: synthetic, syntheticPointerActionsEnabled: synthetic,
      processes: { mode: 'standard-multiprocess', separateRenderer: true, separateGpu: true },
      canvas: { cssWidth: 844, cssHeight: 390, bufferWidth: 422, bufferHeight: 195 } },
    presentation: { cases, changedFramePipeline: { cases: pipeline }, inputLatency: { cases: native, routes: {
      emulatedForwards: synthetic ? 0 : 6, syntheticPlatformDispatches: synthetic ? 6 : 0, syntheticGestureRuns: synthetic ? 6 : 0 } },
      visualStateAudit: { cases: visual }, hostClock: { calibration: { status: 'bounded' }, cases: hosts } },
    captures, trials,
  };
}

const receipts = () => mirrored.map(fixture);

test('matches both clocks to the same presented changed render, and keeps each fresh repetition', () => {
  const result = compareVisualState(receipts());
  const first = result.rows[0].cold, ready = result.rows[2].cold;
  assert.equal(result.rows.length, 8);
  assert.equal(result.rows[4].repetition, 2);
  assert.equal(first.impactToPresentationMs, 59);
  assert.equal(first.nativeToPresentationMs, 42);
  assert.deepEqual(first.hostMoveToPresentation, { minMs: 43, maxMs: 45 });
  assert.equal(first.callbackStatus, 'matched-reply-in-submitted-draw');
  assert.equal(result.rows[1].cold.callbackStatus, 'not-applicable');
  assert.equal(result.rows[1].cold.requestToReplyMs, undefined);
  assert.equal(ready.readyToPresentationMs, 53);
  assert.equal(ready.impactToReadyMs, 6);
  assert.equal(result.rows[0].settled.impactToPresentationMs, undefined);
  assert.match(visualStateTable(result), /43\.0–45\.0/);
});

test('rejects wrong route, anchor, checkouts, browser, camera, reused scene or sampling geometry', () => {
  const changes = [
    g => { g[0].inputControls.syntheticPointerActionsEnabled = true; },
    g => { g[1].presentation.inputLatency.routes.emulatedForwards = 1; },
    g => { g[2].settings.firstExterior = false; },
    g => { g[2].anchor = 'fatal-snapshot'; },
    g => { g[3].source.build.bundleReceiptSha256 = 'different'; },
    g => { g[4].environment.chromium = 'different'; },
    g => { g[5].controls.wreck.frames[0].z++; },
    g => { g[6] = structuredClone(g[1]); },
    g => { g[7].inputControls.canvas.bufferWidth++; },
  ];
  for (const change of changes) {
    const data = receipts();
    change(data);
    assert.throws(() => compareVisualState(data));
  }
});

test('partial originating frame, mismatched host frame or failed native identity cannot yield inferred measurements', () => {
  const data = receipts();
  data[0].presentation.changedFramePipeline.cases[0].originatingMainFrame.reporterState = 'STATE_PRESENTED_PARTIAL';
  data[1].presentation.hostClock.cases[0].browserFrameId = 'other';
  data[2].presentation.inputLatency.cases[0].firstMoveMark = 'wrong';
  data[3].presentation.hostClock.cases[0].hostMoveToPresentation = { minMs: 50, maxMs: 42 };
  data[4].presentation.visualStateAudit.cases[0] = { label: 'touch-first-ready-exterior', status: 'unclassified' };
  const rows = compareVisualState(data).rows;
  assert.equal(rows[0].cold.presentationStatus, 'unmatched-originating-frame');
  assert.equal(rows[0].cold.hostMoveToPresentation, undefined);
  assert.equal(rows[0].cold.impactToPresentationMs, undefined);
  assert.equal(rows[1].cold.hostStatus, 'host-frame-mismatch');
  assert.equal(rows[1].cold.nativeToPresentationMs, 42);
  assert.equal(rows[2].cold.callbackStatus, 'unverified');
  assert.equal(rows[2].cold.nativeToPresentationMs, undefined);
  assert.equal(rows[3].cold.hostStatus, 'invalid-host-bounds');
  assert.equal(rows[4].cold.callbackStatus, 'unclassified');
});

test('reports late ready-anchor substitutes, duplicate cold receipts and incomplete gestures explicitly', () => {
  const data = receipts();
  data[2].captures[0].readyFrame = data[2].captures[0].frames[1];
  data[5].captures.push(structuredClone(data[5].captures[0]));
  data[6].trials[0].touchEnded = false;
  data[7].captures.reverse();
  const rows = compareVisualState(data).rows;
  assert.equal(rows[2].cold.presentationStatus, 'unverified-ready-exterior-anchor');
  assert.equal(rows[5].cold.presentationStatus, 'missing-or-duplicate-gesture');
  assert.equal(rows[6].cold.presentationStatus, 'incomplete-gesture');
  assert.equal(rows[7].cold.presentationStatus, 'cold-gesture-out-of-order');
});

test('preserves signed request alignment, partial commit chains and the releasing frame feedback state', () => {
  const data = receipts();
  const audit = data[0].presentation.visualStateAudit.cases[0];
  audit.requestUs = 3000;
  Object.assign(audit.callback, { drawStartUs: 9000, submitUs: 9300, feedbackUs: 16000,
    reporterState: 'STATE_PRESENTED_ALL', requestToDrawStartMs: 6, drawStartToReplySendMs: .35, submitToReplySendMs: .05,
    commit: { status: 'matched-commit-activation-draw-chain', beginFrame: { sourceId: 3, sequenceNumber: 9 },
      beginMainSentUs: 2500, beginMainUs: 3500, mainCommitUs: 5000, compositorCommitUs: 6500, activationUs: 8500 } });
  const partial = data[2].presentation.visualStateAudit.cases[0];
  partial.requestUs = 2000;
  Object.assign(partial.callback, { drawStartUs: 10000, submitUs: 11000, feedbackUs: 13000,
    reporterState: 'STATE_PRESENTED_PARTIAL', commit: { status: 'partial-draw-to-commit-chain',
      missingStage: 'ProxyMain::BeginMainFrame::commit', compositorCommitUs: 7000, activationUs: 8000 } });
  const result = compareVisualState(data), cold = result.rows[0].cold, other = result.rows[2].cold;
  assert.equal(cold.requestToBeginMainSentMs, -.5);
  assert.equal(cold.beginMainToMainCommitMs, 1.5);
  assert.equal(cold.mainCommitToActivationMs, 3.5);
  assert.equal(cold.activationToDrawStartMs, .5);
  assert.equal(cold.submitToCallbackFrameFeedbackMs, 6.7);
  assert.equal(other.mainCommitToActivationMs, null);
  assert.equal(other.compositorCommitToActivationMs, 1);
  assert.equal(other.activationToDrawStartMs, 2);
  assert.equal(other.submitToCallbackFrameFeedbackMs, null);
  assert.match(visualStateTable(result), /-0\.5/);
  assert.match(visualStateTable(result), /STATE_PRESENTED_PARTIAL/);
});
