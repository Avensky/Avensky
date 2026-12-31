import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessHardwareReplay, classifyHostedGpu, identifiedHardware } from '../scripts/harbor-hosted-gpu.mjs';

const head = 'a'.repeat(40), sha256 = 'b'.repeat(64);
const silicon = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)';
const adapter = (canvas, processName = canvas) => ({
  requested: 'hardware', hardwareVerified: true, rendererKind: 'hardware',
  gameplay: { renderer: canvas }, chromium: { glRenderer: processName },
});

test('preflight requires a named device and rejects virtual or generic Apple adapters in either source', () => {
  assert.equal(identifiedHardware(adapter(silicon), ['Apple M1']), true);
  for (const name of ['Apple GPU', 'ANGLE (Apple, Apple Paravirtual device, Metal)', 'Apple M1 (Virtual)',
    'ANGLE (Apple, Metal, Unspecified Version)']) {
    assert.equal(identifiedHardware(adapter(silicon, name)), false);
    assert.equal(identifiedHardware(adapter(name, silicon)), false);
  }
  assert.equal(identifiedHardware(adapter(silicon), ['Apple Paravirtualized Graphics Device']), false);
  assert.equal(identifiedHardware({ ...adapter(silicon), hardwareVerified: false }), false);
  assert.equal(identifiedHardware(null), false);
});

function fixture() {
  const candidate = { head, status: 'hardware-candidate', chromium: '151', displayModels: ['Apple M1'],
    probeCanvas: { renderer: silicon }, gpuProcess: { glRenderer: silicon } };
  const touch = { inputControls: { driverTracing: false, canvas: { cssWidth: 844, cssHeight: 390,
    viewportWidth: 844, viewportHeight: 390, bufferWidth: 422, bufferHeight: 195 } } };
  const report = { auditComplete: true, crashed: false, environment: { checkoutHead: head, buildHead: head, chromium: '151', gpu: adapter(silicon) },
    source: { build: { productionParity: { commit: head }, bundleReceiptSha256: sha256, sourceReceiptSha256: sha256 },
      brz: { sha256 }, hero: { sha256 }, roads: Array.from({ length: 6 }, (_, i) => ({ url: String(i), sha256 })) },
    deathAudit: { settings: { dpr: .5, assetDelayMs: 1800 },
      originalHudRespawn: { status: 'captured', frames: Array.from({ length: 8 }, () => ({ originalNeedles: true })),
        seatMirrorAndNeedleDom: { status: 'matched-first-qualifying-render', firstRender: 10, firstFrameId: 'aa', snapshotToPresentationMs: 41 } },
      respawnSwapTrace: { capture: { complete: true, eventCount: 1, dataLossOccurred: false, sha256 },
        analysis: { status: 'matched-swap', render: 10, frameId: 'aa', snapshotToFeedbackMs: 41 } } } };
  return { candidate, report, touch };
}

test('only a real game GPU and a complete same-frame restoration qualify; partial evidence survives', () => {
  const { report, candidate, touch } = fixture();
  assert.equal(assessHardwareReplay(report, touch, candidate, head).status, 'qualified-hosted-hardware-replay');
  report.environment.gpu = adapter('Apple GPU');
  report.deathAudit.respawnSwapTrace.analysis.frameId = 'bb';
  report.deathAudit.originalHudRespawn.frames[7].originalNeedles = false;
  report.deathAudit.respawnSwapTrace.capture.dataLossOccurred = true;
  const measured = assessHardwareReplay(report, touch, candidate, head);
  assert.equal(measured.status, 'unqualified-replay');
  assert.equal(measured.checks.gameGpu, false);
  assert.equal(measured.checks.needles, false);
  assert.equal(measured.checks.swap, false);
  assert.equal(measured.checks.capture, false);
  assert.equal(measured.run.cockpit.snapshotToPresentationMs, 41);
  assert.equal(assessHardwareReplay(null, null, candidate, head).status, 'unqualified-replay');
});

const virtualCanvas = 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)';
const virtualProcess = 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Version 15.8.2 (Build 24H232))';
function virtualFixture() {
  const { report, candidate, touch } = fixture();
  const gpu = {
    requested: 'apple-virtual-metal', hardwareVerified: false, appleVirtualMetalVerified: true,
    rendererKind: 'apple-virtual-metal', gameplay: { vendor: 'Google Inc. (Apple)', renderer: virtualCanvas },
    chromium: { glRenderer: virtualProcess, rendererKind: 'apple-virtual-metal', gpuCompositing: 'enabled', webgl: 'enabled', webgl2: null },
  };
  report.environment.gpu = gpu;
  Object.assign(candidate, classifyHostedGpu(gpu, []), { displayModels: [], probeCanvas: { ...gpu.gameplay }, gpuProcess: { ...gpu.chromium } });
  return { report, candidate, touch, gpu };
}

test('the accelerated Apple paravirtual canvas and process can qualify only a hosted virtual Metal replay', () => {
  const { report, candidate, touch, gpu } = virtualFixture();
  assert.deepEqual(classifyHostedGpu(gpu), { backend: 'apple-virtual-metal', status: 'virtual-metal-candidate' });
  assert.equal(assessHardwareReplay(report, touch, candidate, head).status, 'qualified-hosted-virtual-metal-replay');
  assert.equal(identifiedHardware(gpu), false);
  assert.deepEqual(classifyHostedGpu({ ...gpu, appleVirtualMetalVerified: false }), { backend: null, status: 'unqualified' });
  assert.equal(classifyHostedGpu({ ...gpu, hardwareVerified: true }).backend, null);
  assert.equal(classifyHostedGpu({ ...gpu, rendererKind: 'software' }).backend, null);
  assert.equal(classifyHostedGpu({ ...gpu, chromium: { ...gpu.chromium, rendererKind: 'software' } }).backend, null);
  assert.equal(assessHardwareReplay(report, touch, { ...candidate, backend: 'hardware', status: 'hardware-candidate' }, head).status, 'unqualified-replay');
  gpu.requested = 'hardware';
  assert.equal(assessHardwareReplay(report, touch, candidate, head).checks.gameGpu, false);
});

test('virtual Metal keeps independent renderer, browser, reference, needle and swap checks', () => {
  const { report, candidate, touch } = virtualFixture();
  candidate.gpuProcess.glRenderer = 'Apple M1';
  candidate.probeCanvas.renderer = 'SwiftShader';
  candidate.chromium = 'different';
  report.deathAudit.originalHudRespawn.frames[2].originalNeedles = false;
  report.deathAudit.respawnSwapTrace.analysis.frameId = 'wrong';
  const partial = assessHardwareReplay(report, touch, candidate, 'c'.repeat(40));
  assert.equal(partial.status, 'unqualified-replay');
  for (const k of ['gameGpu', 'browser', 'candidate', 'source', 'needles', 'swap']) assert.equal(partial.checks[k], false);
});

test('a paired baseline may differ from the harness head only when build head and source parity match the requested game', () => {
  const { report, candidate, touch } = virtualFixture();
  const base = 'c'.repeat(40);
  report.environment.buildHead = report.source.build.productionParity.commit = base;
  const measured = assessHardwareReplay(report, touch, candidate, head, base);
  assert.equal(measured.status, 'qualified-hosted-virtual-metal-replay');
  assert.equal(measured.gameCommit, base);
  assert.equal(measured.run.head, head);
  assert.equal(assessHardwareReplay(report, touch, candidate, head).checks.source, false);
  report.environment.buildHead = head;
  assert.equal(assessHardwareReplay(report, touch, candidate, head, base).checks.source, false);
  report.environment.buildHead = base;
  report.environment.checkoutHead = base;
  assert.equal(assessHardwareReplay(report, touch, candidate, head, base).checks.source, false);
});

test('each hosted comparison arm verifies its compiled observer and runner against the replay harness', () => {
  const { report, touch, candidate } = virtualFixture();
  const source = report.source;
  const verify = () => assessHardwareReplay(report, touch, candidate, head, head, true);
  assert.equal(verify().status, 'unqualified-replay');
  source.build.productionParity.harnessInputs = [
    { path: 'frontend/previews/world-entry-audit.tsx', compiledSha256: sha256, currentSha256: sha256 },
  ];
  source.build.provenance = { runnerSha256: sha256 };
  source.runner = { sha256 };
  assert.equal(verify().checks.harness, true);
  source.build.productionParity.harnessInputs[0].compiledSha256 = 'e'.repeat(64);
  assert.equal(verify().checks.harness, false);
  source.build.productionParity.harnessInputs[0].compiledSha256 = sha256;
  source.build.provenance.runnerSha256 = 'e'.repeat(64);
  assert.equal(verify().status, 'unqualified-replay');
});

test('VM metrics can qualify independent verified presentation with unresolved native pairing', () => {
  const { report, candidate, touch } = virtualFixture();
  const trace = report.deathAudit.respawnSwapTrace;
  report.deathAudit.originalHudRespawn.frames[0] = { originalNeedles: true, render: 10,
    pipeline: { originatingMainFrame: { sourceFrameNumber: 7 } } };
  trace.analysis = { ...trace.analysis, status: 'unresolved-swap', reason: 'No native pair.', sourceFrame: 7 };
  const measured = assessHardwareReplay(report, touch, candidate, head);
  assert.equal(measured.status, 'qualified-hosted-virtual-metal-presentation');
  assert.equal(measured.checks.swap, false);
  assert.equal(measured.run.analysis.reason, 'No native pair.');
  const matched = { ...trace.analysis };
  for (const changed of [{ frameId: 'bb' }, { render: 11 }, { sourceFrame: 6 }, { sourceFrame: 7.5 }, { snapshotToFeedbackMs: 42 }]) {
    trace.analysis = { ...matched, ...changed };
    assert.equal(assessHardwareReplay(report, touch, candidate, head).status, 'unqualified-replay');
  }
  trace.analysis = { status: 'unresolved-swap', reason: 'Unmatched presentation and compositor.' };
  assert.equal(assessHardwareReplay(report, touch, candidate, head).status, 'unqualified-replay');
  const physical = fixture();
  physical.report.deathAudit = { ...report.deathAudit, respawnSwapTrace: { ...trace, analysis: matched } };
  assert.equal(assessHardwareReplay(physical.report, physical.touch, physical.candidate, head).status, 'unqualified-replay');
});
