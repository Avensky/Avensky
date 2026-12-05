import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { changedFrameConditions } from './compare-changed-frames.mjs';

const modes = ['plain', 'observe', 'limit', 'limit', 'observe', 'plain'];
const gestures = ['touch-first-impact', 'touch-settled-wreck', 'touch-healthy-exterior'];
const motionLabels = ['motion-healthy', 'motion-wreck'];
const nonnegative = value => Number.isFinite(value) && value >= 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const ms = value => nonnegative(value) ? value.toFixed(1) : '—';

function unique(rows, predicate) {
  const matches = (rows ?? []).filter(predicate);
  return matches.length === 1 ? matches[0] : undefined;
}

function caseFor(rows, label) {
  return unique(rows, row => row.label === label);
}

function admission(data, mode) {
  const limit = data.frameLimit;
  assert.equal(limit?.mode, mode, 'Limiter receipt must match the requested mode');
  const c = limit.counters;
  for (const value of [limit.attempts, limit.submitted, limit.skipped, limit.droppedSamples, c.eligible,
    c.protected, c.issued, c.polls, c.timeouts, c.failOpen])
    assert(count(value), 'Invalid frame admission count');
  assert(limit.attempts > 0 && c.eligible > 0, 'No eligible scene attempts were observed');
  assert.equal(limit.attempts, limit.submitted + limit.skipped, 'Lost frame admission decisions');
  assert(c.eligible <= limit.attempts && c.protected <= c.eligible && limit.skipped <= c.eligible - c.protected,
    'Protected or ineligible scene skipped');
  assert([0, 1].includes(limit.pending) && c.timeouts <= c.polls, 'Invalid fence receipt');
  if (mode !== 'limit') assert.equal(limit.skipped, 0, 'Reference arm withheld a scene');
  if (mode === 'plain') assert(c.issued === 0 && c.polls === 0, 'Plain control touched a WebGL fence');
  assert(Array.isArray(limit.samples) && Array.isArray(limit.failures), 'Missing admission receipt');
  assert.equal(limit.samples.length + limit.droppedSamples, limit.attempts, 'Incomplete admission sample accounting');
  assert.equal(limit.eligibilityScope, 'visible-harbor-exterior', 'Expected exterior-scoped limiter');
  assert(limit.samples.every(s => !s.eligible || s.mode === 'DEFAULT' && s.map === 'harbor_gate'),
    'An eligible attempt was outside the Harbor exterior');
  assert(Array.isArray(limit.resumes) && c.resumed === limit.resumes.length && c.failOpen === limit.failures.length,
    'Incomplete watchdog history');
  const watchdogs = limit.failures.filter(f => f.permanent === false);
  assert.equal(c.clockTimeout, watchdogs.length);
  const paired = new Set();
  for (const r of limit.resumes) {
    assert(nonnegative(r.at) && watchdogs.some(f => f.at === r.failureAt && f.at <= r.at) && !paired.has(r.failureAt),
      'Resume needs one recorded transient watchdog suspension');
    paired.add(r.failureAt);
  }
  let status = 'active';
  if (limit.failures.some(f => f.permanent)) status = 'hard-failure-recorded';
  else if (watchdogs.length) status = limit.resumes.length === watchdogs.length ? 'watchdogs-resumed' : 'watchdog-outstanding';
  else if (mode !== 'plain' && (!c.issued || !c.polls)) status = 'unexercised-observer';
  else if (mode === 'limit' && !limit.skipped) status = 'no-frame-withheld';
  return { mode, status, attempts: limit.attempts, eligible: c.eligible, submitted: limit.submitted,
    skipped: limit.skipped, droppedSamples: limit.droppedSamples, polls: c.polls, timeouts: c.timeouts,
    failOpen: c.failOpen, resumed: c.resumed, hardFailures: c.failOpen - c.clockTimeout, failures: limit.failures };
}

function gesture(data, label) {
  const trial = caseFor(data.trials, label), capture = caseFor(data.captures, label);
  const row = { label, status: 'missing-trial', inputStatus: 'unavailable' };
  if (!trial || !capture) return row;
  row.status = trial.status;
  row.delivery = trial.delivery;
  row.hostMoveMs = capture.commandRoundTripMs?.touchMove;
  const move = unique(capture.events, e => e.mark === trial.firstMoveMark && e.type === 'pointermove' &&
    e.trusted && e.canvas && e.pointerType === 'touch' && e.isPrimary);
  if (!move || move.at !== trial.firstMoveAt) {
    if (trial.status === 'responded') row.status = 'no-unique-trusted-move';
    return row;
  }
  const input = caseFor(data.presentation.inputLatency?.cases, label);
  if (input?.firstMoveMark === move.mark) {
    row.inputStatus = input.status;
    if (input.status === 'matched-input-stages' && nonnegative(input.generationToDomMs))
      row.generationToDomMs = input.generationToDomMs;
  }
  if (trial.status !== 'responded') return row;
  const frame = unique(capture.frames, f => f.mark === trial.firstChangedFrameMark);
  const home = data.controls[label === 'touch-healthy-exterior' ? 'healthy' : 'wreck'].frames.at(-1);
  if (!frame || !(frame.at >= move.at) || frame.render !== trial.firstChangedFrame ||
      frame.scene !== home.scene || frame.camera !== home.camera) return { ...row, status: 'unverified-render' };
  row.submissionsToChange = trial.firstMoveToRenderFrames;
  row.domToRenderMs = frame.at - move.at;
  const limit = data.frameLimit;
  const admit = unique(limit.samples, s => s.submitted && s.scene === frame.scene && s.camera === frame.camera && s.render === frame.render);
  if (admit) {
    row.admissionAtChange = admit.reason;
    const period = exposure(limit, frame, capture.start, admit.at);
    row.exposure = period.exposure;
    row.exercise = period.exercise;
    row.treatmentVerified = period.verified;
    if (period.exposure !== 'unverified') {
      row.withheldBeforeMove = limit.samples.filter(s => s.eligible && !s.submitted && s.scene === frame.scene &&
        s.camera === frame.camera && s.at >= capture.start && s.at < move.at).length;
      row.withheldAfterMove = period.skipped - row.withheldBeforeMove;
    }
  }
  const feedback = caseFor(data.presentation.cases, label);
  if (feedback?.status !== 'matched-browser-frame' || !feedback.frameId ||
      feedback.firstChangedFrameMark !== frame.mark || feedback.firstMoveMark !== move.mark ||
      !nonnegative(feedback.moveToBrowserPresentationMs) || !nonnegative(feedback.renderMarkToPresentationMs))
    return { ...row, status: 'no-unique-presentation' };
  const pipeline = caseFor(data.presentation.changedFramePipeline?.cases, label);
  const origin = pipeline?.originatingMainFrame;
  row.status = pipeline?.status === 'matched-pipeline' && pipeline.frameId === feedback.frameId &&
    pipeline.renderToFeedbackMs === feedback.renderMarkToPresentationMs &&
    origin?.status === 'matched-originating-main-frame' && origin.reporterState === 'STATE_PRESENTED_ALL'
    ? 'presented' : 'blink-feedback-only';
  row.renderToFeedbackMs = feedback.renderMarkToPresentationMs;
  row.domToFeedbackMs = feedback.moveToBrowserPresentationMs;
  if (nonnegative(row.generationToDomMs)) row.generationToFeedbackMs = row.generationToDomMs + row.domToFeedbackMs;
  const q = caseFor(data.presentation.changedFrameWebglQueue?.cases, label);
  if (q?.frameMark === frame.mark && ['matched', 'partially-matched'].includes(q.status) &&
      q.distinctWebglHandlers === 1 && q.batches?.length) {
    row.firstBatchWaitMs = q.batches[0].clientToServiceFlowMs;
    row.priorSceneBatches = q.firstBatchPriorWork?.earlierSceneBatches;
    row.priorScenes = q.firstBatchPriorWork?.distinctEarlierSceneRenders;
  }
  return row;
}

function exposure(limit, view, start, end) {
  const window = limit.samples.filter(s => s.at >= start && s.at <= end);
  const eligible = window.filter(s => s.eligible);
  const skipped = eligible.filter(s => !s.submitted && s.reason === 'pending').length;
  const polls = eligible.filter(s => nonnegative(s.pollMs)).length;
  const fallback = s => s.reason === 'fallback-pending' || s.reason === 'fail-open';
  const active = s => s.submitted ? ['ready', 'transition', 'observed-pending'].includes(s.reason) : s.reason === 'pending';
  const failures = limit.failures.filter(f => f.at >= start && f.at <= end);
  const result = { exposure: 'unverified', exercise: 'unverified', verified: false, attempts: window.length, eligible: eligible.length,
    skipped, fallbackAttempts: eligible.filter(fallback).length, failures: failures.length };
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || !eligible.length ||
      (limit.droppedSamples && limit.samples[0]?.at > start) ||
      eligible.some(s => s.scene !== view.scene || s.camera !== view.camera || !active(s) && !fallback(s))) return result;

  // A recorded resume closes a watchdog interval. A hard failure has no resume
  // event; a subsequent active admission can demonstrate that its owner changed.
  const unresolved = limit.failures.some(f => {
    if (f.at >= start) return false;
    if (!f.permanent) return !limit.resumes.some(r => r.failureAt === f.at && r.at <= start);
    return !limit.samples.some(s => s.eligible && s.at > f.at && s.at < start &&
      s.scene === view.scene && s.camera === view.camera && active(s));
  });
  if (!eligible.some(active)) result.exposure = 'fallback-only';
  else if (unresolved || failures.length || result.fallbackAttempts) result.exposure = 'mixed';
  else result.exposure = 'active';
  if (limit.mode === 'plain') result.exercise = 'plain';
  else if (limit.mode === 'observe') result.exercise = polls ? 'polled' : 'no-poll';
  else result.exercise = skipped ? 'withheld' : 'no-frame-withheld';
  result.verified = result.exposure === 'active' && ['plain', 'polled', 'withheld'].includes(result.exercise);
  return result;
}

function motionWindow(limit, m, raw) {
  const moves = raw.capture.events.filter(e => e.type === 'pointermove');
  const start = moves[0]?.at, end = start + m.windowMs;
  if (!Number.isFinite(start)) return { exposure: 'unverified', exercise: 'unverified', verified: false };
  const delivered = moves.filter(e => e.at >= start && e.at <= end);
  const result = exposure(limit, m, start, end);
  if (!(raw.capture.end >= end)) { result.exposure = 'unverified'; result.verified = false; }
  return { ...result, movesInWindow: delivered.length, lastMoveVsEndMs: moves.at(-1).at - end,
    fullDistanceInWindow: delivered.some(e => Math.abs(e.x - (raw.point.x + m.settings.dx)) < 1) };
}

export function compareFrameLimit(reports) {
  assert.equal(reports.length, modes.length, 'Pass six reports in plain, observe, limit, limit, observe, plain order');
  const scenes = new Set(), motionHomes = new Map(), runs = [];
  let reference;
  for (const [index, data] of reports.entries()) {
    const mode = modes[index];
    assert.equal(data.settings.frameLimit, mode, 'Frame limit modes must follow mirrored order');
    const { frameLimit, ...settings } = data.settings;
    assert(settings.framePipelineOnly && !settings.frameDelivery && !settings.drainFrameBacklog && !data.frameGpu,
      'Require a common asynchronous pipeline trace without a drain or GPU timer');
    const motion = data.presentation.frameLimitMotion;
    assert(motion?.settings && Array.isArray(motion.cases), 'Missing fixed motion stimulus or results');
    assert(data.source.frameLimitObserver?.sha256, 'Missing frame limiter source receipt');
    assert(data.source.frameLimitMotion?.sha256, 'Missing motion code receipt');
    const controls = { conditions: changedFrameConditions({ ...data, settings }), motion: motion.settings, maxFenceAgeMs: data.frameLimit?.maxFenceAgeMs,
      emptyCanvas: Boolean(data.inputControls.reference) };
    if (index === 0) reference = controls;
    else assert.deepEqual(controls, reference, mode + ' changed the build, camera, input or motion stimulus');
    assert(!scenes.has(data.roads.wreck.scene), 'Each repetition needs a fresh scene');
    scenes.add(data.roads.wreck.scene);
    const limiter = admission(data, mode);
    const single = gestures.map(label => gesture(data, label));
    const continuous = motionLabels.map(label => {
      const m = caseFor(motion.cases, label);
      if (!m) return { label, status: 'missing-motion', feedbackComplete: false };
      const key = label === 'motion-wreck' ? 'wreck' : 'healthy';
      const home = data.controls[key].frames.at(-1);
      assert(m.scene === home.scene && m.camera === home.camera && m.roadVisualCount === data.roads[key].visual,
        'Continuous motion used a different scene, camera or road inventory');
      assert.deepEqual(m.body, home.body, 'Continuous motion used a different vehicle pose');
      assert.deepEqual(m.point, data.point, 'Continuous motion used a different touch origin');
      const raw = caseFor(data.frameLimitMotionCapture, label);
      const pose = raw?.rest?.frames.at(-1);
      assert(pose && pose.scene === home.scene && pose.camera === home.camera && pose.bearing === m.homeBearing &&
        [pose.x, pose.y, pose.z, pose.lookYaw, pose.bearing].every(Number.isFinite), 'Missing stationary motion view');
      const previous = motionHomes.get(label);
      if (!previous) motionHomes.set(label, pose);
      else {
        const delta = pose.lookYaw - previous.lookYaw;
        assert(Math.hypot(pose.x - previous.x, pose.y - previous.y, pose.z - previous.z) < .01 &&
          Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < data.angleThresholdRadians,
          'Continuous motion started from a different camera pose');
      }
      assert.deepEqual(m.settings, motion.settings, 'Continuous motion schedule changed');
      assert(m.attemptedMoves === motion.settings.steps && m.windowMs === motion.settings.windowMs,
        'Continuous motion attempt count or time window changed');
      const window = motionWindow(data.frameLimit, m, raw);
      return { ...m, window, comparable: window.verified && m.status === 'measured' && m.feedbackComplete && m.fullDistanceDelivered && m.heldWindow && m.tickAdvance > 0 };
    });
    runs.push({ mode, repetition: index < 3 ? 1 : 2, limiter, single, continuous });
  }
  const coldPairs = [1, 2].map(repetition => {
    const group = runs.filter(r => r.repetition === repetition);
    const row = mode => group.find(r => r.mode === mode).single[0];
    const limited = row('limit');
    const delta = (control, key) => limited.treatmentVerified && row(control).treatmentVerified &&
      limited.status === 'presented' && row(control).status === 'presented' &&
      nonnegative(limited[key]) && nonnegative(row(control)[key]) ? limited[key] - row(control)[key] : null;
    return { repetition, nativeVsPlainMs: delta('plain', 'generationToFeedbackMs'),
      nativeVsObserveMs: delta('observe', 'generationToFeedbackMs'), domVsPlainMs: delta('plain', 'domToFeedbackMs'),
      domVsObserveMs: delta('observe', 'domToFeedbackMs'), admissionAtChange: limited.admissionAtChange, exposure: limited.exposure, exercise: limited.exercise };
  });
  return { productionBase: reference.conditions.environment.productionBase, runs, coldPairs };
}

export function frameLimitTable({ productionBase, runs, coldPairs }) {
  const lines = ['## Harbor in-flight scene limit', '', 'Production reference `' + productionBase + '`. Six independent Chromium processes used mirrored order. Times are milliseconds.', '',
    '| Mode / run | Eligible attempts | Submitted (all) | Withheld | Polls / timeouts | Fallbacks / watchdog resumes / hard failures | Admission history |',
    '| --- | ---: | ---: | ---: | ---: | ---: | --- |'];
  const runName = r => r.mode + ' ' + r.repetition;
  const add = cells => lines.push('| ' + cells.map(value => value ?? '—').join(' | ') + ' |');
  for (const r of runs) {
    const a = r.limiter;
    add([runName(r), a.eligible, a.submitted, a.skipped, a.polls + ' / ' + a.timeouts, [a.failOpen, a.resumed, a.hardFailures].join(' / '), [a.status, ...new Set(a.failures.map(f => f.reason))].join(' / ')]);
  }
  lines.push('', '| Mode / run | Gesture | Result / native input | Host move round trip | Native generation → DOM | Native generation → feedback | DOM → render | DOM → feedback | Render → feedback | Withheld before / after move | Admission at change / trial exposure / exercise | First batch wait | Prior scene batches / scenes |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |');
  for (const r of runs) for (const t of r.single) add([runName(r), t.label, t.status + ' / ' + t.inputStatus,
    ms(t.hostMoveMs), ms(t.generationToDomMs), ms(t.generationToFeedbackMs), ms(t.domToRenderMs),
    ms(t.domToFeedbackMs), ms(t.renderToFeedbackMs), count(t.withheldBeforeMove) ? t.withheldBeforeMove + ' / ' + t.withheldAfterMove : null, [t.admissionAtChange, t.exposure, t.exercise].map(x => x ?? '—').join(' / '), ms(t.firstBatchWaitMs),
    count(t.priorSceneBatches) && count(t.priorScenes) ? t.priorSceneBatches + ' / ' + t.priorScenes : null]);
  lines.push('', 'Cold crash differences are limit minus the corresponding mirrored control. Negative values mean lower measured latency. A difference requires complete originating-frame matches and verified exposure in both arms from the start of the gesture capture through the changed submission. The limit must have withheld an eligible exterior scene during that interval.', '',
    '| Repetition | Native → feedback vs plain | Native → feedback vs observe | DOM → feedback vs plain | DOM → feedback vs observe | Admission at changed render |',
    '| ---: | ---: | ---: | ---: | ---: | --- |');
  for (const p of coldPairs) add([p.repetition, ...[p.nativeVsPlainMs, p.nativeVsObserveMs, p.domVsPlainMs, p.domVsObserveMs]
    .map(delta => Number.isFinite(delta) ? delta.toFixed(1) : null), p.admissionAtChange]);
  lines.push('', '| Mode / run | Motion | Result | Window exposure | Attempts / eligible / withheld | Moves in window / delivered / attempted | Last move vs window end | Host / DOM move spans | Submitted / matched frames | Missing / ambiguous feedback | Presented updates | Longest gap | Travel (rad) | Simulation ticks |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const r of runs) for (const m of r.continuous) add([runName(r), m.label, m.status,
    [m.window?.exposure, m.window?.exercise].map(x => x ?? 'unverified').join(' / '),
    count(m.window?.attempts) ? [m.window.attempts, m.window.eligible, m.window.skipped].join(' / ') : null,
    count(m.deliveredMoves) ? [m.window?.movesInWindow ?? '—', m.deliveredMoves, m.attemptedMoves].join(' / ') : null,
    Number.isFinite(m.window?.lastMoveVsEndMs) ? m.window.lastMoveVsEndMs.toFixed(1) : null,
    ms(m.hostMoveSpanMs) + ' / ' + ms(m.domMoveSpanMs),
    count(m.submittedFrames) ? m.submittedFrames + ' / ' + m.matchedFrames : null,
    count(m.missingFeedback) ? m.missingFeedback + ' / ' + m.ambiguousPresentations : null,
    m.uniquePresentedUpdates, ms(m.longestGapMs), Number.isFinite(m.presentedTravelRadians) ? m.presentedTravelRadians.toFixed(3) : null, m.tickAdvance]);
  const singles = runs.flatMap(r => r.single), motions = runs.flatMap(r => r.continuous);
  lines.push('', 'The fully presented originating main frame matched ' + singles.filter(t => t.status === 'presented').length + ' of ' + singles.length +
    ' single swipes. Blink feedback alone matched ' + singles.filter(t => t.status === 'blink-feedback-only').length +
    '. Native generation through verified originating-frame feedback was available for ' + singles.filter(t => t.status === 'presented' && nonnegative(t.generationToFeedbackMs)).length +
    '. Continuous motion yielded ' + motions.filter(m => m.comparable).length + ' of ' + motions.length + ' windows with the requested admission mode active and exercised, complete input and feedback, and advancing simulation. A positive last-move offset means the final DOM move arrived after the scored window.',
    '', 'The host move round trip covers command acknowledgement and can overlap browser work. Native generation and presentation share the Chromium trace clock. Incomplete feedback limits cadence interpretation. Compare each repetition against both controls and check camera travel and simulation progression alongside latency.');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reports = await Promise.all(process.argv.slice(2).map(async path => JSON.parse(await readFile(path, 'utf8'))));
  console.log(frameLimitTable(compareFrameLimit(reports)));
}
