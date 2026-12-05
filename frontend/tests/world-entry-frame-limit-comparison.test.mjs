import assert from 'node:assert/strict';
import test from 'node:test';
import { compareFrameLimit, frameLimitTable } from '../scripts/compare-frame-limit.mjs';

const modes = ['plain', 'observe', 'limit', 'limit', 'observe', 'plain'];
const labels = ['touch-first-impact', 'touch-settled-wreck', 'touch-healthy-exterior'];
const digest = { sha256: 'digest' };

function fixture() {
  return modes.map((mode, index) => {
    const scene = 'scene-' + index, camera = 'camera-' + index, body = [0, 0, 0];
    const point = { x: 280, y: 100 };
    const home = { scene, camera, body, mode: 'DEFAULT', defeated: true, x: 0, y: 2, z: 5.6, lookYaw: 0 };
    const roads = { world: 7, map: 'harbor_gate', scene, visual: 127, fallback: 0 };
    const trials = labels.map((label, i) => ({
      label, status: 'responded', delivery: 'complete', firstMoveMark: label + '-move', firstMoveAt: 100 * i + 1,
      firstChangedFrameMark: label + '-frame', firstChangedFrame: i + 1,
    }));
    const captures = trials.map(t => ({
      label: t.label, start: t.firstMoveAt - 1, commandRoundTripMs: { touchMove: 79 },
      events: [{ mark: t.firstMoveMark, at: t.firstMoveAt, type: 'pointermove', pointerType: 'touch', isPrimary: true, trusted: true, canvas: true }],
      frames: [{ mark: t.firstChangedFrameMark, at: t.firstMoveAt + 4, render: t.firstChangedFrame, scene, camera }],
    }));
    const limited = mode === 'limit', instrumented = mode !== 'plain';
    const samples = trials.flatMap(t => [
      ...(limited ? [{ scene, camera, mode: 'DEFAULT', map: 'harbor_gate', eligible: true, pollMs: instrumented ? 0.2 : null, reason: 'pending', submitted: false, at: t.firstMoveAt + 1 }] : []),
      { scene, camera, mode: 'DEFAULT', map: 'harbor_gate', eligible: true, pollMs: instrumented ? 0.2 : null, render: t.firstChangedFrame, submitted: true, at: t.firstMoveAt + 4, reason: 'ready' },
    ]);
    const settings = { windowMs: 3000, steps: 16, dx: 96 };
    const motionLabels = ['motion-wreck', 'motion-healthy'];
    return {
      source: { frameLimitObserver: digest, frameLimitMotion: digest, framePipelineAnalysis: digest, roads: Array(6).fill(digest),
        map: digest, brz: digest, hero: digest, build: { productionParity: { verifiedInputs: 1, commit: 'head' },
          bundleReceiptSha256: 'bundle', sourceReceiptSha256: 'source' } },
      environment: { productionBase: 'head' }, settings: { frameLimit: mode, touchOrbit: true, inputLatency: true,
        multiprocess: true, coldFirstRecoveryOnly: true, framePipelineOnly: true }, anchor: 'fatal-snapshot', point, dx: 96, angleThresholdRadians: .01,
      inputControls: { processes: { mode: 'standard-multiprocess', separateRenderer: true, separateGpu: true },
        syntheticPointerActionsEnabled: false, canvas: { bufferWidth: 422, bufferHeight: 195 } },
      roads: { wreck: roads, healthy: roads }, controls: { wreck: { frames: [home] }, healthy: { frames: [{ ...home, defeated: false }] } },
      trials, captures, frameLimit: { mode, eligibilityScope: 'visible-harbor-exterior', resumes: [], attempts: samples.length, submitted: 3, skipped: limited ? 3 : 0, pending: 0, maxFenceAgeMs: 1000,
        samples, droppedSamples: 0, failures: [], counters: { eligible: samples.length, protected: 1, issued: instrumented ? 3 : 0,
          polls: instrumented ? 3 : 0, timeouts: limited ? 3 : 0, failOpen: 0, clockTimeout: 0, resumed: 0 } },
      frameLimitMotionCapture: motionLabels.map(label => ({ label, point, rest: { frames: [{ ...home, bearing: 0 }] },
        capture: { end: 3500, events: [{ type: 'pointermove', at: 0, x: point.x + 8 }, { type: 'pointermove', at: 3020, x: point.x + 96 }] } })),
      presentation: {
        cases: trials.map(t => ({ ...t, frameId: t.label + '-id', status: 'matched-browser-frame',
          moveToBrowserPresentationMs: limited ? 104 : 204, renderMarkToPresentationMs: limited ? 100 : 200 })),
        changedFramePipeline: { cases: trials.map(t => ({ label: t.label, frameId: t.label + '-id',
          status: 'matched-pipeline', renderToFeedbackMs: limited ? 100 : 200,
          originatingMainFrame: { status: 'matched-originating-main-frame', reporterState: 'STATE_PRESENTED_ALL' } })) },
        inputLatency: { cases: trials.map(t => ({ label: t.label, firstMoveMark: t.firstMoveMark, status: 'matched-input-stages', generationToDomMs: 70 })) },
        frameLimitMotion: { settings, cases: motionLabels.map(label => ({ label, settings, point, scene, camera, body,
          roadVisualCount: 127, homeBearing: 0, windowMs: 3000, attemptedMoves: 16, deliveredMoves: 14, status: 'measured', fullDistanceDelivered: true,
          heldWindow: true, feedbackComplete: true, tickAdvance: 45, matchedFrames: 4, missingFeedback: 0, ambiguousPresentations: 0,
          submittedFrames: 4, uniquePresentedUpdates: 3, longestGapMs: 1000, presentedTravelRadians: .14 })) },
      },
    };
  });
}

test('six matched independent processes preserve native, DOM, host and submission clocks', () => {
  const result = compareFrameLimit(fixture()), t = result.runs[2].single[0];
  assert.equal(t.hostMoveMs, 79);
  assert.equal(t.generationToFeedbackMs, 174);
  assert.equal(t.domToFeedbackMs, 104);
  assert.equal(t.renderToFeedbackMs, 100);
  assert.equal(t.domToRenderMs, 4);
  assert.equal(t.withheldAfterMove, 1);
  assert.deepEqual(result.coldPairs.map(p => p.nativeVsObserveMs), [-100, -100]);
  assert.match(frameLimitTable(result), /18 of 18 single swipes/);
});

test('missing delivery, ambiguous presentation, unrelated native input and incomplete motion remain in the denominator', () => {
  const docs = fixture(), d = docs[2];
  const [cold, wreck, healthy] = d.trials;
  cold.status = 'incomplete-delivery'; cold.firstMoveMark = null;
  d.presentation.cases[1].firstChangedFrameMark = cold.firstChangedFrameMark;
  d.presentation.inputLatency.cases[2].firstMoveMark = wreck.firstMoveMark;
  d.presentation.frameLimitMotion.cases[0].feedbackComplete = false;
  d.presentation.frameLimitMotion.cases[1].tickAdvance = 0;
  const result = compareFrameLimit(docs), r = result.runs[2];
  assert.deepEqual(r.single.map(t => t.status), ['incomplete-delivery', 'no-unique-presentation', 'presented']);
  assert.equal(r.single[2].label, healthy.label);
  assert.equal(r.single[2].generationToFeedbackMs, undefined);
  assert.equal(result.coldPairs[0].nativeVsPlainMs, null);
  assert.deepEqual(r.continuous.map(m => m.comparable), [false, false]);
  assert.match(frameLimitTable(result), /16 of 18 single swipes/);
});

test('rejects a different bundle, stimulus, scene reuse, invalid pose and admission accounting', () => {
  const checks = [
    d => d[3].source.build.bundleReceiptSha256 = 'other',
    d => d[2].dx = 80,
    d => d[4].settings.frameLimit = 'plain',
    d => d[5] = d[0],
    d => d[1].presentation.frameLimitMotion.cases[0].body = [1, 2, 3],
    d => d[3].frameLimitMotionCapture[0].rest.frames[0].x += 1,
    d => d[2].frameLimit.attempts++,
    d => d[0].frameLimit.counters.polls++,
  ];
  for (const change of checks) {
    const d = fixture(); change(d);
    assert.throws(() => compareFrameLimit(d));
  }
});

test('retains failed-open limit timings and missing queue attribution as qualified outcomes', () => {
  const d = fixture(); d[2].frameLimit.counters.failOpen = 1;
  d[2].frameLimit.failures.push({ at: 50, permanent: false, reason: 'fence-age-limit' });
  d[2].frameLimit.counters.clockTimeout = 1;
  d[2].presentation.changedFrameWebglQueue = { cases: [{ label: labels[0], frameMark: 'other', status: 'matched',
    distinctWebglHandlers: 1, batches: [{ clientToServiceFlowMs: 500 }], firstBatchPriorWork: { earlierSceneBatches: 4 } }] };
  const r = compareFrameLimit(d);
  assert.equal(r.runs[2].limiter.status, 'watchdog-outstanding');
  assert.equal(r.runs[2].single[0].firstBatchWaitMs, undefined);
  assert.match(frameLimitTable(r), /fence-age-limit/);
});

test('preserves Blink-only feedback and excludes it or failed-open submissions from paired deltas', () => {
  const d = fixture();
  d[2].presentation.changedFramePipeline.cases[0].frameId = 'another-frame';
  d[3].frameLimit.samples.find(s => s.submitted).reason = 'fail-open';
  const r = compareFrameLimit(d);
  assert.equal(r.runs[2].single[0].status, 'blink-feedback-only');
  assert.equal(r.runs[2].single[0].domToFeedbackMs, 104);
  assert.equal(r.runs[3].single[0].admissionAtChange, 'fail-open');
  assert.deepEqual(r.coldPairs.map(p => p.nativeVsPlainMs), [null, null]);
});

test('motion windows exclude fallback-only, mixed, and uncertain treatment, and report late final moves', () => {
  const d = fixture(), limited = d[2], probe = limited.frameLimit;
  // Fallback is active before the first scored move and no active owner resumes.
  probe.failures = [{ at: -20, reason: 'fence-age-limit', permanent: false }];
  probe.counters.failOpen = probe.counters.clockTimeout = 1;
  for (const sample of probe.samples) { sample.reason = 'fallback-pending'; sample.submitted = true; }
  probe.submitted = probe.attempts; probe.skipped = 0;
  let m = compareFrameLimit(d).runs[2].continuous[0];
  assert.equal(m.window.exposure, 'fallback-only');
  assert.equal(m.comparable, false);
  assert.equal(m.window.movesInWindow, 1);
  assert.equal(m.window.lastMoveVsEndMs, 20);
  assert.equal(m.window.fullDistanceInWindow, false);
  probe.samples.at(-1).reason = 'ready';
  m = compareFrameLimit(d).runs[2].continuous[0];
  assert.equal(m.window.exposure, 'mixed');
  assert.equal(m.comparable, false);
  // If a rebound owner was already active before contact, it qualifies.
  for (const sample of probe.samples) sample.reason = 'ready';
  probe.samples[0].at = -5;
  probe.resumes = [{ at: 0, failureAt: -20, reason: 'fence-signaled' }]; probe.counters.resumed = 1;
  assert.equal(compareFrameLimit(d).runs[2].continuous[0].window.exposure, 'active');
  probe.failures.push({ at: 2990, permanent: true, reason: 'fence-submit-error' }); probe.counters.failOpen++;
  assert.equal(compareFrameLimit(d).runs[2].continuous[0].window.exposure, 'mixed');
  probe.droppedSamples = 1; probe.attempts++; probe.submitted++; probe.samples[0].at = 5;
  m = compareFrameLimit(d).runs[2].continuous[0];
  assert.equal(m.window.exposure, 'unverified');
  assert.equal(m.comparable, false);
});

test('a resumed limiter can provide verified cold evidence, while an inactive or unexercised control cannot', () => {
  const d = fixture(), p = d[2].frameLimit;
  p.failures.push({ at: -2, reason: 'fence-age-limit', permanent: false });
  p.resumes.push({ at: 0, failureAt: -2, reason: 'scope-exit' });
  p.counters.clockTimeout = p.counters.resumed = p.counters.failOpen = 1;
  let r = compareFrameLimit(d);
  assert.equal(r.runs[2].limiter.status, 'watchdogs-resumed');
  assert.equal(r.runs[2].single[0].exercise, 'withheld');
  assert.equal(r.coldPairs[0].nativeVsObserveMs, -100);
  const observer = d[1].frameLimit.samples[0];
  observer.reason = 'fallback-pending';
  r = compareFrameLimit(d);
  assert.equal(r.coldPairs[0].nativeVsObserveMs, null);
  assert.equal(r.coldPairs[0].nativeVsPlainMs, -100);
  const candidate = p.samples.shift();
  p.attempts--; p.skipped--; p.counters.eligible--;
  assert.equal(candidate.reason, 'pending');
  r = compareFrameLimit(d);
  assert.equal(r.runs[2].single[0].exposure, 'active');
  assert.equal(r.runs[2].single[0].exercise, 'no-frame-withheld');
  assert.equal(r.coldPairs[0].nativeVsPlainMs, null);
});

test('rejects cockpit eligibility and resumes that cannot identify a watchdog episode', () => {
  const d = fixture();
  d[1].frameLimit.samples[0].mode = 'FIRST_PERSON';
  assert.throws(() => compareFrameLimit(d), /outside the Harbor exterior/);
  d[1].frameLimit.samples[0].mode = 'DEFAULT';
  d[1].frameLimit.resumes = [{ at: 100, failureAt: 0, reason: 'fence-signaled' }];
  d[1].frameLimit.counters.resumed = 1;
  assert.throws(() => compareFrameLimit(d), /transient watchdog/);
});
