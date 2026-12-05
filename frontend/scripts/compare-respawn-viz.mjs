import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { joinDrawWindow } from './compare-draw-scheduler.mjs';
import { compareVisualStateRuns } from './compare-visual-state.mjs';

const finiteMs = value => Number.isFinite(value) && value >= 0;
const ms = value => finiteMs(value) ? value.toFixed(2) : '—';
const signedMs = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const bounds = range => range ? ms(range.minMs) + '–' + ms(range.maxMs) : '—';

function measureSwipe(gesture, presentation, isImpact) {
  const scheduler = joinDrawWindow(gesture, presentation);
  const response = { label: gesture.label, presentationStatus: gesture.presentationStatus,
    anchor: isImpact ? 'fatal-snapshot' : 'first-trusted-pointer-move',
    releaseStatus: scheduler.status, activationToDrawMs: scheduler.windowMs,
    previousFrameAckViz: scheduler.vizDisplay };
  if (gesture.presentationStatus !== 'matched-originating-frame') return response;
  // compareVisualStateRuns has verified that exactly one receipt for this label
  // belongs to the gesture's first changed render and originating frame.
  const frame = presentation.changedFramePipeline.cases.find(row => row.label === gesture.label);
  return { ...response, frameId: frame.frameId, frames: { delivery: frame.intervalsMs, originating: frame.originatingMainFrame.intervalsMs },
    vizDisplay: frame.vizDisplay,
    anchorToPresentationMs: isImpact ? gesture.impactToPresentationMs : gesture.domToPresentationMs,
    hostMoveToPresentation: gesture.hostMoveToPresentation };
}

export function measureRespawn(respawn) {
  const response = { label: 'confirmed-respawn', anchor: 'confirmed-safe-spawn-snapshot',
    presentationStatus: respawn?.status ?? 'missing-respawn' };
  if (!respawn || respawn.label !== response.label || respawn.anchor !== response.anchor) {
    return respawn ? { ...response, presentationStatus: 'unverified-respawn-frame' } : response;
  }
  if (['matched-visible-recovery', 'unmatched-restored-cockpit-presentation', 'matched-restored-cockpit-render'].includes(respawn.status) &&
      finiteMs(respawn.snapshotToRenderStartMs) && finiteMs(respawn.snapshotToRenderEndMs) &&
      respawn.snapshotToRenderStartMs <= respawn.snapshotToRenderEndMs) {
    response.snapshotToRenderStartMs = respawn.snapshotToRenderStartMs;
    response.snapshotToRenderEndMs = respawn.snapshotToRenderEndMs;
    response.snapshotHandlerMs = respawn.snapshotHandlerMs;
    response.rendersBeforeRestoredCockpit = respawn.rendersBeforeRestoredCockpit;
  }
  if (respawn.status !== 'matched-visible-recovery') return response;
  const frame = respawn.changedFramePipeline;
  const feedback = respawn.presentation;
  if (feedback?.status !== 'matched-browser-frame' || !feedback.frameId || feedback.label !== response.label ||
      feedback.firstMoveMark !== respawn.receipt?.snapshotMark || feedback.firstChangedFrameMark !== respawn.firstChangedFrameMark ||
      frame?.status !== 'matched-pipeline' || !frame.complete || frame.label !== response.label || frame.frameId !== feedback.frameId ||
      !finiteMs(feedback.renderMarkToPresentationMs) || frame.renderToFeedbackMs !== feedback.renderMarkToPresentationMs ||
      feedback.moveToBrowserPresentationMs !== respawn.snapshotToPresentationMs ||
      frame.originatingMainFrame?.status !== 'matched-originating-main-frame' ||
      frame.originatingMainFrame.reporterState !== 'STATE_PRESENTED_ALL' ||
      !finiteMs(respawn.snapshotToPresentationMs) || response.snapshotToRenderEndMs === undefined ||
      response.snapshotToRenderEndMs > respawn.snapshotToPresentationMs)
    return { ...response, presentationStatus: 'unverified-respawn-frame' };
  return { ...response, presentationStatus: 'matched-originating-frame', frameId: frame.frameId,
    anchorToPresentationMs: respawn.snapshotToPresentationMs, frames: { delivery: frame.intervalsMs, originating: frame.originatingMainFrame.intervalsMs },
    vizDisplay: respawn.vizDisplay };
}

export function compareRespawnViz(reports) {
  assert.equal(reports.length, 2, 'Two independent paired browser processes required');
  for (const report of reports) {
    assert(report.settings?.respawnVizAudit && report.settings.drawSchedulerAudit, 'Require the respawn and draw audits');
    for (const source of ['harbor-respawn', 'harbor-viz-display', 'harbor-draw-scheduler', 'harbor-draw-decisions', 'harbor-draw-ack']) {
      assert(report.source?.[source]?.sha256, 'Missing analysis source receipt for ' + source);
    }
  }
  const measured = compareVisualStateRuns(reports, ['default-impact', 'default-impact']);
  const rows = measured.rows.map(({ repetition, cold, settled }, index) => {
    const report = reports[index];
    return { repetition, impact: measureSwipe(cold, report.presentation, true),
      settled: measureSwipe(settled, report.presentation, false), respawn: measureRespawn(report.respawn) };
  });
  return { productionBase: measured.productionBase, chromium: measured.chromium, rows, coverage: coverageFor(rows) };
}

export function coverageFor(rows) {
  const responses = rows.flatMap(run => [run.impact, run.settled, run.respawn]);
  const matched = response => response.presentationStatus === 'matched-originating-frame';
  const display = targets => ({
    expected: targets.length,
    receiptToDraw: targets.filter(v => v?.status === 'matched-receipt-to-display-draw').length,
    previousSwap: targets.filter(v => v?.priorSwap?.status === 'matched-previous-display-swap').length,
  });
  return {
    presentations: responses.filter(matched).length, expectedPresentations: responses.length,
    pairedImpactAndRespawn: rows.filter(run => matched(run.impact) && matched(run.respawn)).length,
    visibleDisplay: display(responses.map(response => response.vizDisplay)),
    previousSubmissionDisplay: display(rows.flatMap(run => [run.impact.previousFrameAckViz, run.settled.previousFrameAckViz])),
  };
}

export function respawnVizTable({ productionBase, chromium, rows, coverage }) {
  const lines = ['## Harbor impact and respawn display comparison', '',
    'Production commit `' + productionBase + '`, Chromium `' + chromium + '`. All times are milliseconds.', '',
    'Each fresh process captures an orbit swipe after impact, a recentered settled-wreck swipe and the automatic return to a safe spawn. The respawn clock starts when the controlled socket applies the authoritative recovery snapshot. The countdown, server scheduling and network transit precede this boundary.', ''];
  const add = cells => lines.push('| ' + cells.map(value => value ?? '—').join(' | ') + ' |');
  add(['Process', 'Response', 'Start', 'Originating presentation', 'Start → presentation', 'Host move → presentation', 'Snapshot → render start', 'Snapshot → render end']);
  add(['---:', '---', '---', '---', '---:', '---:', '---:', '---:']);
  const targets = [];
  const deliveries = [];
  for (const run of rows) {
    for (const [name, response] of [['Impact swipe', run.impact], ['Settled swipe', run.settled], ['Respawn', run.respawn]]) {
      add([run.repetition, name, response.anchor, response.presentationStatus, ms(response.anchorToPresentationMs),
        bounds(response.hostMoveToPresentation), ms(response.snapshotToRenderStartMs), ms(response.snapshotToRenderEndMs)]);
      deliveries.push([run.repetition, name, response.frames?.delivery, response.frames?.originating]);
      targets.push([run.repetition, name, 'Visible camera frame', response.vizDisplay]);
      if (name !== 'Respawn') targets.push([run.repetition, name, 'Previous frame’s ACK draw', response.previousFrameAckViz]);
    }
  }
  lines.push('', 'These intervals belong to the originating camera frame and its matched presentation. The activation-to-submit interval is part of render-to-submit.', '');
  add(['Process', 'Response', 'Render mark → submit', 'Activation end → submit', 'Submit → Viz receipt', 'Viz receipt → draw', 'Draw → presentation']);
  add(['---:', '---', '---:', '---:', '---:', '---:', '---:']);
  for (const [run, name, delivery, originating] of deliveries) {
    add([run, name, ms(delivery?.renderToSubmit), ms(originating?.activationEndToSubmit), ms(delivery?.submitToReceive),
      ms(delivery?.receiveToStartDraw), ms(delivery?.startDrawToFeedback)]);
  }
  lines.push('', 'Viz is Chromium’s display compositor. Each display row follows either the exact visible response or the draw sending the previous submission’s acknowledgment. A signed receipt-to-draw value below zero means the display draw was already underway when Viz received the frame.', '');
  add(['Process', 'Response', 'Target', 'Display match', 'Receipt → draw', 'Begin → draw', 'Executed deadline − supplied deadline (signed)', 'Observed throttles', 'Observed deadlines', 'Throttles during scheduling', 'Throttles during execution']);
  add(['---:', '---', '---', '---', '---:', '---:', '---:', '---:', '---:', '---:', '---:']);
  for (const [run, name, target, viz] of targets) {
    const scheduler = viz?.scheduler;
    add([run, name, target, viz?.status ?? 'unavailable', signedMs(viz?.receiveToDrawMs), ms(scheduler?.beginToDrawMs), signedMs(scheduler?.deadlineOffsetMs),
      scheduler?.throttledCount, scheduler?.deadlineCount, scheduler?.throttledAtScheduleCount, scheduler?.throttledAtDeadlineCount]);
  }
  lines.push('', 'Previous-swap intervals follow the preceding display swap and its own acknowledgment. Overlap is measured within the receipt-to-draw window.', '');
  add(['Process', 'Response', 'Target', 'Previous swap', 'Pending overlap', 'ACK → draw', 'Presentation feedback', 'Feedback → draw']);
  add(['---:', '---', '---', '---', '---:', '---:', '---', '---:']);
  for (const [run, name, target, viz] of targets) {
    const previous = viz?.priorSwap;
    add([run, name, target, previous?.status ?? 'unavailable', ms(previous?.pendingOverlapMs),
      ms(previous?.ackToDrawMs),
      previous?.feedback?.status, signedMs(previous?.feedbackToDrawMs)]);
  }
  lines.push('', 'GPU-process timing splits show wall time before and inside the identified post-submit task. Each swap has its own trace identity.', '');
  add(['Process', 'Response', 'Target', 'Swap', 'Send → task start', 'Task start → post-submit', 'Send → post-submit', 'Post-submit → finish', 'Finish → ACK']);
  add(['---:', '---', '---', '---', '---:', '---:', '---:', '---:', '---:']);
  for (const [run, name, target, viz] of targets) {
    for (const [which, swap] of [['Previous', viz?.priorSwap], ['Current', viz?.swap]]) {
      add([run, name, target, which, ms(swap?.sendToPostTaskStartMs), ms(swap?.postTaskStartToPostMs),
        ms(swap?.sendToPostSubmitMs), ms(swap?.postSubmitToFinishMs), ms(swap?.finishToAckMs)]);
    }
  }
  lines.push('', 'Matched ' + coverage.presentations + '/' + coverage.expectedPresentations +
    ' originating presentations. Both impact and respawn matched in ' + coverage.pairedImpactAndRespawn + '/' + rows.length +
    ' processes. Receipt-to-draw identity matched for ' + coverage.visibleDisplay.receiptToDraw + '/' + coverage.visibleDisplay.expected +
    ' visible responses and ' + coverage.previousSubmissionDisplay.receiptToDraw + '/' + coverage.previousSubmissionDisplay.expected +
    ' earlier acknowledgment draws.');
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const output = args[0] === '--json-output' ? args.splice(0, 2)[1] : null;
  const reports = await Promise.all(args.map(async file => JSON.parse(await readFile(file, 'utf8'))));
  const comparison = compareRespawnViz(reports);
  if (output) await writeFile(output, JSON.stringify(comparison, null, 2) + '\n');
  process.stdout.write(respawnVizTable(comparison));
}
