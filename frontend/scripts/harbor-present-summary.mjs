import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function distanceMeters(point, reference) {
  if (![point, reference].every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))) return null;
  return Math.hypot(...point.map((coordinate, i) => coordinate - reference[i]));
}

function sameIdentity(a, b) {
  return typeof a === 'string' && a.length && typeof b === 'string' && b.length ? a === b : null;
}

function cockpitFrame(frame, recovery) {
  const { seated, warm, after, receiptTick } = recovery;
  const centerTargets = Array.isArray(frame.centerTargets) ? frame.centerTargets : null;
  const flag = value => typeof value === 'boolean' ? value : null;
  const readiness = frame.readiness && Object.fromEntries([
    'connected', 'pageVisible', 'loading', 'overlayOpen', 'cockpitActive', 'cockpitInstruments', 'defeatedBanner',
  ].map(key => [key, flag(frame.readiness[key])]));
  return {
    render: frame.render ?? null, seat: flag(frame.seat), mirror: flag(frame.mirror),
    originalNeedles: flag(frame.originalNeedles), matched: flag(frame.matched), ready: flag(frame.ready),
    readiness: readiness ?? null, covered: flag(frame.covered), canDrive: flag(frame.canDrive), mode: frame.mode ?? null,
    atOrAfterReceiptTick: Number.isSafeInteger(frame.tick) && Number.isSafeInteger(receiptTick) ? frame.tick >= receiptTick : null,
    restoredRespawnCount: Number.isSafeInteger(frame.respawns) && Number.isSafeInteger(after?.respawns) ? frame.respawns === after.respawns : null,
    sameSeatedScene: sameIdentity(frame.scene, seated?.scene), sameSeatedCamera: sameIdentity(frame.camera, seated?.camera),
    cameraErrorMeters: distanceMeters(frame.position, seated?.position), bodyErrorMeters: distanceMeters(frame.body, seated?.body),
    centerTargetCount: centerTargets?.length ?? null, sameWarmScene: sameIdentity(frame.scene, warm?.scene),
    singleCenterMatchesWarmTarget: centerTargets && typeof warm?.target === 'string' && warm.target ?
      (centerTargets.length === 1 ? sameIdentity(centerTargets[0], warm.target) : false) : null,
    faceDraws: frame.faceDraws ?? null,
  };
}

// Only scored measurements, fixture identities and observed settings are
// exported. Native trace data and the complete Chromium command line stay local.
export function summarizePresentReplay(report, touch) {
  const source = report?.source, environment = report?.environment, audit = report?.deathAudit;
  const capture = audit?.respawnSwapTrace?.capture;
  const canvas = touch?.inputControls?.canvas;
  const observer = source?.build?.productionParity?.harnessInputs?.find(input => input.path === 'frontend/previews/world-entry-audit.tsx');
  return {
    head: environment?.checkoutHead ?? null, chromium: environment?.chromium ?? null,
    backend: environment?.gpu?.rendererKind ?? null,
    driverTracing: touch?.inputControls?.driverTracing ?? null,
    viewport: canvas ? { cssWidth: canvas.cssWidth, cssHeight: canvas.cssHeight,
      viewportWidth: canvas.viewportWidth, viewportHeight: canvas.viewportHeight,
      bufferWidth: canvas.bufferWidth, bufferHeight: canvas.bufferHeight } : null,
    harness: { compiledObserver: observer?.compiledSha256 ?? null, replayObserver: observer?.currentSha256 ?? null,
      buildRunner: source?.build?.provenance?.runnerSha256 ?? null, replayRunner: source?.runner?.sha256 ?? null },
    fixture: { production: source?.build?.productionParity?.commit ?? null,
      bundle: source?.build?.bundleReceiptSha256 ?? null, sources: source?.build?.sourceReceiptSha256 ?? null,
      vehicle: source?.brz?.sha256 ?? null, driver: source?.hero?.sha256 ?? null,
      roads: (source?.roads ?? []).map(({ url, sha256 }) => ({ url, sha256 })),
      glRenderer: environment?.gpu?.gameplay?.renderer ?? null,
      dpr: audit?.settings?.dpr ?? null, assetDelayMs: audit?.settings?.assetDelayMs ?? null },
    complete: report?.auditComplete === true, crashed: report?.crashed ?? null,
    capture: capture ? { complete: capture.complete, eventCount: capture.eventCount, bytes: capture.bytes,
      sha256: capture.sha256, dataLossOccurred: capture.dataLossOccurred } : null,
    recoveryStatus: audit?.originalHudRespawn?.status ?? null,
    cockpit: audit?.originalHudRespawn?.seatMirrorAndNeedleDom ?? null,
    preRender: audit?.originalHudRespawn?.preRender ?? null,
    cockpitFrames: audit?.originalHudRespawn?.frames?.map(frame => cockpitFrame(frame, audit.originalHudRespawn)) ?? null,
    needleVisibility: (audit?.originalHudRespawn?.frames ?? []).map(f => f.originalNeedles),
    analysis: audit?.respawnSwapTrace?.analysis ?? null,
  };
}

export function verifyPresentReplay(run, head, expectedDriverTracing, control) {
  assert.equal(run.head, head);
  assert.equal(run.fixture.production, head);
  assert.equal(run.backend, 'software');
  assert.equal(run.driverTracing, expectedDriverTracing, 'Observed Chromium arguments disagree with this arm');
  assert.ok(run.chromium && run.fixture.glRenderer);
  assert.deepEqual(run.viewport, { cssWidth: 844, cssHeight: 390, viewportWidth: 844, viewportHeight: 390,
    bufferWidth: 422, bufferHeight: 195 });
  assert.equal(run.fixture.dpr, .5);
  assert.equal(run.fixture.assetDelayMs, 1800);
  assert.equal(run.fixture.roads.length, 6);
  for (const digest of [run.fixture.bundle, run.fixture.sources, run.fixture.vehicle, run.fixture.driver,
    ...run.fixture.roads.map(road => road.sha256)]) assert.match(digest, /^[a-f0-9]{64}$/);
  if (control) {
    assert.deepEqual(run.fixture, control.fixture, 'Comparison requires matching game, GPU and assets');
    assert.equal(run.chromium, control.chromium);
    assert.deepEqual(run.viewport, control.viewport);
  }
  assert.ok(run.complete && run.crashed === false && run.capture?.complete && run.capture.eventCount > 0 &&
    run.capture.dataLossOccurred === false, 'Full replay and lossless trace must complete');
  assert.match(run.capture.sha256, /^[a-f0-9]{64}$/);
  assert.equal(run.recoveryStatus, 'captured');
  assert.equal(run.needleVisibility.length, 8);
  assert.ok(run.needleVisibility.every(value => typeof value === 'boolean'));
  assert.ok(['matched-swap', 'unresolved-swap'].includes(run.analysis?.status), 'Missing timing assessment');
}

async function optionalInput(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [output, target, head, mode, controlPath] = process.argv.slice(2);
  assert.ok(mode === 'ordinary' || mode === 'driver', 'Expected ordinary or driver');
  const report = await optionalInput(join(output, 'report.json'));
  const touch = await optionalInput(join(output, 'touch-orbit.json'));
  const summary = summarizePresentReplay(report, touch);
  // Save an incomplete receipt even if a fresh browser fails during the replay.
  await writeFile(target, JSON.stringify(summary, null, 2) + '\n');
  const control = controlPath ? JSON.parse(await readFile(controlPath, 'utf8')) : null;
  verifyPresentReplay(summary, head, mode === 'driver', control);
}
