import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessHardwareReplay, identifiedHardware } from '../scripts/harbor-hosted-gpu.mjs';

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
  const candidate = { head, status: 'hardware-candidate', chromium: '151', displayModels: ['Apple M1'] };
  const touch = { inputControls: { driverTracing: false, canvas: { cssWidth: 844, cssHeight: 390,
    viewportWidth: 844, viewportHeight: 390, bufferWidth: 422, bufferHeight: 195 } } };
  const report = { auditComplete: true, crashed: false, environment: { checkoutHead: head, chromium: '151', gpu: adapter(silicon) },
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
