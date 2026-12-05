import assert from 'node:assert/strict';
import test from 'node:test';
import { attachRespawnPresentation, summarizeHarborRespawn } from '../scripts/harbor-respawn.mjs';

function scenario() {
  const label = 'confirmed-respawn', body = [-57.2, .43, -270], position = [-56.84, 1.43, -270.11];
  const live = { connected: true, cameraMode: 'FIRST_PERSON', canDrive: true, health: { defeated: false, stats: { respawns: 1 } },
    recoveryLabel: null, body, camera: position, cockpit: { instruments: true }, tick: 15, identities: { camera: 'cameraA', scene: 'harbor' } };
  const waiting = { ...live, cameraMode: 'DEFAULT', body: [-54, .43, -247], canDrive: false, tick: 10,
    health: { defeated: true, stats: { respawns: 0 } }, recoveryLabel: 'Waiting for safe spawn' };
  const receipt = { snapshotMark: 'orbit:confirmed-respawn:snapshot', snapshotAt: 10, handlerReturnedAt: 12, tick: 11, body };
  const frame = { render: 5, at: 36, finishedAt: 38, mark: 'orbit:confirmed-respawn:frame:5', camera: 'cameraA', scene: 'harbor',
    connected: true, covered: false, loading: false, overlay: null, visible: true, mode: 'FIRST_PERSON', defeated: false, tick: 12, body,
    x: position[0], y: position[1], z: position[2],
    recovery: { canDrive: true, respawns: 1, authoritativeBody: body, bannerVisible: false, cockpitReady: true } };
  const capture = { label, start: 9, end: 66, events: [], dropped: { frames: 0 }, before: { scene: 'harbor', defeated: true, mode: 'DEFAULT', tick: 10 },
    frames: [{ ...frame, at: 30, finishedAt: 33, render: 4, mark: 'orbit:confirmed-respawn:frame:4', z: -246 }, frame] };
  return { live, waiting, capture, receipt, summarize() { return summarizeHarborRespawn({ receipt, capture }, waiting, live, live); } };
}

test('uses the first submitted cockpit at the recovered seat, even when the camera mode switched earlier', () => {
  const result = scenario().summarize();
  assert.equal(result.status, 'matched-restored-cockpit-render');
  assert.equal(result.firstChangedFrame, 5);
  assert.equal(result.rendersBeforeRestoredCockpit, 1);
  assert.equal(result.snapshotHandlerMs, 2);
  assert.equal(result.snapshotToRenderStartMs, 26);
  assert.equal(result.snapshotToRenderEndMs, 28);
  assert.equal(result.snapshotToPresentationMs, null);
});

test('rejects a timer without authoritative recovery, a remount, and incomplete capture', () => {
  const s = scenario();
  s.waiting.health.stats.respawns = 1;
  assert.equal(s.summarize().status, 'unverified-safe-spawn-transition');
  s.waiting.health.stats.respawns = 0;
  s.waiting.identities = { scene: 'other' };
  assert.equal(s.summarize().status, 'unverified-safe-spawn-transition');
  s.capture.dropped.frames = 1;
  assert.equal(s.summarize().status, 'incomplete-respawn-capture');
});

test('requires a visible, completed, drive-ready render at the confirmed player pose', () => {
  for (const change of [f => { f.covered = true; }, f => { f.finishedAt = null; },
    f => { f.recovery.canDrive = false; }, f => { f.recovery.bannerVisible = true; },
    f => { f.recovery.cockpitReady = false; }, f => { f.recovery.authoritativeBody = [0, 0, 0]; }]) {
    const s = scenario();
    change(s.capture.frames[1]);
    assert.equal(s.summarize().status, 'no-restored-cockpit-render');
  }
});

test('requires the originating frame and snapshot marker before reporting time to browser presentation', () => {
  const t = scenario().summarize();
  const presentation = { label: t.label, status: 'matched-browser-frame', frameId: 'f', firstMoveMark: t.firstMoveMark,
    firstChangedFrameMark: t.firstChangedFrameMark, moveToBrowserPresentationMs: 175 };
  const changedFramePipeline = { label: t.label, frameId: 'f', status: 'matched-pipeline', complete: true,
    originatingMainFrame: { status: 'matched-originating-main-frame' } };
  for (const trace of [{ presentation }, { presentation, changedFramePipeline: { ...changedFramePipeline, frameId: 'other' } },
    { presentation: { ...presentation, firstMoveMark: 'different-snapshot' }, changedFramePipeline },
    { presentation, changedFramePipeline: { ...changedFramePipeline, originatingMainFrame: null } }]) {
    const result = attachRespawnPresentation(t, trace);
    assert.equal(result.status, 'unmatched-restored-cockpit-presentation');
    assert.equal(result.snapshotToPresentationMs, null);
  }
  const result = attachRespawnPresentation(t, { presentation, changedFramePipeline });
  assert.equal(result.status, 'matched-visible-recovery');
  assert.equal(result.snapshotToPresentationMs, 175);
});
