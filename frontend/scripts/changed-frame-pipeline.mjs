// The presentation event identifies the begin frame used for browser feedback.
// Chrome may fork that begin frame across several PipelineReporter tracks.
export const CHANGED_FRAME_TRACE_CATEGORIES =
  'blink.user_timing,devtools.timeline,cc,benchmark,disabled-by-default-devtools.timeline.frame';

const reporter = 'PipelineReporter';
const presentation = 'AnimationFrame::Presentation';
const submitted = 'SubmitCompositorFrameToPresentationCompositorFrame';
const received = 'SubmitToReceiveCompositorFrame';
const draw = 'ReceiveCompositorFrameToStartDraw';
const swapStart = 'StartDrawToSwapStart';
const swapEnd = 'SwapStartToSwapEnd';
const swapFeedback = 'SwapEndToPresentationCompositorFrame';
const mainFrame = 'ProxyMain::BeginMainFrame';
const sendMainFrame = 'SendBeginMainFrame';
const updateLayers = 'LayerTreeHost::DoUpdateLayers';
const stages = new Set([reporter, submitted, received, draw, swapStart, swapEnd, swapFeedback, 'Commit', 'Activation']);
const presentedStates = new Set(['STATE_PRESENTED_ALL', 'STATE_PRESENTED_PARTIAL']);
const ms = us => Math.round(us) / 1000;
const safeId = value => Number.isSafeInteger(value) && value >= 0;
const only = list => list?.length === 1 ? list[0] : null;

// Keep exact small IDs, string frame IDs, track identities and phase boundaries.
// Numeric surface/display trace IDs may have lost 64-bit precision in CDP.
export function retainChangedFrameEvent(e) {
  const { name, ph, ts, pid, tid } = e;
  if (!Number.isFinite(ts) || !safeId(pid) || !safeId(tid)) return null;
  const base = { name, ph, ts, pid, tid };
  if (name === presentation && ph === 'n' && typeof e.args?.id === 'string') {
    const begin = e.args.begin_frame_id;
    return { ...base, frameId: e.args.id, sourceId: safeId(begin?.source_id) ? begin.source_id : null,
      sequenceNumber: safeId(begin?.sequence_number) ? begin.sequence_number : null };
  }
  if ((ph === 'I' || ph === 'R') && name?.startsWith('orbit:') &&
      e.cat?.split(',').includes('blink.user_timing')) return base;
  if (!e.cat?.split(',').includes('cc')) return null;
  if (name === mainFrame && ph === 'X' && safeId(e.args?.begin_frame_id) && Number.isFinite(e.dur) && e.dur > 0)
    return { ...base, end: ts + e.dur, sequenceNumber: e.args.begin_frame_id };
  if (name === updateLayers && ph === 'X' && safeId(e.args?.source_frame_number))
    return { ...base, sourceFrameNumber: e.args.source_frame_number };
  if (name === sendMainFrame) {
    const begin = e.args?.main_frame_pipeline?.begin_frame_id;
    if (ph === 'I' && safeId(begin?.source_id) && safeId(begin?.sequence_number))
      return { ...base, sourceId: begin.source_id, sequenceNumber: begin.sequence_number };
    if ((ph === 's' || ph === 'f') && (typeof e.id === 'string' || safeId(e.id)))
      return { ...base, flow: JSON.stringify([pid, e.cat, e.scope ?? null, e.id]) };
    return null;
  }
  if (!stages.has(name) || (ph !== 'b' && ph !== 'e')) return null;
  const namespace = e.id2?.local != null ? 'local' : e.id2?.global != null ? 'global' : 'id';
  const id = namespace === 'id' ? e.id : e.id2[namespace];
  if (typeof id !== 'string' && !safeId(id)) return null;
  const row = { ...base, track: JSON.stringify([pid, tid, namespace, id, e.scope ?? null, e.cat]) };
  if (name !== reporter || ph !== 'b') return row;
  const info = e.args?.frame_reporter;
  return { ...row, sourceId: safeId(info?.frame_source) ? info.frame_source : null,
    sequenceNumber: safeId(info?.frame_sequence) ? info.frame_sequence : null,
    reporterState: info?.state ?? null, reporterType: info?.frame_type ?? null };
}

function group(rows, key) {
  const result = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!result.has(id)) result.set(id, []);
    result.get(id).push(row);
  }
  return result;
}

function collectReports(rows) {
  const reports = [];
  for (const track of group(rows.filter(row => row.track), row => row.track).values()) {
    const open = [];
    for (const e of track.sort((a, b) => a.ts - b.ts)) {
      if (e.name === reporter && e.ph === 'b') {
        // A nested top-level reporter would make stage ownership ambiguous.
        if (open.length) open.at(-1).ambiguous = true;
        open.push({ begin: e, stages: [], ambiguous: open.length > 0 });
      } else if (e.name === reporter) {
        const report = open.pop();
        if (report && !report.ambiguous) reports.push(report);
      } else if (open.length) {
        open.at(-1).stages.push(e);
      }
    }
  }
  return reports;
}

function span(report, name) {
  const phases = report.stages.filter(e => e.name === name);
  if (phases.length !== 2 || phases[0].ph !== 'b' || phases[1].ph !== 'e') return null;
  return { start: phases[0].ts, end: phases[1].ts };
}

function originatingMainFrame(rowsByName, reports, render, presentationReport, delivery) {
  const onRenderThread = row => row.pid === render.pid && row.tid === render.tid;
  const owner = only((rowsByName.get(mainFrame) ?? []).filter(row =>
    onRenderThread(row) && row.ts <= render.ts && render.ts < row.end));
  if (!owner) return { status: 'no-unique-originating-main-frame' };
  // Pair the numbered SendBeginMainFrame flow. Its origin supplies the full
  // source/sequence, whereas ProxyMain's nested main_frame_id may be rounded.
  const send = rowsByName.get(sendMainFrame) ?? [];
  const finish = only(send.filter(row => row.ph === 'f' && onRenderThread(row) && row.ts === owner.ts));
  const ends = finish ? send.filter(row => row.flow === finish.flow) : [];
  const start = only(ends.filter(row => row.ph === 's'));
  const issued = start && ends.length === 2 && start.ts <= finish.ts ? only(send.filter(row =>
    row.ph === 'I' && row.pid === start.pid && row.tid === start.tid && row.ts === start.ts &&
    row.sequenceNumber === owner.sequenceNumber)) : null;
  if (!issued) return { status: 'missing-or-ambiguous-send-flow', sequenceNumber: owner.sequenceNumber };
  const layers = only((rowsByName.get(updateLayers) ?? []).filter(row =>
    onRenderThread(row) && owner.ts <= row.ts && row.ts < owner.end));
  const base = { sourceId: issued.sourceId, sequenceNumber: issued.sequenceNumber, sourceFrameNumber: layers?.sourceFrameNumber ?? null };
  const matches = reports.filter(report => {
    const e = report.begin;
    if (e.pid !== issued.pid || e.tid !== issued.tid || e.sourceId !== issued.sourceId ||
        e.sequenceNumber !== issued.sequenceNumber || e.reporterState !== 'STATE_PRESENTED_ALL') return false;
    const frame = span(report, submitted);
    return frame?.start === delivery.start && frame.end === delivery.end;
  });
  const report = only(matches);
  if (!report) return { ...base, status: 'no-unique-full-reporter-for-same-submission' };
  const commit = span(report, 'Commit'), activation = span(report, 'Activation');
  const ordered = commit && activation && commit.end >= render.ts && activation.start >= commit.end && activation.end <= delivery.start;
  return { ...base, status: 'matched-originating-main-frame', reporterState: report.begin.reporterState,
    sharesReporterWithFeedback: report === presentationReport,
    intervalsMs: { renderToCommitEnd: ordered ? ms(commit.end - render.ts) : null,
      commitEndToActivationEnd: ordered ? ms(activation.end - commit.end) : null,
      activationEndToSubmit: ordered ? ms(delivery.start - activation.end) : null } };
}

function summarizeCase(trial, rowsByName, reports, includeDisplayAnchor) {
  const entry = { label: trial.label, frameId: trial.frameId ?? null, complete: false };
  if (trial.status !== 'matched-browser-frame') return { ...entry, status: 'no-matched-browser-frame' };
  const render = only(rowsByName.get(trial.firstChangedFrameMark));
  if (!render) return { ...entry, status: 'missing-or-ambiguous-render-mark' };
  const feedbackEvents = rowsByName.get(presentation) ?? [];
  const feedback = only(feedbackEvents.filter(e =>
    e.frameId === trial.frameId && e.pid === render.pid && e.tid === render.tid));
  if (!feedback || feedback.ts < render.ts) return { ...entry, status: 'missing-or-ambiguous-feedback' };
  const { sourceId, sequenceNumber } = feedback;
  if (!safeId(sourceId) || !safeId(sequenceNumber)) return { ...entry, status: 'missing-exact-begin-frame-id' };
  const candidates = reports.filter(({ begin }) =>
    begin.pid === render.pid && begin.sourceId === sourceId && begin.sequenceNumber === sequenceNumber);
  const sharing = feedbackEvents.filter(e => e.pid === render.pid && e.tid === render.tid && e.ts === feedback.ts &&
    e.sourceId === sourceId && e.sequenceNumber === sequenceNumber);
  const base = { ...entry, sourceId, sequenceNumber, candidateReports: candidates.length,
    animationFramesSharingFeedback: new Set(sharing.map(e => e.frameId)).size,
    renderToFeedbackMs: ms(feedback.ts - render.ts) };
  // The reporter envelope may end a few microseconds after presentation. Use
  // the end of the named presentation stage, not the nearest swap or envelope.
  const matches = candidates.map(report => ({ report, delivery: span(report, submitted) }))
    .filter(({ report, delivery }) => presentedStates.has(report.begin.reporterState) && delivery?.end === feedback.ts);
  const match = only(matches);
  if (!match) return { ...base, status: matches.length ? 'ambiguous-pipeline-reporter' : 'no-exact-pipeline-reporter' };
  const { report, delivery } = match;
  if (delivery.start < render.ts) return { ...base, status: 'submission-precedes-render-mark' };
  function substage(name) {
    const stage = span(report, name);
    return stage && stage.start >= delivery.start && stage.end <= delivery.end ? stage : null;
  }
  const transport = substage(received), queue = substage(draw);
  const validTransport = transport?.start === delivery.start;
  const validQueue = queue && (!transport || (validTransport && transport.end === queue.start));
  const intervalsMs = {
    renderToSubmit: ms(delivery.start - render.ts),
    submitToReceive: validTransport ? ms(transport.end - transport.start) : null,
    receiveToStartDraw: validQueue ? ms(queue.end - queue.start) : null,
    startDrawToFeedback: validQueue ? ms(feedback.ts - queue.end) : null,
  };
  const nativeStageMs = {};
  for (const [key, name] of [['startDrawToSwapStart', swapStart], ['swapStartToSwapEnd', swapEnd], ['swapEndToFeedback', swapFeedback]]) {
    const stage = substage(name);
    nativeStageMs[key] = stage ? ms(stage.end - stage.start) : null;
  }
  return { ...base, status: 'matched-pipeline', complete: Object.values(intervalsMs).every(Number.isFinite),
    reporterState: report.begin.reporterState, reporterType: report.begin.reporterType, intervalsMs, nativeStageMs,
    ...(includeDisplayAnchor ? { displayAnchor: { rendererPid: report.begin.pid, rendererTid: report.begin.tid,
      submissionUs: delivery.start, feedbackUs: feedback.ts } } : {}),
    originatingMainFrame: originatingMainFrame(rowsByName, reports, render, report, delivery) };
}

export function summarizeChangedFramePipeline(records, presentationCases, { includeDisplayAnchor = false } = {}) {
  const rowsByName = group(records.filter(row => !row.track), row => row.name);
  const reports = collectReports(records);
  const cases = presentationCases.map(trial => summarizeCase(trial, rowsByName, reports, includeDisplayAnchor));
  return {
    measurement: 'Elapsed browser trace intervals for the feedback associated with the changed render. The match requires the renderer process, begin-frame source and sequence, and the exact presentation-stage endpoint. Native swap substages can overlap the draw-to-feedback interval. Physical pixel visibility and WebGL command ownership are unmeasured.',
    matchedCases: cases.filter(row => row.status === 'matched-pipeline').length,
    completeCases: cases.filter(row => row.complete).length, cases,
  };
}
