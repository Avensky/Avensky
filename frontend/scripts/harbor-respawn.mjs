// The controlled socket marks delivery immediately before the production client's
// message handler. No server countdown, safe-spawn selection or network travel is timed.
const label = 'confirmed-respawn';
const anchor = 'confirmed-safe-spawn-snapshot';
const near = (a, b, tolerance) => [a, b].every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) &&
  Math.hypot(...a.map((v, i) => v - b[i])) <= tolerance;

function boundary(s) {
  return { scene: s.identities?.scene, camera: s.identities?.camera, mode: s.cameraMode, body: s.body,
    canDrive: s.canDrive, defeated: s.health?.defeated, respawns: s.health?.stats?.respawns, tick: s.tick,
    recoveryLabel: s.recoveryLabel, connected: s.connected };
}

export async function captureHarborRespawn(page) {
  return page.evaluate(async label => {
    window.auditTouch.begin(label);
    const receipt = window.audit.respawn(true);
    await window.audit.waitForRenders(8);
    return { receipt, capture: window.auditTouch.end() };
  }, label);
}

export function summarizeHarborRespawn({ receipt, capture }, waiting, revived, seated) {
  const before = boundary(waiting), after = boundary(revived);
  const trial = { label, anchor, before, after, receipt, seatReference: seated.camera, capture,
    firstMoveMark: receipt?.snapshotMark, firstChangedFrameMark: null,
    snapshotToRenderStartMs: null, snapshotToRenderEndMs: null, snapshotToPresentationMs: null };
  const failure = status => ({ ...trial, status });
  if (receipt?.snapshotMark !== 'orbit:confirmed-respawn:snapshot' || !Number.isFinite(receipt.snapshotAt) ||
      !Number.isFinite(receipt.handlerReturnedAt) || receipt.handlerReturnedAt < receipt.snapshotAt ||
      !Number.isSafeInteger(receipt.tick) || capture?.label !== label || capture.start > receipt.snapshotAt ||
      capture.end < receipt.handlerReturnedAt || capture.events.length || Object.values(capture.dropped).some(Boolean))
    return failure('incomplete-respawn-capture');
  if (!before.connected || !after.connected || before.mode !== 'DEFAULT' || !before.defeated || before.canDrive ||
      before.recoveryLabel !== 'Waiting for safe spawn' || after.defeated || !after.canDrive || after.mode !== 'FIRST_PERSON' ||
      after.respawns !== before.respawns + 1 || !Number.isSafeInteger(before.respawns) || after.recoveryLabel !== null ||
      !before.scene || before.scene !== after.scene || after.scene !== seated.identities?.scene ||
      !after.camera || after.camera !== seated.identities?.camera ||
      capture.before?.scene !== before.scene || capture.before?.defeated !== true || capture.before.mode !== 'DEFAULT' ||
      capture.before.tick >= receipt.tick || after.tick < receipt.tick ||
      near(before.body, after.body, .01) || !near(after.body, receipt.body, .01) || !near(after.body, seated.body, .01) ||
      seated.cameraMode !== 'FIRST_PERSON' || !seated.cockpit?.instruments || !near(revived.camera, seated.camera, .15))
    return failure('unverified-safe-spawn-transition');
  // Camera mode can flip while the submitted camera still sees the wreck.
  // Require the occupied cockpit at its original safe-spawn eye position.
  const frames = capture.frames.filter(f => f.at >= receipt.snapshotAt);
  const frame = frames.find(f => f.connected && f.visible && !f.loading && !f.overlay && !f.covered &&
    f.mode === 'FIRST_PERSON' && f.defeated === false && f.tick >= receipt.tick &&
    f.scene === after.scene && f.camera === after.camera && near(f.body, receipt.body, .01) &&
    f.recovery?.canDrive && f.recovery.cockpitReady && f.recovery.bannerVisible === false &&
    f.recovery.respawns === after.respawns && near(f.recovery.authoritativeBody, receipt.body, .01) &&
    near([f.x, f.y, f.z], seated.camera, .15));
  if (!frame || !Number.isFinite(frame.finishedAt) || frame.finishedAt < frame.at ||
      frame.finishedAt > capture.end || frame.mark !== 'orbit:' + label + ':frame:' + frame.render)
    return failure('no-restored-cockpit-render');
  return { ...trial, status: 'matched-restored-cockpit-render', firstChangedFrameMark: frame.mark,
    firstChangedFrame: frame.render, firstChangedFrameAt: frame.at, rendersBeforeRestoredCockpit: frames.indexOf(frame),
    snapshotHandlerMs: receipt.handlerReturnedAt - receipt.snapshotAt,
    snapshotToRenderStartMs: frame.at - receipt.snapshotAt, snapshotToRenderEndMs: frame.finishedAt - receipt.snapshotAt };
}

export function attachRespawnPresentation(trial, trace) {
  const result = { ...trial, ...trace };
  if (trial.status !== 'matched-restored-cockpit-render') return result;
  const p = trace?.presentation, pipeline = trace?.changedFramePipeline;
  if (p?.label !== label || p.status !== 'matched-browser-frame' || p.firstChangedFrameMark !== trial.firstChangedFrameMark ||
      p.firstMoveMark !== trial.firstMoveMark || pipeline?.label !== label || p.frameId !== pipeline.frameId ||
      pipeline.status !== 'matched-pipeline' || !pipeline.complete ||
      pipeline.originatingMainFrame?.status !== 'matched-originating-main-frame' || !Number.isFinite(p.moveToBrowserPresentationMs) ||
      p.moveToBrowserPresentationMs < 0)
    return { ...result, status: 'unmatched-restored-cockpit-presentation' };
  return { ...result, status: 'matched-visible-recovery', snapshotToPresentationMs: p.moveToBrowserPresentationMs };
}
