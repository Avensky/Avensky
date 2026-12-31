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

test('retains the reason an earlier restored render missed the seated mirror endpoint without publishing transforms', () => {
  const evidence = fixture(false), recovery = evidence.report.deathAudit.originalHudRespawn;
  recovery.seated = { scene: 'scene-id', camera: 'camera-id', position: [0, 1, 0], body: [0, 0, 0] };
  recovery.warm = { scene: 'scene-id', target: 'private-texture-id' };
  recovery.receiptTick = 11;
  recovery.after = { respawns: 2 };
  const frame = { render: 28, seat: false, mirror: true, originalNeedles: true, matched: false, ready: false,
    readiness: { connected: true, pageVisible: true, loading: false, overlayOpen: false, cockpitActive: false,
      cockpitInstruments: false, defeatedBanner: false },
    covered: false, canDrive: true, mode: 'FIRST_PERSON', tick: 11, respawns: 2, scene: 'scene-id', camera: 'camera-id',
    position: [3, 5, 0], body: [0, 0, 0], centerTargets: ['private-texture-id'], faceDraws: 1 };
  recovery.frames = [frame, { ...frame, render: 29, centerTargets: [], faceDraws: 0, mirror: false }];
  const [first, second] = run(evidence).cockpitFrames;
  assert.deepEqual(first, { render: 28, seat: false, mirror: true, originalNeedles: true, matched: false, ready: false,
    readiness: frame.readiness, covered: false, canDrive: true, mode: 'FIRST_PERSON', atOrAfterReceiptTick: true,
    restoredRespawnCount: true, sameSeatedScene: true, sameSeatedCamera: true, cameraErrorMeters: 5, bodyErrorMeters: 0,
    centerTargetCount: 1, sameWarmScene: true, singleCenterMatchesWarmTarget: true, faceDraws: 1 });
  assert.equal(second.centerTargetCount, 0);
  assert.equal(second.singleCenterMatchesWarmTarget, false);
  assert.equal(second.faceDraws, 0);
  assert.ok(!JSON.stringify([first, second]).includes('private-texture-id'));
});

test('leaves unrecorded readiness, seated reference and mirror observations unavailable', () => {
  const evidence = fixture(false), recovery = evidence.report.deathAudit.originalHudRespawn;
  recovery.frames = [{ render: 8, originalNeedles: false, centerTargets: ['x'], position: [1, 2, 3] }];
  const [first] = run(evidence).cockpitFrames;
  for (const key of ['seat', 'mirror', 'canDrive', 'ready', 'readiness', 'covered', 'matched', 'faceDraws', 'cameraErrorMeters',
    'bodyErrorMeters', 'atOrAfterReceiptTick', 'restoredRespawnCount', 'sameSeatedCamera', 'singleCenterMatchesWarmTarget'])
    assert.equal(first[key], null, key);
  assert.equal(first.originalNeedles, false);
  assert.equal(first.centerTargetCount, 1);
  recovery.frames = [];
  assert.deepEqual(run(evidence).cockpitFrames, []);
  delete recovery.frames;
  assert.equal(run(evidence).cockpitFrames, null);
});

test('preserves same-frame pre-render evidence and both compiled and replay harness identities', () => {
  const { report, touch } = fixture(false);
  const preRender = { status: 'matched-pre-render', render: 43, frameId: 'ab', intervalsMs: { receiptToMainScene: 22 } };
  report.deathAudit.originalHudRespawn.preRender = preRender;
  const firstDraw = { status: 'matched-first-draw', intervalMs: 22, styleOrLayout: { wallMs: 4 } };
  report.deathAudit.respawnSwapTrace.analysis.firstDraw = firstDraw;
  const other = '1'.repeat(64);
  report.source.build.productionParity.harnessInputs = [
    { path: 'frontend/previews/world-entry-audit.tsx', compiledSha256: sha, currentSha256: other },
  ];
  report.source.build.provenance = { runnerSha256: other };
  report.source.runner = { sha256: sha };
  const measured = summarizePresentReplay(report, touch);
  assert.deepEqual(measured.preRender, preRender);
  assert.deepEqual(measured.analysis.firstDraw, firstDraw);
  assert.deepEqual(measured.harness, { compiledObserver: sha, replayObserver: other, buildRunner: other, replayRunner: sha });
  assert.equal(run(fixture(false)).preRender, null);
});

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
