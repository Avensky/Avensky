import assert from 'node:assert/strict';
import test from 'node:test';
import { hasOriginalNeedles, respawnBoundary, respawnFrameMarks, summarizeOriginalHudRespawn, summarizePreviousWreck } from '../scripts/harbor-original-hud-respawn.mjs';

const meterNames = ['Speed', 'Engine RPM', 'Fuel', 'Coolant temperature'];
const hud = () => ({ selection: 'on-screen', enabled: true, inViewport: true,
  needles: meterNames.map(meter => ({ meter, visible: true, opacity: 1, angle: 'rotate(-25.51deg)' })) });
function capture() {
  const camera = { mode: 'FIRST_PERSON', scene: 'Harbor', camera: 'camera', position: [2, 3, 4], body: [2, 2, 4] };
  const frames = Array.from({ length: 8 }, (_, i) => ({ ...camera, render: 51+i, marker: 'orbit:confirmed-respawn:frame:'+(51+i),
    tick: 13, respawns: 1, mode: 'FIRST_PERSON', covered: false, canDrive: true, ready: true, finished: true,
    hud: hud(), centerTargets: ['warm'], faceDraws: 1 }));
  const marks = respawnFrameMarks(frames);
  const trace = marks.map((m, i) => ({ ...m, status: 'matched-browser-frame', frameId: String(i), moveToBrowserPresentationMs: 100+i }));
  const pipeline = trace.map((p, i) => ({ label: p.label, frameId: p.frameId, status: 'matched-pipeline', complete: true,
    animationFramesSharingFeedback: 1, originatingMainFrame: { status: 'matched-originating-main-frame', sourceFrameNumber: 200+i } }));
  const input = { capture: { receiptAt: 12, tick: 13, frames, before: 50, warm: { target: 'warm', scene: 'Harbor', render: 32 } },
    drivingHud: hud(), restoredHud: hud(), seated: camera,
    before: { mode: 'DEFAULT', scene: 'Harbor', connected: true, defeated: true, canDrive: false, tick: 12, label: 'Waiting for safe spawn', respawns: 0, body: [10, 20, 30] },
    after: respawnBoundary({ cameraMode: 'FIRST_PERSON', connected: true, canDrive: true, tick: 14, recoveryLabel: null,
      identities: { scene: 'Harbor', camera: 'camera' }, camera: camera.position, body: camera.body, health: { defeated: false, stats: { respawns: 1 } } }) };
  return { input, frames, trace, pipeline, score: () => summarizeOriginalHudRespawn(input, trace, pipeline) };
}

test('identifies the original four visible needles and their display choice', () => {
  assert.equal(hasOriginalNeedles(hud()), true);
  for (const mutate of [h => h.selection = 'auto', h => h.enabled = false, h => h.inViewport = false,
    h => h.needles.pop(), h => h.needles[0].meter = 'Engine RPM', h => h.needles[1].opacity = 0,
    h => h.needles[2].visible = false, h => h.needles[3].angle = 'none']) {
    const h = hud(); mutate(h); assert.equal(hasOriginalNeedles(h), false);
  }
});

test('records the first seated, refreshed-mirror and visible-needle frames independently', () => {
  const r = capture();
  r.frames[0].position = [2, 3.1, 4];
  r.frames[1].centerTargets = ['stale'];
  r.frames[2].hud.needles[0].opacity = 0;
  const s = r.score();
  assert.equal(s.status, 'captured');
  assert.deepEqual([s.seat.firstRender, s.seatAndMirror.firstRender, s.seatMirrorAndNeedleDom.firstRender], [52,53,54]);
  assert.deepEqual([s.seat.snapshotToPresentationMs, s.seatAndMirror.snapshotToPresentationMs, s.seatMirrorAndNeedleDom.snapshotToPresentationMs], [101,102,103]);
  assert.equal(s.drivingNeedlesVerified && s.restoredNeedlesVerified, true);
});

test('coalesced, unlinked, duplicated and missing feedback cannot establish a first display time', () => {
  for (const mutate of [r => r.pipeline[0].animationFramesSharingFeedback = 2,
    r => r.pipeline[0].originatingMainFrame.status = 'no-owner', r => r.pipeline[0].originatingMainFrame.sourceFrameNumber = null,
    r => r.trace[0].firstMoveMark = 'wrong', r => r.trace[0].frameId = r.trace[2].frameId,
    r => r.pipeline[0].frameId = 'other', r => r.trace[0].status = 'no-matching-presentation-feedback']) {
    const r = capture(); mutate(r); const { seat } = r.score();
    assert.equal(seat.status,'unresolved-first-qualifying-render');
    assert.equal(seat.firstRender,51); assert.equal(seat.snapshotToPresentationMs,null);
    assert.equal(seat.earliestVerifiedRender,52); assert.deepEqual(seat.earlierQualifyingRendersWithoutFeedback,[51]);
  }
});

test('rejects inconsistent same-session recovery, gaps and unfinished renders', () => {
  for (const mutate of [r => r.input.before.canDrive = true, r => r.input.after.respawns++,
    r => r.input.after.scene = 'replacement', r => r.input.capture.tick = r.input.before.tick,
    r => r.input.capture.receiptAt = null, r => r.frames.pop(), r => r.frames[2].render++, r => r.frames[0].finished = false]) {
    const r = capture(); mutate(r); assert.equal(r.score().seat, undefined);
  }
});

test('checks warm target and mirror face on the same seated frame', () => {
  for (const mutate of [r => r.input.capture.warm = null, r => r.input.capture.warm.render = 51,
    r => r.input.capture.warm.scene = 'garage', r => r.frames.forEach(f => f.centerTargets = []),
    r => r.frames.forEach(f => f.faceDraws = 0)]) {
    const r = capture(); mutate(r); const score = r.score();
    assert.equal(score.seat.firstRender,51); assert.equal(score.seatAndMirror.status,'no-qualifying-render');
  }
});

function priorWreck() {
  const r = capture();
  const marker = 'orbit:pre-respawn-wreck:frame:50';
  r.input.capture.previousWreck = { render: 50, marker, scene: 'Harbor', camera: 'wreck-camera', distance: 8 };
  r.input.before.camera = 'wreck-camera';
  const event = (name, ts) => ({ name, ts, pid: 1, tid: 9 });
  const native = { start: event(marker,1000), end: event(marker+':return',1200), receipt: event('orbit:confirmed-respawn:snapshot',2000),
    presentation: { ...r.trace[0], frameId: 'wreck', firstMoveMark: marker, firstChangedFrameMark: marker, moveToBrowserPresentationMs: 3.2 },
    pipeline: { ...r.pipeline[0], frameId: 'wreck', intervalsMs: { renderToSubmit: 1.5 } } };
  return { ...r, native, score: () => summarizePreviousWreck(r.input.capture,r.input.before,r.input.seated,native,r.trace) };
}

test('compares a pitched exterior with the measured cockpit instead of a fixed horizontal orbit radius', () => {
  const r = priorWreck();
  r.input.seated.position = [2.36, 3, 4];
  r.input.capture.previousWreck.distance = 3.958;
  assert.equal(r.score().status, 'matched-previous-wreck');
  r.input.capture.previousWreck.distance = .38;
  assert.equal(r.score().status, 'unresolved-previous-wreck');
  r.input.capture.previousWreck.distance = 3.958;
  r.input.seated.position = null;
  assert.equal(r.score().status, 'unresolved-previous-wreck');
});

test('preserves the last real wreck return and signed submission and presentation offsets', () => {
  const r=priorWreck();
  const times=s=>[s.returnFromReceiptMs,s.submitFromReceiptMs,s.presentationFromReceiptMs];
  assert.deepEqual(times(r.score()),[-.8,.5,2.2]);
  r.native.receipt.ts=5000;
  assert.deepEqual(times(r.score()),[-3.8,-2.5,-.8]);
});

test('earlier, ambiguous, incomplete or cross-thread wrecks cannot stand in for the last wreck', () => {
  for (const mutate of [r=>r.input.capture.before++, r=>r.input.capture.previousWreck.camera='garage',
    r=>r.input.capture.previousWreck.distance=0, r=>r.native.end.ts=2100, r=>r.native.end.tid=10,
    r=>r.native.receipt.name='wrong',r=>r.native.presentation.frameId=r.trace[0].frameId,
    r=>r.native.pipeline.intervalsMs.renderToSubmit=.01, r=>r.native.pipeline.intervalsMs.renderToSubmit=20]) {
    const r=priorWreck(); mutate(r);
    assert.equal(r.score().status,'unresolved-previous-wreck');
    assert.equal(r.score().presentationFromReceiptMs,null);
  }
});

test('repeated compositor source cannot identify two distinct recovery renders', () => {
  const r = capture();
  r.pipeline[1].originatingMainFrame.sourceFrameNumber = r.pipeline[0].originatingMainFrame.sourceFrameNumber;
  const { seat } = r.score();
  assert.deepEqual(seat.earlierQualifyingRendersWithoutFeedback, [51, 52]);
  assert.equal(seat.snapshotToPresentationMs, null);
  assert.equal(seat.earliestVerifiedRender, 53);
});

test('missing native cases preserve incomplete scene evidence', () => {
  const r = capture();
  r.input.capture.frames = [];
  assert.equal(summarizeOriginalHudRespawn(r.input).status, 'incomplete-render-window');
});
