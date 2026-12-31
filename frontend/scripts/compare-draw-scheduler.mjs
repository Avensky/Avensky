import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { compareVisualStateRuns } from './compare-visual-state.mjs';

const order = ['default-impact', 'default-ready', 'default-ready', 'default-impact'];
const nonnegative = x => Number.isFinite(x) && x >= 0;
const ms = x => nonnegative(x) ? x.toFixed(1) : '—';
const range = r => r ? ms(r.minMs) + '–' + ms(r.maxMs) : '—';

function byLabel(rows, label) {
  const found = (rows ?? []).filter(row => row.label === label);
  return found.length === 1 ? found[0] : null;
}

// The frame that released input and the later frame that showed the turn have
// independent evidence. A missing presentation must not discard a known draw.
export function joinDrawWindow(gesture, presentation) {
  const receipt = byLabel(presentation.drawScheduler?.cases, gesture.label);
  if (!receipt) return { status: 'missing-or-duplicate-scheduler-case' };
  if (receipt.status !== 'matched-activation-draw-window') return { status: receipt.status ?? 'missing-scheduler-status' };
  const visual = byLabel(presentation.visualStateAudit?.cases, gesture.label);
  const releasing = visual?.callback;
  if (gesture.inputStatus !== 'matched-input-stages' || gesture.requestStatus !== 'matched-renderer-reply-flow' ||
      gesture.callbackStatus !== 'matched-reply-in-submitted-draw' ||
      !Number.isFinite(releasing?.commit?.activationUs) || !Number.isFinite(releasing.drawStartUs))
    return { status: 'unverified-releasing-frame' };
  const begin = releasing.firstDrawBeginFrame;
  const wrongSourceFrame = Number.isSafeInteger(releasing.sourceFrameNumber) && receipt.sourceFrameNumber !== releasing.sourceFrameNumber;
  const wrongBeginFrame = begin && (receipt.beginFrame?.sourceId !== begin.sourceId || receipt.beginFrame?.sequenceNumber !== begin.sequenceNumber);
  if (wrongSourceFrame || wrongBeginFrame)
    return { status: 'scheduler-frame-does-not-match-release' };
  if (receipt.activationUs !== releasing.commit.activationUs || receipt.drawUs !== releasing.drawStartUs ||
      receipt.drawUs < receipt.activationUs || !nonnegative(receipt.windowMs) ||
      Math.abs(receipt.windowMs - (receipt.drawUs - receipt.activationUs) / 1000) > 0.001)
    return { status: 'scheduler-window-does-not-match-release' };
  return receipt;
}

export function compareDrawScheduler(reports) {
  assert.equal(reports.length, 4, 'Four fresh standard-route browser reports required');
  for (const report of reports) {
    assert(report.settings?.drawSchedulerAudit === true && report.source?.['harbor-draw-scheduler']?.sha256 &&
      report.source?.['harbor-draw-decisions']?.sha256 && report.source?.['harbor-draw-ack']?.sha256, 'Missing draw scheduler mode or analysis source receipts');
  }
  const result = compareVisualStateRuns(reports, order);
  for (const [index, run] of result.rows.entries()) {
    for (const gesture of [run.cold, run.settled]) gesture.scheduler = joinDrawWindow(gesture, reports[index].presentation);
  }
  return result;
}

export function drawSchedulerTable({ productionBase, chromium, rows }) {
  const lines = ['## Harbor draw after activation', '',
    'Production reference `' + productionBase + '`, Chromium `' + chromium + '`. All intervals are milliseconds.', ''];
  const add = values => lines.push('| ' + values.map(v => v ?? '—').join(' | ') + ' |');
  const trials = rows.flatMap(run => [['First swipe', run.cold], ['Settled wreck', run.settled]].map(([phase, c]) =>
    ({ name: run.anchor + ' ' + run.repetition, phase, c, s: c.scheduler })));
  add(['Process', 'Gesture', 'Changed camera frame', 'Host move → presentation', 'Impact → presentation', 'Releasing frame activation → draw', 'Scheduler match']);
  add(['---','---','---','---:','---:','---:','---']);
  for (const { name, phase, c, s } of trials) add([name, phase, c.presentationStatus,
    range(c.hostMoveToPresentation), ms(c.impactToPresentationMs), ms(c.activationToDrawStartMs), s.status]);
  lines.push('', 'Queue occupancy is measured on the renderer that submitted the releasing draw. Positive occupancy and an explicit draw restriction carry separate evidence.', '');
  add(['Process', 'Gesture', 'Queue evidence', 'Pending at activation', 'Pending at draw', 'Time with pending frames', 'Time with no pending frames', 'Time unclassified']);
  add(['---','---','---','---:','---:','---:','---:','---:']);
  for (const { name, phase, s } of trials) {
    const q = s.queue;
    add([name, phase, q?.status, q?.depthAtActivation, q?.depthAtDraw, ms(q?.pendingMs), ms(q?.clearMs), ms(q?.unknownMs)]);
  }
  lines.push('', 'The previous submitted frame has its own renderer source frame and begin-frame sequence. The ACK interval spans the end of its outstanding submission to the start of the releasing draw.', '');
  add(['Process', 'Gesture', 'Previous source frame', 'Previous begin frame', 'Submit → Viz receipt', 'Viz receipt → renderer ACK', 'Prior frame time outstanding', 'Last ACK → draw', 'Confirmed throttled deadlines', 'Draw evidence']);
  add(['---','---','---:','---','---:','---:','---:','---:','---:','---']);
  for (const { name, phase, s } of trials) {
    const prior = s.queue?.previousFrame, id = prior?.beginFrame;
    add([name, phase, prior?.sourceFrameNumber, id && id.sourceId + '/' + id.sequenceNumber,
      ms(prior?.submitToVizReceiveMs), ms(Number.isFinite(prior?.vizReceiveUs) && Number.isFinite(prior?.ackUs)
        ? (prior.ackUs - prior.vizReceiveUs) / 1000 : null), ms(prior?.pendingToAckMs),
      ms(s.queue?.lastAckToDrawMs), s.explicitThrottledDeadlines, s.evidence]);
  }
  lines.push('', 'An exact message flow links the sender to the renderer ACK. A display draw or surface aggregation is marked only when recorded at the send timestamp.', '');
  add(['Process', 'Gesture', 'ACK transport', 'Mojo method', 'Activation → send', 'Previous Viz receipt → send', 'Send → renderer receipt', 'Receipt → ACK callback', 'During display draw', 'During surface aggregation']);
  add(['---','---','---','---','---:','---:','---:','---:','---','---']);
  const state = x => typeof x === 'boolean' ? (x ? 'Yes' : 'No') : '—';
  for (const { name, phase, s } of trials) {
    const a = s.ackTransport;
    add([name, phase, a?.status, a?.method, Number.isFinite(a?.activationToSendMs) ? a.activationToSendMs.toFixed(1) : null,
      ms(a?.previousVizReceiveToSendMs), ms(a?.sendToReceiveMs), ms(a?.receiveToAckMs),
      state(a?.sentDuringDisplayDraw), state(a?.sentDuringSurfaceAggregation)]);
  }
  lines.push('', 'Executed deadlines count renderer events between activation and the releasing draw. The frame-skip reason is recorded by Chromium for an identified frame.', '');
  add(['Process', 'Gesture', 'Releasing deadline', 'Received / accepted begins', 'Executed / identified deadlines', 'First received begin after activation', 'First accepted begin after activation', 'First deadline after activation', 'Explicit frame-skip reasons']);
  add(['---','---','---','---:','---:','---:','---:','---:','---']);
  for (const { name, phase, s } of trials) {
    const decision = s.decisions;
    const reasons = new Map();
    for (const d of decision?.deadlines ?? []) {
      if (d.association === 'matched-frame-deadline' && d.skippedReason) {
        reasons.set(d.skippedReason, (reasons.get(d.skippedReason) ?? 0) + 1);
      }
    }
    const counts = decision?.observedDeadlineCount == null ? null : decision.observedDeadlineCount + ' / ' + decision.matchedDeadlineCount;
    const reasonText = [...reasons].map(([reason, count]) => reason + ' × ' + count).join(', ');
    const begins = decision?.beginsAfterActivation == null ? null : (decision.receivedBeginFramesAfterActivation ?? '—') + ' / ' + decision.beginsAfterActivation;
    add([name, phase, decision?.status, begins, counts, ms(decision?.firstReceivedBeginAfterActivationMs),
      ms(decision?.firstBeginAfterActivationMs), ms(decision?.firstDeadlineAfterActivationMs),
      reasonText || (decision?.matchedDeadlineCount > 0 ? 'None recorded' : null)]);
  }
  lines.push('', 'The first new renderer begin after activation is linked to its issuing display compositor where flow identifiers match.', '');
  add(['Process', 'Gesture', 'First opportunity', 'Activation → Viz issue (signed)', 'Viz issue → renderer begin', 'Viz timer ticks linked / observed on thread']);
  add(['---','---','---','---:','---:','---:']);
  for (const { name, phase, s } of trials) {
    const first = s.decisions?.firstOpportunity;
    const tickCounts = first?.matchedTimerTicks == null ? null : first.matchedTimerTicks + ' / ' + first.vizThreadTicks;
    add([name, phase, first?.status, Number.isFinite(first?.activationToIssueMs) ? first.activationToIssueMs.toFixed(1) : null,
      ms(first?.issueToRendererBeginMs), tickCounts]);
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const file = args[0] === '--json-output' ? args.splice(0, 2)[1] : null;
  const reports = await Promise.all(args.map(async path => JSON.parse(await readFile(path, 'utf8'))));
  const comparison = compareDrawScheduler(reports);
  if (file) await writeFile(file, JSON.stringify(comparison, null, 2) + '\n');
  process.stdout.write(drawSchedulerTable(comparison));
}
