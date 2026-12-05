import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const order = ['default-impact', 'synthetic-impact', 'default-ready', 'synthetic-ready',
  'synthetic-ready', 'default-ready', 'synthetic-impact', 'default-impact'];
const nonnegative = value => Number.isFinite(value) && value >= 0;
const ms = value => nonnegative(value) ? value.toFixed(1) : '—';
const signedMs = value => Number.isFinite(value) ? value.toFixed(1) : '—';
const between = (start, end) => Number.isFinite(start) && Number.isFinite(end) ? (end - start) / 1000 : null;

function unique(list, matches) {
  const found = (list ?? []).filter(matches);
  return found.length === 1 ? found[0] : null;
}

function byLabel(list, label) {
  return unique(list, row => row.label === label);
}

export function visualStateConditions(data, route, anchor) {
  const { firstExterior, routeChallenge, ...settings } = data.settings;
  const synthetic = route === 'synthetic', ready = anchor === 'ready';
  assert.equal(firstExterior, ready, 'Recovery anchors must follow mirrored order');
  assert.equal(routeChallenge, synthetic, 'Input routes must follow mirrored order');
  assert.equal(data.anchor, ready ? 'first-interactive-exterior' : 'fatal-snapshot', 'Anchor receipt disagrees with requested timing');
  assert(settings.visualStateAudit && settings.inputLatency && settings.multiprocess &&
    settings.touchOrbit && settings.coldFirstRecoveryOnly && !settings.synchronousGpu &&
    !settings.frameDelivery && !settings.drainFrameBacklog && !settings.frameLimit, 'Require the passive cold visual-state audit');
  const { canvas, processes, syntheticPointerActionsEnabled, routeVerified } = data.inputControls;
  assert(processes.mode === 'standard-multiprocess' && processes.separateRenderer && processes.separateGpu, 'Separate browser, renderer and GPU processes required');
  assert.equal(syntheticPointerActionsEnabled, synthetic, 'Browser route flag mismatch');
  const routes = data.presentation.inputLatency?.routes;
  assert(routes && (synthetic ? routeVerified && routes.emulatedForwards === 0 && routes.syntheticPlatformDispatches > 0 && routes.syntheticGestureRuns > 0
    : routes.emulatedForwards > 0 && routes.syntheticPlatformDispatches === 0 && routes.syntheticGestureRuns === 0), 'Input route not confirmed by native trace');
  const { productionParity, sourceReceiptSha256, bundleReceiptSha256 } = data.source.build;
  assert(productionParity?.verifiedInputs > 0 && sourceReceiptSha256 && bundleReceiptSha256 &&
    productionParity.commit === data.environment.productionBase && data.environment.chromium && data.environment.playwright &&
    data.source.framePipelineAnalysis?.sha256 && data.source.inputRouteLauncher?.sha256 &&
    data.source['harbor-host-clock']?.sha256 && data.source['harbor-visual-state']?.sha256 &&
    data.source.brz?.sha256 && data.source.hero?.sha256 && data.source.map?.sha256 &&
    data.source.roads?.length === 6 && data.source.roads.every(road => road.sha256), 'Missing verified fixture, build or browser identity');
  assert(canvas.bufferWidth > 0 && canvas.bufferHeight > 0 && canvas.cssWidth > 0 && canvas.cssHeight > 0 &&
    data.dx > 0 && Number.isFinite(data.point?.x) && Number.isFinite(data.point?.y) && data.angleThresholdRadians > 0,
  'Missing touch stimulus or drawing buffer');
  const { map, world, visual, fallback, scene } = data.roads.wreck;
  const home = data.controls.wreck.frames.at(-1);
  assert(map === 'harbor_gate' && visual > 0 && fallback === 0 && scene && scene === home?.scene && home.camera &&
    home.mode === 'DEFAULT' && home.defeated && home.connected, 'Missing authored wreck scene');
  const pose = [home.x, home.y, home.z, Math.sin(home.lookYaw), Math.cos(home.lookYaw)];
  assert(pose.every(Number.isFinite) && home.body?.length === 3 && home.body.every(Number.isFinite), 'Missing stationary camera pose');
  return { source: data.source, environment: data.environment, settings, canvas,
    anchorPoint: data.point, dx: data.dx, angleThreshold: data.angleThresholdRadians,
    map, world, visual, fallback, body: home.body, pose: pose.map(n => Number(n.toFixed(6)) || 0) };
}

function bounded(value) {
  return nonnegative(value?.minMs) && nonnegative(value?.maxMs) && value.maxMs >= value.minMs ? value : null;
}

function measure(data, label, anchor) {
  const trial = byLabel(data.trials, label), capture = byLabel(data.captures, label);
  const row = { label, gestureStatus: trial?.status ?? 'missing-or-duplicate-trial',
    presentationStatus: 'unverified', hostStatus: 'unverified', callbackStatus: 'unverified' };
  if (!trial || !capture) return { ...row, presentationStatus: 'missing-or-duplicate-gesture' };
  const cold = label !== 'touch-settled-wreck';
  if (cold) {
    if (capture !== data.captures[0] || trial !== data.trials[0])
      return { ...row, presentationStatus: 'cold-gesture-out-of-order' };
    if (!Number.isFinite(capture.impactAt)) return { ...row, presentationStatus: 'missing-impact-anchor' };
    if (anchor === 'ready') {
      const ready = capture.readyFrame;
      const interactive = f => f.orbitEnabled && f.visible && !f.covered && !f.overlay &&
        !f.loading && f.connected && f.defeated && f.mode === 'DEFAULT' && f.radius >= 3;
      const first = capture.frames.find(interactive);
      if (!first || !ready || first.mark !== ready.mark || first.render !== ready.render || first.at !== ready.at || first.at < capture.impactAt ||
          first.scene !== ready.scene || first.camera !== ready.camera)
        return { ...row, presentationStatus: 'unverified-ready-exterior-anchor' };
      row.impactToReadyMs = first.at - capture.impactAt;
    } else assert.equal(capture.readyFrame, null, 'Impact arm waited for an exterior frame');
  }
  row.commandRoundTripMs = capture.commandRoundTripMs?.touchMove;
  row.impactToDownMs = trial.impactToDownMs;
  row.downBeforeExterior = trial.downBeforeFirstObservedExterior;
  if (trial.status !== 'responded' || trial.delivery !== 'complete' || !trial.fullSwipe || !trial.touchEnded || trial.canceled)
    return { ...row, presentationStatus: 'incomplete-gesture' };
  const move = unique(capture.events, event => event.mark === trial.firstMoveMark && event.type === 'pointermove' &&
    event.isPrimary && event.pointerType === 'touch' && event.trusted && event.canvas);
  if (!move || move.at !== trial.firstMoveAt) return { ...row, presentationStatus: 'unverified-first-move' };
  const input = byLabel(data.presentation.inputLatency.cases, label);
  const nativeMatched = input?.firstMoveMark === move.mark && input.status === 'matched-input-stages';
  if (nativeMatched) row.nativeToDomMs = input.generationToDomMs;
  row.inputStatus = nativeMatched ? input.status : 'unmatched-native-move';
  const audit = byLabel(data.presentation.visualStateAudit?.cases, label);
  if (nativeMatched && audit) {
    row.requestStatus = audit.status;
    row.callbackStatus = audit.callback?.status ?? audit.status;
    row.callbackFrame = audit.callback?.sourceFrameNumber ?? null;
    row.callbackBeginFrame = audit.callback?.firstDrawBeginFrame ?? null;
    const callback = audit.callback, commit = callback?.commit;
    row.commitStatus = commit?.status;
    row.missingCommitStage = commit?.missingStage;
    row.commitBeginFrame = commit?.beginFrame ?? null;
    row.commit = commit;
    row.requestToBeginMainSentMs = between(audit.requestUs, commit?.beginMainSentUs);
    row.beginMainSentToBeginMainMs = between(commit?.beginMainSentUs, commit?.beginMainUs);
    row.beginMainToMainCommitMs = between(commit?.beginMainUs, commit?.mainCommitUs);
    row.mainCommitToCompositorCommitMs = between(commit?.mainCommitUs, commit?.compositorCommitUs);
    row.compositorCommitToActivationMs = between(commit?.compositorCommitUs, commit?.activationUs);
    row.mainCommitToActivationMs = between(commit?.mainCommitUs, commit?.activationUs);
    row.activationToDrawStartMs = between(commit?.activationUs, callback?.drawStartUs);
    row.callbackReporterState = callback?.reporterState ?? null;
    row.submitToCallbackFrameFeedbackMs = callback?.reporterState === 'STATE_PRESENTED_ALL'
      ? between(callback.submitUs, callback.feedbackUs) : null;
    row.requestToDrawStartMs = audit.callback?.requestToDrawStartMs;
    row.drawStartToReplySendMs = audit.callback?.drawStartToReplySendMs;
    row.submitToReplySendMs = audit.callback?.submitToReplySendMs;
    row.requestToReplyMs = audit.requestToReplyMs;
    row.requestToNamedTaskMs = audit.requestToNamedTaskMs;
    row.namedTaskToReplySendMs = audit.namedTaskToReplySendMs;
    row.replyTransitMs = audit.replyTransitMs;
  }
  const frame = unique(capture.frames, f => f.mark === trial.firstChangedFrameMark);
  const home = data.controls.wreck.frames.at(-1);
  if (!frame || frame.at < move.at || frame.render !== trial.firstChangedFrame ||
      frame.scene !== home.scene || frame.camera !== home.camera)
    return { ...row, presentationStatus: 'unverified-changed-render' };
  const feedback = byLabel(data.presentation.cases, label);
  if (feedback?.status !== 'matched-browser-frame' || !feedback.frameId || feedback.firstMoveMark !== move.mark ||
      feedback.firstChangedFrameMark !== frame.mark || !nonnegative(feedback.renderMarkToPresentationMs) ||
      !nonnegative(feedback.moveToBrowserPresentationMs)) return { ...row, presentationStatus: 'unmatched-browser-frame' };
  const pipeline = byLabel(data.presentation.changedFramePipeline?.cases, label);
  if (pipeline?.status !== 'matched-pipeline' || pipeline.frameId !== feedback.frameId ||
      pipeline.renderToFeedbackMs !== feedback.renderMarkToPresentationMs ||
      pipeline.originatingMainFrame?.status !== 'matched-originating-main-frame' ||
      pipeline.originatingMainFrame.reporterState !== 'STATE_PRESENTED_ALL')
    return { ...row, presentationStatus: 'unmatched-originating-frame' };
  row.presentationStatus = 'matched-originating-frame';
  row.domToPresentationMs = feedback.moveToBrowserPresentationMs;
  if (nonnegative(row.nativeToDomMs)) row.nativeToPresentationMs = row.nativeToDomMs + row.domToPresentationMs;
  if (cold && move.at >= capture.impactAt) {
    row.impactToPresentationMs = move.at - capture.impactAt + row.domToPresentationMs;
    if (anchor === 'ready' && move.at >= capture.readyFrame.at)
      row.readyToPresentationMs = move.at - capture.readyFrame.at + row.domToPresentationMs;
  }
  const host = byLabel(data.presentation.hostClock?.cases, label);
  row.hostStatus = host?.status ?? 'missing-host-clock';
  if (row.hostStatus === 'bounded') {
    if (host.browserFrameId !== feedback.frameId) row.hostStatus = 'host-frame-mismatch';
    else if (data.presentation.hostClock.calibration?.status !== 'bounded' || !bounded(host.hostMoveToPresentation) ||
        !bounded(host.hostContactToPresentation)) row.hostStatus = 'invalid-host-bounds';
    else {
      row.hostMoveToPresentation = host.hostMoveToPresentation;
      row.hostContactToPresentation = host.hostContactToPresentation;
      row.hostMoveToDom = bounded(host.hostMoveToDom);
    }
  }
  return row;
}

export function compareVisualState(data) {
  assert.equal(data.length, order.length, 'Eight fresh browser reports in mirrored order required');
  return compareVisualStateRuns(data, order);
}

// The scheduler comparison uses the same verified fixture, gesture and presentation
// boundaries with a four-process, standard-route protocol.
export function compareVisualStateRuns(data, expectedOrder) {
  assert.equal(data.length, expectedOrder.length, 'All expected fresh browser reports are required');
  const scenes = new Set(), rows = [];
  let reference;
  for (const [i, report] of data.entries()) {
    const [route, anchor] = expectedOrder[i].split('-');
    const same = visualStateConditions(report, route, anchor);
    if (reference) assert.deepEqual(same, reference, 'Source, browser, camera, assets or stimulus changed between runs');
    else reference = same;
    const scene = report.roads.wreck.scene;
    assert(!scenes.has(scene), 'Each process must create a fresh scene');
    scenes.add(scene);
    const cold = anchor === 'ready' ? 'touch-first-ready-exterior' : 'touch-first-impact';
    rows.push({ route, anchor, repetition: i < expectedOrder.length / 2 ? 1 : 2, cold: measure(report, cold, anchor),
      settled: measure(report, 'touch-settled-wreck', anchor) });
  }
  return { productionBase: reference.environment.productionBase, chromium: reference.environment.chromium, rows };
}

export function visualStateTable({ productionBase, chromium, rows }) {
  const lines = ['## Harbor first-swipe visual-state audit', '',
    'Production reference `' + productionBase + '`, Chromium `' + chromium + '`. Each row represents a fresh browser. Times are milliseconds.', ''];
  const range = r => r ? ms(r.minMs) + '–' + ms(r.maxMs) : '—';
  const add = values => lines.push('| ' + values.map(v => v ?? '—').join(' | ') + ' |');
  const run = r => r.route + ' / ' + r.anchor + ' ' + r.repetition;
  add(['Cold swipe', 'Presentation', 'Impact → down', 'Impact → presentation', 'Ready render → presentation', 'Host contact → presentation', 'Host move → presentation', 'Native generation → presentation', 'Host clock']);
  add(['---','---','---:','---:','---:','---:','---:','---:','---']);
  for (const r of rows) {
    const c = r.cold;
    add([run(r), c.presentationStatus, ms(c.impactToDownMs), ms(c.impactToPresentationMs), ms(c.readyToPresentationMs),
      range(c.hostContactToPresentation), range(c.hostMoveToPresentation), ms(c.nativeToPresentationMs), c.hostStatus]);
  }
  lines.push('', 'The host sends the move after the contact command returns. Host intervals use the bounds from clock calibration. The native timestamp can occur later along the synthetic route.', '');
  add(['Cold swipe', 'Callback evidence', 'Request → reply', 'Request → named task', 'Named task → reply send', 'Reply transit', 'Source frame', 'Draw begin frame', 'Host move round trip']);
  add(['---','---','---:','---:','---:','---:','---','---','---:']);
  for (const r of rows) {
    const c = r.cold, begin = c.callbackBeginFrame;
    add([run(r), c.callbackStatus, ms(c.requestToReplyMs), ms(c.requestToNamedTaskMs), ms(c.namedTaskToReplySendMs),
      ms(c.replyTransitMs), c.callbackFrame, begin && begin.sourceId + '/' + begin.sequenceNumber, ms(c.commandRoundTripMs)]);
  }
  lines.push('', 'Only an identified compositor draw can supply its frame intervals. The callback frame and the later camera response are separate observations.', '');
  add(['Cold swipe', 'Commit and activation evidence', 'Commit begin frame', 'Request → begin-main sent (signed)', 'Begin-main sent → begin-main', 'Begin-main → main commit', 'Main commit → activation', 'Activation → draw', 'Missing stage']);
  add(['---','---','---','---:','---:','---:','---:','---:','---']);
  for (const r of rows) {
    const c = r.cold, begin = c.commitBeginFrame;
    add([run(r), c.commitStatus, begin && begin.sourceId + '/' + begin.sequenceNumber,
      signedMs(c.requestToBeginMainSentMs), ms(c.beginMainSentToBeginMainMs), ms(c.beginMainToMainCommitMs),
      ms(c.mainCommitToActivationMs), ms(c.activationToDrawStartMs), c.missingCommitStage]);
  }
  lines.push('');
  add(['Cold swipe', 'Request → draw start (signed)', 'Draw start → reply send', 'Submit → reply send', 'Releasing frame feedback', 'Submit → releasing frame feedback']);
  add(['---','---:','---:','---:','---','---:']);
  for (const r of rows) {
    const c = r.cold;
    add([run(r), signedMs(c.requestToDrawStartMs), ms(c.drawStartToReplySendMs), ms(c.submitToReplySendMs),
      c.callbackReporterState, ms(c.submitToCallbackFrameFeedbackMs)]);
  }
  lines.push('', 'The settled wreck receives a fresh drag in each process.', '');
  add(['Process', 'Settled presentation', 'Host move → presentation', 'Native generation → presentation', 'Callback evidence', 'Request → reply']);
  add(['---','---','---:','---:','---','---:']);
  for (const r of rows) {
    const c = r.settled;
    add([run(r), c.presentationStatus, range(c.hostMoveToPresentation), ms(c.nativeToPresentationMs), c.callbackStatus, ms(c.requestToReplyMs)]);
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const file = args[0] === '--json-output' ? args.splice(0, 2)[1] : null;
  const data = await Promise.all(args.map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const comparison = compareVisualState(data);
  if (file) await writeFile(file, JSON.stringify(comparison, null, 2) + '\n');
  process.stdout.write(visualStateTable(comparison));
}
