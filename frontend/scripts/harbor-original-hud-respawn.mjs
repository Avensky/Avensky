// Report the earliest submitted frame for each endpoint, even if Chromium
// coalesced it. A later matched witness must never supply the earlier time.
const meters = ['Coolant temperature', 'Engine RPM', 'Fuel', 'Speed'];
const seatTolerance = .03;
const near = (a, b, limit) => [a, b].every(p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) &&
  Math.hypot(...a.map((x, i) => x - b[i])) <= limit;

export function hasOriginalNeedles(hud) {
  if (hud?.selection !== 'on-screen' || !hud.enabled || !hud.inViewport || hud.needles?.length !== meters.length) return false;
  return meters.every(meter => hud.needles.some(n => n.meter === meter && n.visible &&
    Number.isFinite(n.opacity) && n.opacity > 0 && /^rotate\(-?[\d.]+deg\)$/.test(n.angle)));
}

export function respawnFrameMarks(frames) {
  return frames.map(f => ({ label: 'confirmed-respawn', firstMoveMark: 'orbit:confirmed-respawn:snapshot',
    firstChangedFrameMark: f.marker }));
}

function exactFeedback(p, pipe, marker, anchor, presentation, pipelines) {
  const sourceFrame = pipe?.originatingMainFrame?.sourceFrameNumber;
  return p?.status === 'matched-browser-frame' && typeof p.frameId === 'string' && p.frameId.length > 0 &&
    presentation.filter(row => row?.frameId === p.frameId).length === 1 && p.firstChangedFrameMark === marker &&
    p.firstMoveMark === anchor && Number.isFinite(p.moveToBrowserPresentationMs) && p.moveToBrowserPresentationMs >= 0 &&
    pipe?.frameId === p.frameId && pipe.status === 'matched-pipeline' && pipe.complete &&
    pipe.animationFramesSharingFeedback === 1 && pipe.originatingMainFrame?.status === 'matched-originating-main-frame' &&
    Number.isSafeInteger(sourceFrame) && pipelines.filter(row => row?.originatingMainFrame?.sourceFrameNumber === sourceFrame).length === 1;
}

export function summarizePreviousWreck(capture, before, seated, native, recoveryCases, recoveryPipelines = []) {
  const wreck = capture.previousWreck;
  // Pitch changes an orbit's horizontal radius. Compare the observed offset
  // to this BRZ's measured driver seat, allowing the same seat tolerance.
  const seatOffset = Math.hypot(seated.position?.[0] - seated.body?.[0], seated.position?.[2] - seated.body?.[2]);
  const result = { frame: wreck ?? null, evidence: native ?? null, status: 'unresolved-previous-wreck',
    seatedHorizontalOffset: Number.isFinite(seatOffset) ? seatOffset : null,
    returnFromReceiptMs: null, submitFromReceiptMs: null, presentationFromReceiptMs: null };
  if (!wreck || wreck.render !== capture.before || wreck.scene !== before.scene || wreck.camera !== before.camera ||
      !Number.isFinite(wreck.distance) || !(wreck.distance > seatOffset + seatTolerance) ||
      wreck.marker !== 'orbit:pre-respawn-wreck:frame:' + wreck.render || !native) return result;
  const { start, end, receipt, presentation, pipeline } = native;
  if (start?.name !== wreck.marker || end?.name !== wreck.marker + ':return' || receipt?.name !== 'orbit:confirmed-respawn:snapshot' ||
      ![start, end, receipt].every(row => row && Number.isFinite(row.ts) && row.pid === start.pid && row.tid === start.tid) ||
      start.ts > end.ts || end.ts > receipt.ts ||
      !exactFeedback(presentation, pipeline, wreck.marker, wreck.marker, [presentation, ...recoveryCases], [pipeline, ...recoveryPipelines]) ||
      !Number.isFinite(pipeline.intervalsMs?.renderToSubmit)) return result;
  // Native trace timestamps are in microseconds. Compute signed intervals
  // so an earlier submission or presentation remains a valid observation.
  const submitUs = start.ts + Math.round(1000 * pipeline.intervalsMs.renderToSubmit);
  const feedbackUs = start.ts + Math.round(1000 * presentation.moveToBrowserPresentationMs);
  if (submitUs < end.ts || feedbackUs < submitUs) return result;
  return { ...result, status: 'matched-previous-wreck', returnFromReceiptMs: (end.ts - receipt.ts) / 1000,
    submitFromReceiptMs: (submitUs - receipt.ts) / 1000, presentationFromReceiptMs: (feedbackUs - receipt.ts) / 1000 };
}

function endpoint(frames, predicate) {
  const candidates = frames.filter(predicate), first = candidates[0], verified = candidates.find(f => f.matched);
  return { status: !first ? 'no-qualifying-render' : first.matched ? 'matched-first-qualifying-render' : 'unresolved-first-qualifying-render',
    earlierQualifyingRendersWithoutFeedback: candidates.filter(f => !f.matched && (!verified || f.render < verified.render)).map(f => f.render),
    firstRender: first?.render ?? null, firstFrameId: first?.matched ? first.presentation.frameId : null,
    snapshotToPresentationMs: first?.matched ? first.presentation.moveToBrowserPresentationMs : null,
    earliestVerifiedRender: verified?.render ?? null,
    earliestVerifiedMs: verified?.presentation.moveToBrowserPresentationMs ?? null };
}

function preRenderTiming(capture, frames, endpoint, respawns) {
  const index = frames.findIndex(f => f.render === endpoint?.firstRender);
  const frame = frames[index], first = capture.firstLoop, loop = frame?.loop;
  const observation = capture.dispatchReturn;
  const result = { status: 'unresolved-pre-render', render: frame?.render ?? null, frameId: endpoint?.firstFrameId ?? null,
    earlierMainRenders: index < 0 ? null : index, receiptTick: capture.tick, player: capture.player ?? null,
    receiptAt: capture.receiptAt, dispatchReturn: observation ?? null, firstLoop: first ?? null, selectedLoop: loop ?? null,
    mainSceneAt: frame?.sceneAt ?? null, nativeReceiptToMainSceneMs: frame?.presentation?.moveToRenderMarkMs ?? null,
    intervalsMs: null, cameraStore: { status: 'unresolved-camera-store', observations: capture.cameraChanges ?? [] } };
  const samePacket = sample => sample && Number.isFinite(sample.at) && sample.tick === capture.tick && capture.player &&
    sample.player === capture.player && sample.respawns === respawns && sample.defeated === false && sample.mode === 'FIRST_PERSON';
  const camera = result.cameraStore.observations;
  if (Number.isFinite(capture.receiptAt) && samePacket(observation) && camera.length === 1 && samePacket(camera[0]) &&
      capture.receiptAt <= camera[0].at && camera[0].at <= observation.at)
    result.cameraStore = { ...result.cameraStore, status: 'observed-camera-store',
      receiptToObservationMs: camera[0].at - capture.receiptAt, observationToDispatchReturnMs: observation.at - camera[0].at };
  if (endpoint?.status !== 'matched-first-qualifying-render' || !frame?.matched ||
      frame.presentation.frameId !== endpoint.firstFrameId || !samePacket(observation) ||
      first?.index !== 1 || !first.returned || !Number.isSafeInteger(loop?.index) || loop.index < 1 || !loop.returned ||
      first.scene !== frame.scene || loop.scene !== frame.scene || loop.renders?.length !== 1 || loop.renders[0] !== frame.render ||
      frames.filter(f => f.loop?.index === loop.index).length !== 1 ||
      (first.index === loop.index && (first.at !== loop.at || first.renders?.length !== 1 || first.renders[0] !== frame.render)))
    return result;
  const times = [capture.receiptAt, observation.at, first.at, loop.at, frame.sceneAt];
  if (!times.every((v, i) => Number.isFinite(v) && v >= 0 && (i === 0 || times[i-1] <= v))) return result;
  const total = frame.sceneAt - capture.receiptAt;
  // The two native User Timing marks and the page values share the same endpoints.
  // Allow 1ms for browser timer precision when comparing different clock representations.
  if (!Number.isFinite(result.nativeReceiptToMainSceneMs) || Math.abs(result.nativeReceiptToMainSceneMs - total) > 1) return result;
  result.status = 'matched-pre-render';
  result.intervalsMs = { receiptToDispatchReturn: observation.at - capture.receiptAt,
    dispatchReturnToFirstLoop: first.at - observation.at, firstLoopToSelectedLoop: loop.at - first.at,
    selectedLoopToMainScene: frame.sceneAt - loop.at, receiptToMainScene: total };
  return result;
}

export function summarizeOriginalHudRespawn(input, presentation = [], pipelines = [], previousWreck) {
  const { capture, before, after, seated, drivingHud, restoredHud } = input;
  const { frames, warm } = capture;
  const transition = Number.isFinite(capture.receiptAt) && Number.isSafeInteger(capture.tick) &&
    before.connected && before.defeated && !before.canDrive && before.mode === 'DEFAULT' && before.label === 'Waiting for safe spawn' &&
    after.connected && !after.defeated && after.canDrive && after.label === null &&
    after.mode === 'FIRST_PERSON' && seated.mode === 'FIRST_PERSON' &&
    Number.isSafeInteger(before.respawns) && after.respawns === before.respawns + 1 &&
    before.tick < capture.tick && capture.tick <= after.tick && before.scene && before.scene === after.scene &&
    after.scene === seated.scene && after.camera === seated.camera && near(after.body, seated.body, .01) &&
    !near(before.body, after.body, .01);
  const complete = frames.length === 8 && frames.every((f, i) => f.finished && f.render === capture.before + i + 1 &&
    f.marker === 'orbit:confirmed-respawn:frame:' + f.render);
  const evidence = [...presentation, previousWreck?.presentation], sourcePipelines = [...pipelines, previousWreck?.pipeline];
  const results = frames.map((f, i) => {
    const p = presentation[i], pipe = pipelines[i];
    const matched = exactFeedback(p, pipe, f.marker, 'orbit:confirmed-respawn:snapshot', evidence, sourcePipelines);
    const seat = f.ready && f.canDrive && !f.covered && f.tick >= capture.tick && f.respawns === after.respawns &&
      f.mode === 'FIRST_PERSON' && f.scene === seated.scene && f.camera === seated.camera &&
      near(f.body, seated.body, .01) && near(f.position, seated.position, seatTolerance);
    const mirror = Boolean(warm && warm.scene === f.scene && Number.isSafeInteger(warm.render) && warm.render <= capture.before &&
      warm.target && f.centerTargets.length === 1 && f.centerTargets[0] === warm.target && f.faceDraws === 1);
    return { ...f, matched: Boolean(matched), seat: Boolean(seat), mirror, originalNeedles: hasOriginalNeedles(f.hud),
      presentation: p, pipeline: pipe };
  });
  const result = { status: !transition ? 'unverified-safe-spawn' : !complete ? 'incomplete-render-window' : 'captured',
    receiptAt: capture.receiptAt, receiptTick: capture.tick, before, after, seated, warm, drivingHud, restoredHud, frames: results };
  result.drivingNeedlesVerified = hasOriginalNeedles(drivingHud);
  result.restoredNeedlesVerified = hasOriginalNeedles(restoredHud);
  if (transition && complete) {
    result.previousWreck = summarizePreviousWreck(capture, before, seated, previousWreck, presentation, pipelines);
    result.seat = endpoint(results, f => f.seat);
    result.seatAndMirror = endpoint(results, f => f.seat && f.mirror);
    result.seatMirrorAndNeedleDom = endpoint(results, f => f.seat && f.mirror && f.originalNeedles);
  }
  result.preRender = preRenderTiming(capture, results, result.seatMirrorAndNeedleDom, after.respawns);
  return result;
}

export function respawnBoundary(s) {
  return { connected: s.connected, mode: s.cameraMode, defeated: s.health?.defeated, respawns: s.health?.stats?.respawns,
    canDrive: s.canDrive, tick: s.tick, label: s.recoveryLabel, scene: s.identities?.scene,
    camera: s.identities?.camera, position: s.camera, body: s.body };
}
