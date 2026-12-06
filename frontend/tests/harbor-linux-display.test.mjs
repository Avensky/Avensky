import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareLinuxDisplays, linuxDisplayReceipt } from '../scripts/harbor-linux-display.mjs';

const head = 'a'.repeat(40), hash = 'b'.repeat(64);
const viewport = { cssWidth: 844, cssHeight: 390, viewportWidth: 844, viewportHeight: 390, bufferWidth: 422, bufferHeight: 195 };
const settings = { dpr: .5, assetDelayMs: 1800, synchronousGpu: false, screenshots: false, coldFirstRecoveryOnly: true,
  touchOrbit: true, inputLatency: true, multiprocess: true, originalHudRespawn: true, respawnSwapTrace: true, respawnGlCalls: true, framePipelineOnly: true };

function fixture(mode = 'headless', elapsed = 41) {
  const display = { mode, platform: 'linux', executableName: 'chrome', executableSha256: hash, headless: mode !== 'x11',
    ozonePlatform: mode === 'x11' ? 'x11' : 'headless', softwareCompositor: mode === 'software', driverTracing: true,
    screen: { width: 844, height: 390, devicePixelRatio: 1 }, page: { width: 844, height: 390, visible: true },
    window: { width: 860, height: mode === 'x11' ? 535 : 477, state: 'normal' },
    x11Window: mode !== 'x11' ? null : { width: 860, height: 535, titleMatched: true, pidMatched: true, mapped: true } };
  const gpu = { requested: 'swiftshader', rendererKind: 'software', gameplay: { renderer: 'ANGLE (SwiftShader)' },
    chromium: { glRenderer: 'ANGLE (SwiftShader, driver-5.0.0)', rendererKind: 'software',
      gpuCompositing: mode === 'software' ? 'disabled_software' : 'enabled', webgl: 'enabled', webgl2: null } };
  const marker = 'orbit:confirmed-respawn:frame:10';
  const frame = { render: 10, marker, matched: true, originalNeedles: true, seat: true, mirror: true,
    presentation: { status: 'matched-browser-frame', frameId: 'abc', firstChangedFrameMark: marker,
      firstMoveMark: 'orbit:confirmed-respawn:snapshot', moveToBrowserPresentationMs: elapsed, moveToRenderMarkMs: 5 },
    pipeline: { status: 'matched-pipeline', complete: true, frameId: 'abc', animationFramesSharingFeedback: 1, renderToFeedbackMs: elapsed - 5,
      originatingMainFrame: { status: 'matched-originating-main-frame', sourceFrameNumber: 22 } } };
  const readback = { status: 'observed-readback-in-swap', callsInSwapOverlappingWindow: 1, incompleteEventsOnThread: 0, ambiguousOwnership: 0, outsideSwapOverlappingWindow: 0,
    toFinish: { overlappingSpans: false, observedWallMs: 13.4, threadCpuMs: .15 }, toFeedback: { overlappingSpans: false } };
  const report = { auditComplete: true, crashed: false, environment: { checkoutHead: head, buildHead: head, chromium: '151.0', gpu, linuxDisplay: display },
    source: { runner: { sha256: hash }, linuxDisplayObserver: { sha256: hash },
      build: { provenance: { runnerSha256: hash }, productionParity: { commit: head, harnessInputs: [
        { path: 'frontend/previews/world-entry-audit.tsx', compiledSha256: hash, currentSha256: hash }] },
      sourceReceiptSha256: hash, bundleReceiptSha256: hash },
      brz: { sha256: hash }, hero: { sha256: hash }, roads: Array.from({ length: 6 }, (_, i) => ({ url: String(i), sha256: hash })) },
    deathAudit: { settings: { ...settings }, originalHudRespawn: { status: 'captured',
      seatMirrorAndNeedleDom: { status: 'matched-first-qualifying-render', firstRender: 10, firstFrameId: 'abc', snapshotToPresentationMs: elapsed },
      frames: [frame, ...Array.from({ length: 7 }, (_, i) => ({ render: 11 + i, originalNeedles: true }))] },
      respawnSwapTrace: { capture: { complete: true, eventCount: 100, bytes: 90000, dataLossOccurred: false, sha256: hash },
        analysis: { status: 'matched-swap', render: 10, sourceFrame: 22, frameId: 'abc', snapshotToFeedbackMs: elapsed, swapQueueMs: 5,
          postSubmit: { status: 'matched-present', postToFeedbackMs: 16, postToFinishMs: 15, postToFinishInsideSwapMs: 15, observedDriverCallsOnGpuThread: 80, readback } } } } };
  const touch = { inputControls: { canvas: { ...viewport }, driverTracing: true,
    processes: { mode: 'standard-multiprocess', separateRenderer: true, separateGpu: true } } };
  return { report, touch };
}
function measure(mode, change = () => {}, elapsed) {
  const { report, touch } = fixture(mode, elapsed);
  change(report, touch);
  return linuxDisplayReceipt(report, touch, head, mode);
}

test('requires the observed launch, full Linux binary, actual compositor, current game, separate GPU and mapped X11 fixture', () => {
  for (const mode of ['headless', 'software', 'x11']) assert.equal(measure(mode).status, 'qualified-native-swap');
  const checks = [
    ['fullLinuxChromium', r => { r.environment.linuxDisplay.executableName = 'chrome-headless-shell'; }],
    ['fullLinuxChromium', r => { r.environment.linuxDisplay.executableSha256 = null; }],
    ['launchMode', r => { r.environment.linuxDisplay.headless = true; }],
    ['launchMode', r => { r.environment.linuxDisplay.ozonePlatform = 'headless'; }],
    ['mappedX11', r => { r.environment.linuxDisplay.x11Window.pidMatched = false; }],
    ['surface', r => { r.environment.linuxDisplay.page.visible = false; }],
    ['compositor', r => { r.environment.gpu.chromium.gpuCompositing = 'disabled_software'; }],
    ['swiftshader', r => { r.environment.gpu.gameplay.renderer = 'llvmpipe'; }],
    ['source', r => { r.source.build.provenance.runnerSha256 = '2'.repeat(64); }],
    ['workload', (r,t) => { t.inputControls.processes.separateGpu = false; }],
    ['fullReplay', r => { r.deathAudit.respawnSwapTrace.capture.dataLossOccurred = true; }],
    ['firstPresentedCockpit', r => { r.deathAudit.originalHudRespawn.frames[0].seat = false; }],
    ['firstPresentedCockpit', r => { r.deathAudit.originalHudRespawn.frames[0].mirror = false; }],
    ['eightNeedles', r => { r.deathAudit.originalHudRespawn.frames[7].originalNeedles = false; }],
  ];
  for (const [key, change] of checks) {
    const r = measure('x11', change);
    assert.equal(r.status, 'unqualified', key);
    assert.equal(r.checks[key], false, key);
  }
  assert.equal(linuxDisplayReceipt(null, null, head, 'x11').status, 'unqualified');
});

test('first-frame presentation stays independent when the software path has no native swap', () => {
  const noSwap = r => { r.deathAudit.respawnSwapTrace.analysis = { status: 'unresolved-swap', reason: 'No native GPU swap anchors.' }; };
  const result = measure('software', noSwap);
  assert.equal(result.status, 'qualified-presentation');
  assert.equal(result.timings.receiptToFeedbackMs, 41);
  for (const field of ['swapQueueMs', 'postToFinishMs', 'readbackWallToFinishMs']) assert.equal(result.timings[field], null);
  assert.equal(result.native.readback.count, null);
  assert.equal(measure('x11', noSwap).status, 'unqualified');
  for (const change of [
    r => { r.deathAudit.originalHudRespawn.frames[0].pipeline.animationFramesSharingFeedback = 2; },
    r => { r.deathAudit.originalHudRespawn.frames[0].presentation.frameId = 'wrong'; },
    r => { r.deathAudit.originalHudRespawn.frames[2].presentation = { frameId: 'abc' }; },
    r => { r.deathAudit.respawnSwapTrace.analysis.frameId = 'different'; },
  ]) assert.equal(measure('software', r => { noSwap(r); change(r); }).status, 'unqualified');
  assert.equal(measure('headless', r => { r.deathAudit.respawnSwapTrace.analysis.status = 'unresolved-swap'; }).status, 'qualified-presentation');
});

function samples(change) {
  const runs = {};
  const values = { 'headless-1': 50, 'headless-2': 60, 'x11-1': 70, 'x11-2': 64, 'software-1': 49, 'software-2': 53 };
  for (const [arm, ms] of Object.entries(values)) runs[arm] = measure(arm.split('-')[0], (r, t) => {
    r.deathAudit.respawnSwapTrace.capture.sha256 = ms.toString(16).padStart(64, '0');
    change?.(r, t, arm);
  }, ms);
  return runs;
}
function markAbsent(r) {
  Object.assign(r.deathAudit.respawnSwapTrace.analysis.postSubmit.readback,
    { status: 'no-observed-readback-in-swap', callsInSwapOverlappingWindow: 0, toFinish: { overlappingSpans: false, observedWallMs: null, threadCpuMs: null } });
}

test('pairs both orders on the same build and executable, records outer dimensions, never assigns missing readback zero wall time', () => {
  const runs = samples((r, t, arm) => { if (arm.startsWith('x11')) markAbsent(r); });
  const comparison = compareLinuxDisplays(runs, head);
  assert.equal(comparison.status, 'qualified-comparison');
  const x = comparison.comparisons.x11;
  assert.deepEqual(x.pairs.map(p => p.alternativeMinusHeadlessMs.receiptToFeedbackMs), [20, 4]);
  assert.deepEqual(comparison.comparisons.software.pairs.map(p => p.alternativeMinusHeadlessMs.receiptToFeedbackMs), [-1, -7]);
  assert.equal(x.readbackComparison, 'observed-only-in-both-headless-controls');
  assert.equal(x.pairs[0].alternative.readbackWallToFinishMs, null);
  assert.notDeepEqual(comparison.surfaces['x11-1'].window, comparison.surfaces['headless-1'].window);
  for (const mutate of [
    r => { r.display.executableSha256 = '1'.repeat(64); }, r => { r.settings.assetDelayMs = 1; },
    r => { r.fixture.vehicle = '2'.repeat(64); }, r => { r.capture.sha256 = runs['headless-1'].capture.sha256; },
    r => { r.mode = 'headless'; },
  ]) {
    const dirty = structuredClone(runs); mutate(dirty['x11-1']);
    assert.equal(compareLinuxDisplays(dirty, head).status, 'incomplete-comparison');
  }
});

test('counts disappearance only with unambiguous, covered native GL in every compared swap', () => {
  for (const mutate of [
    p => { p.observedDriverCallsOnGpuThread = 0; }, p => { p.postToFinishInsideSwapMs = 12; },
    p => { p.readback.outsideSwapOverlappingWindow = 1; },
    p => { p.readback.toFinish.overlappingSpans = true; },
    p => { p.readback.ambiguousOwnership = 1; }, p => { p.readback.incompleteEventsOnThread = 1; },
    p => { p.readback.status = 'no-native-gl-probe-evidence'; },
  ]) {
    const runs = samples((r, t, arm) => {
      if (arm.startsWith('x11')) markAbsent(r);
      if (arm === 'x11-1') mutate(r.deathAudit.respawnSwapTrace.analysis.postSubmit);
    });
    assert.equal(compareLinuxDisplays(runs, head).comparisons.x11.readbackComparison, 'unresolved');
    assert.equal(runs['x11-1'].native.readback.count, null);
  }
});

test('independent pairs survive a blocked software arm and the separately identified blank frame stays optional', () => {
  const runs = samples((r, t, arm) => {
    r.deathAudit.respawnSwapTrace.analysis.emptyCanvas = { status: 'matched-swap', frameId: 'def', sourceFrame: 1,
      renderToFeedbackMs: 3, postToFinishMs: 1, readbackStatus: 'observed-readback-in-swap', driverCallsOnGpuThread: 9,
      readback: { name: 'TraceGLAPI::glReadPixels', wallMs: .8, threadCpuMs: .04 } };
    if (arm === 'software-2') r.deathAudit.respawnSwapTrace.analysis.emptyCanvas.frameId = 'abc';
  });
  assert.equal(runs['software-2'].emptyCanvas.longestReadWallMs, null);
  assert.equal(runs['software-2'].status, 'qualified-native-swap');
  delete runs['software-2'];
  const c = compareLinuxDisplays(runs, head);
  assert.equal(c.status, 'incomplete-comparison');
  assert.equal(c.comparisons.software.comparable, false);
  assert.equal(c.comparisons.x11.comparable, true);
  assert.equal(c.comparisons.x11.pairs[0].emptyCanvas.control.longestReadWallMs, .8);
  assert.equal(c.comparisons.x11.pairs[0].alternativeMinusHeadlessMs.receiptToFeedbackMs, 20);
});

test('records a rejected compositor when only a later software HUD frame loses the needles', () => {
  const runs = samples((r, t, arm) => {
    if (arm === 'software-2') r.deathAudit.originalHudRespawn.frames[4].originalNeedles = false;
  });
  assert.equal(runs['software-2'].status, 'unqualified');
  const c = compareLinuxDisplays(runs, head);
  assert.equal(c.status, 'rejected-software-configuration');
  assert.deepEqual(c.rejectedSoftware['software-2'], { firstCorrectRender: 10, missingOnRenders: [14] });
  assert.equal(c.comparisons.software.comparable, false);
  assert.equal(c.comparisons.software.pairs[0].alternativeMinusHeadlessMs.receiptToFeedbackMs, null);
  assert.equal(c.comparisons.x11.comparable, true);
});

test('any missing first-frame proof, broken control, mismatched input or incomplete capture still fails the experiment', () => {
  for (const change of [
    (r, t) => { r.deathAudit.originalHudRespawn.frames[0].seat = false; },
    (r, t) => { r.deathAudit.originalHudRespawn.frames[0].mirror = false; },
    (r, t) => { r.deathAudit.originalHudRespawn.frames[0].originalNeedles = false; },
    (r, t) => { r.environment.linuxDisplay.page.visible = false; },
    (r, t) => { r.environment.linuxDisplay.window.width++; },
    (r, t) => { r.deathAudit.respawnSwapTrace.capture.dataLossOccurred = true; },
    (r, t) => { r.deathAudit.respawnSwapTrace.capture.sha256 = '46'.padStart(64, '0'); }, // x11-1
    (r, t) => { r.source.build.bundleReceiptSha256 = 'f'.repeat(64); },
    (r, t) => { delete r.deathAudit.originalHudRespawn.frames[7].originalNeedles; },
  ]) {
    const runs = samples((r, t, arm) => {
      if (arm === 'software-2') { r.deathAudit.originalHudRespawn.frames[4].originalNeedles = false; change(r, t); }
    });
    assert.equal(compareLinuxDisplays(runs, head).status, 'incomplete-comparison');
  }
  for (const broken of ['headless-1', 'x11-1', 'software-1']) {
    const runs = samples((r, t, arm) => {
      if (arm === 'software-2') r.deathAudit.originalHudRespawn.frames[4].originalNeedles = false;
      if (arm === broken) r.environment.linuxDisplay.page.visible = false;
    });
    assert.equal(compareLinuxDisplays(runs, head).status, 'incomplete-comparison');
  }
});

test('the four-control check requires both headless and both mapped X11 trials; the explicit six-run mode still requires software', () => {
  const runs = samples();
  delete runs['software-1']; delete runs['software-2'];
  const c = compareLinuxDisplays(runs, head, false);
  assert.equal(c.status, 'qualified-comparison');
  assert.deepEqual(c.arms, ['headless-1','x11-1','x11-2','headless-2']);
  assert.equal(c.comparisons.software, undefined);
  assert.equal(c.comparisons.x11.pairs.length, 2);
  assert.equal(compareLinuxDisplays(runs, head, true).status, 'incomplete-comparison');
  for (const arm of c.arms) {
    const missing = { ...runs }; delete missing[arm];
    assert.equal(compareLinuxDisplays(missing, head, false).status, 'incomplete-comparison');
    const hud = structuredClone(runs); hud[arm].checks.eightNeedles = false; hud[arm].status = 'unqualified';
    assert.equal(compareLinuxDisplays(hud, head, false).status, 'incomplete-comparison');
  }
});
