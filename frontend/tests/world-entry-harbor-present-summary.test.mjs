import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizePresentReplay, verifyPresentReplay } from '../scripts/harbor-present-summary.mjs';

const sha = 'f'.repeat(64), head = '2'.repeat(40);
function fixture(driverTracing) {
  const source = { build: { productionParity: { commit: head }, bundleReceiptSha256: sha, sourceReceiptSha256: sha },
    brz: { sha256: sha }, hero: { sha256: sha },
    roads: Array.from({ length: 6 }, (_, i) => ({ url: '/road/' + i, sha256: sha })) };
  const canvas = { cssWidth: 844, cssHeight: 390, bufferWidth: 422, bufferHeight: 195,
    viewportWidth: 844, viewportHeight: 390 };
  const capture = { complete: true, eventCount: 1300, bytes: 90344, sha256: sha, dataLossOccurred: false, path: 'private/native.ndjson' };
  const analysis = { status: 'matched-swap', postSubmit: { status: 'matched-present', postToFinishMs: 473 },
    peerPostToFinish: { status: 'matched-peers' } };
  const report = { source, environment: { checkoutHead: head, chromium: '151', gpu: { rendererKind: 'software', gameplay: { renderer: 'SwiftShader' } },
    chromiumArguments: ['--enable-gpu-service-tracing'] }, auditComplete: true, crashed: false,
    deathAudit: { originalHudRespawn: { status: 'captured', frames: Array.from({ length: 8 }, () => ({ originalNeedles: true })) },
      settings: { dpr: .5, assetDelayMs: 1800 }, respawnSwapTrace: { capture, analysis } } };
  return { report, touch: { inputControls: { driverTracing, canvas } } };
}
const run = ({ report, touch }) => summarizePresentReplay(report, touch);

test('publishes the complete scored endpoints and the observed driver mode independently of launch intent', () => {
  const control = run(fixture(false)), measured = run(fixture(true));
  verifyPresentReplay(control, head, false);
  verifyPresentReplay(measured, head, true, control);
  assert.equal(control.driverTracing, false);
  assert.equal(measured.driverTracing, true);
  assert.deepEqual(measured.analysis, fixture(true).report.deathAudit.respawnSwapTrace.analysis);
  assert.equal(measured.capture.path, undefined);
  assert.equal(measured.chromiumArguments, undefined);
  assert.equal(run({ report: fixture(true).report }).driverTracing, null);
  assert.throws(() => verifyPresentReplay(control, head, true));
});

test('refuses a mismatched control, incomplete recording or missing recovery render', () => {
  const base = run(fixture(false));
  for (const change of [r => { r.viewport.bufferWidth--; }, r => { r.fixture.roads[2].sha256 = 'e'.repeat(64); },
    r => { r.chromium = '152'; }, r => { r.capture.dataLossOccurred = true; },
    r => { r.needleVisibility.pop(); }, r => { r.fixture.production = 'other'; }]) {
    const changed = run(fixture(true));
    change(changed);
    assert.throws(() => verifyPresentReplay(changed, head, true, base));
  }
  const unknown = run(fixture(true));
  unknown.analysis = { status: 'unresolved-swap', reason: 'Missing unique frame' };
  verifyPresentReplay(unknown, head, true, base);
  assert.equal(summarizePresentReplay(null, null).complete, false);
});
