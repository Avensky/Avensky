// Message-flow IDs are scoped to this Chrome trace. CDP exports the underlying
// 64-bit main_frame_id and surface_frame_trace_id as rounded numbers on some
// builds. Only the lossless flow endpoints and the small source/sequence IDs
// below can identify a frame.
export const VISUAL_STATE_TRACE_CATEGORIES = 'mojom,mojom.flow,toplevel,toplevel.flow,cc,benchmark,graphics.pipeline,disabled-by-default-devtools.timeline.frame';

const requestName = 'Receive mojo message';
const replyName = 'Receive mojo reply';
const forwardName = 'RenderWidgetHostInputEventRouter::ForwardEmulatedTouchEvent';
const mojoFlow = 'Send mojo message';
const taskFlow = 'SequenceManager PostTask';
const drawName = 'ProxyImpl::ScheduledActionDraw';
const mainDrawName = 'MainFrame.Draw';
const prepareName = 'LayerTreeHostImpl::PrepareToDraw';
const mainName = 'ProxyMain::BeginMainFrame';
const layersName = 'LayerTreeHost::DoUpdateLayers';
const reporterName = 'PipelineReporter';
const stageName = 'SubmitCompositorFrameToPresentationCompositorFrame';
const mainStages = ['SendBeginMainFrame', mainName, 'ProxyMain::BeginMainFrame::commit', 'ProxyImpl::ReadyToCommit',
  'ProxyImpl::Commit', 'LayerTreeHostImpl::CommitComplete', 'ProxyImpl::ReadyToActivate', 'LayerTreeHostImpl::ActivateSyncTree'];
const only = rows => rows.length === 1 ? rows[0] : null;
const thread = (a, b) => a.pid === b.pid && a.tid === b.tid;
const contains = (row, ts) => row.ts <= ts && ts < row.end;
const fits = (outer, inner) => thread(outer, inner) && outer.ts <= inner.ts && inner.end <= outer.end;
const safe = x => Number.isSafeInteger(x) && x >= 0;
const identifier = x => (typeof x === 'string' && x.length > 0) || safe(x);
const delta = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? (b - a) / 1000 : null;

export function retainVisualStateEvent(e) {
  const { name, ph, pid, tid, ts } = e;
  if (!Number.isFinite(ts)) return null;
  const row = { name, ph, pid, tid, ts };
  if (mainStages.includes(name)) {
    if (ph === 's' || ph === 'f' || ph === 't') return identifier(e.id)
      ? { ...row, flow: JSON.stringify([e.cat, pid, e.scope ?? null, e.id]) } : null;
    if (!(ph === 'X' && Number.isFinite(e.dur)) && ph !== 'I') return null;
    if (!e.args?.main_frame_pipeline) return null;
    const begin = e.args.main_frame_pipeline.begin_frame_id;
    return { ...row, end: ts + (e.dur ?? 0), beginFrame: safe(begin?.source_id) && safe(begin?.sequence_number)
      ? { sourceId: begin.source_id, sequenceNumber: begin.sequence_number } : null };
  }
  if (name === mojoFlow || name === taskFlow) {
    if (!['s', 't', 'f'].includes(ph) || !identifier(e.id)) return null;
    if (name === mojoFlow && !e.cat?.includes('mojom.flow')) return null;
    if (name === taskFlow && !e.cat?.includes('toplevel.flow')) return null;
    // A Mojo message crosses processes, while the queue-to-run flow stays in
    // the renderer. Do not join IDs that belong to different flow categories.
    return { ...row, flow: JSON.stringify([e.cat, e.scope ?? null, name === taskFlow ? pid : null, e.id]) };
  }
  if ((name === reporterName || name === stageName) && (ph === 'b' || ph === 'e')) {
    const ns = e.id2?.local != null ? 'local' : e.id2?.global != null ? 'global' : 'id';
    const id = ns === 'id' ? e.id : e.id2[ns];
    if (!identifier(id)) return null;
    const track = JSON.stringify([pid, tid, e.cat, e.scope ?? null, ns, id]);
    if (name !== reporterName || ph !== 'b') return { ...row, track };
    const info = e.args?.frame_reporter;
    return { ...row, track, sourceId: safe(info?.frame_source) ? info.frame_source : null,
      sequence: safe(info?.frame_sequence) ? info.frame_sequence : null, state: info?.state ?? null };
  }
  if (ph !== 'X' || !Number.isFinite(e.dur) || e.dur < 0) return null;
  row.end = ts + e.dur;
  const args = e.args ?? {};
  switch (name) {
    case requestName: case replyName: {
      const info = args.chrome_mojo_event_info;
      return info?.mojo_interface_tag === 'blink.mojom.WidgetCompositor' && info.ipc_hash === 0x6c46dbc2 ? row : null;
    }
    case forwardName: case drawName: case 'ProxyImpl::BeginMainFrameAbortedOnImplThread':
      return row;
    case mainDrawName: {
      const id = args.main_frame_pipeline?.last_begin_frame_id_during_first_draw;
      return { ...row, firstDrawBeginFrame: safe(id?.source_id) && safe(id?.sequence_number)
        ? { sourceId: id.source_id, sequenceNumber: id.sequence_number } : null };
    }
    case prepareName: case layersName: {
      const n = name === prepareName ? args.SourceFrameNumber : args.source_frame_number;
      return safe(n) ? { ...row, sourceFrameNumber: n } : null;
    }
    case 'Graphics.Pipeline':
      return args.chrome_graphics_pipeline?.step === 'STEP_SUBMIT_COMPOSITOR_FRAME' ? { ...row, name: 'frame submission' } : null;
    case 'ThreadControllerImpl::RunTask':
      if (args.src_file === 'third_party/blink/renderer/platform/widget/compositing/widget_compositor.cc' &&
          args.src_func === 'VisualStateRequest') return { ...row, name: 'promise creation task' };
      if (args.src_file === 'third_party/blink/renderer/platform/widget/compositing/queue_report_time_swap_promise.cc' &&
          args.src_func === 'RunDrainAndSwapCallbacksOnCompositorThread') return { ...row, name: 'drain-and-swap task' };
      return null;
    default:
      return null;
  }
}

// An exact start/end pair is required, including its trace category, scope,
// typed message receiver, process, thread and timestamp. Adjacent frames can
// submit while the eventual callback reply is still in transit.
export function uniqueTraceFlowStart(rows, endEvent) {
  const end = only(rows.filter(e => e.ph === 'f' && thread(e, endEvent) && e.ts === endEvent.ts));
  if (!end) return null;
  const pair = rows.filter(e => e.flow === end.flow);
  const start = only(pair.filter(e => e.ph === 's'));
  return pair.length === 2 && start && start.ts <= end.ts ? start : null;
}

function presentation(rows, submit, beginId) {
  const starts = rows.filter(e => e.name === stageName && e.ph === 'b' && thread(e, submit) && e.ts === submit.ts);
  const matches = [];
  for (const start of starts) {
    const track = rows.filter(e => e.track === start.track).sort((a, b) => a.ts - b.ts);
    const before = track.filter(e => e.name === reporterName && e.ts <= start.ts);
    const owner = before.at(-1);
    if (!owner || owner.ph !== 'b') continue;
    const boundary = track.find(e => e.name === reporterName && e.ts > start.ts);
    if (!boundary || boundary.ph !== 'e') continue;
    const stages = track.filter(e => e.name === stageName && owner.ts <= e.ts && e.ts <= boundary.ts);
    if (stages.length !== 2 || stages[0] !== start || stages[1].ph !== 'e') continue;
    if (owner.sourceId !== beginId?.sourceId || owner.sequence !== beginId?.sequenceNumber) continue;
    matches.push({ feedbackUs: stages[1].ts, reporterState: owner.state });
  }
  const match = only(matches);
  return { feedbackUs: match?.reporterState === 'STATE_PRESENTED_ALL' ? match.feedbackUs : null,
    reporterState: match?.reporterState ?? null };
}

// Every exported arrow connects a named stage to the next stage's timestamp.
// Walk backwards from the *actual* draw. Adjacent commits, scheduler tasks,
// and the lossy hashed main_frame_id cannot identify this chain.
function commitChain(rows, draw) {
  const stages = {};
  let current = draw;
  for (const name of [...mainStages].reverse()) {
    const events = rows.filter(e => e.name === name);
    const edge = uniqueTraceFlowStart(events, current);
    const stage = edge && only(events.filter(e => (e.ph === 'X' || e.ph === 'I') && thread(e, edge) && e.ts === edge.ts));
    if (!stage) return { status: 'partial-draw-to-commit-chain', missingStage: name, ...stages };
    if (name === 'LayerTreeHostImpl::ActivateSyncTree') stages.activationUs = stage.ts;
    if (name === 'ProxyImpl::Commit') stages.compositorCommitUs = stage.ts;
    if (name === 'ProxyMain::BeginMainFrame::commit') stages.mainCommitUs = stage.ts;
    if (name === mainName) stages.beginMainUs = stage.ts;
    if (name === 'SendBeginMainFrame') {
      stages.beginMainSentUs = stage.ts;
      stages.beginFrame = stage.beginFrame;
    }
    current = stage;
  }
  return { status: 'matched-commit-activation-draw-chain', ...stages };
}

function releasingDraw(rows, sender, rendererPid, task, request) {
  const onSender = name => rows.filter(e => e.name === name && thread(e, sender) && contains(e, sender.ts));
  const draw = only(onSender(drawName));
  if (!draw) {
    const aborted = only(onSender('ProxyImpl::BeginMainFrameAbortedOnImplThread'));
    const drained = only(onSender('drain-and-swap task'));
    return { status: drained ? 'reply-in-drain-or-no-swap-task'
      : aborted ? 'reply-in-aborted-main-frame' : 'reply-sender-unclassified' };
  }
  const main = only(onSender(mainDrawName).filter(e => fits(draw, e)));
  if (!main) return { status: 'reply-in-draw', drawStartUs: draw.ts };
  const prepared = only(rows.filter(e => e.name === prepareName && fits(main, e) && e.ts <= sender.ts));
  const submit = only(rows.filter(e => e.name === 'frame submission' && fits(main, e) && e.ts <= sender.ts));
  const base = { drawStartUs: main.ts, requestToDrawStartMs: delta(request.ts, main.ts),
    drawStartToReplySendMs: delta(main.ts, sender.ts), commit: commitChain(rows, main), sourceFrameNumber: prepared?.sourceFrameNumber ?? null,
    firstDrawBeginFrame: main.firstDrawBeginFrame };
  if (!submit) return { ...base, status: 'reply-in-draw' };
  // Same renderer, main thread and source frame as PrepareToDraw. The number
  // identifies the releasing draw's content; no stock event exposes the
  // source frame number captured when the promise itself was queued.
  const update = prepared && task ? only(rows.filter(e => e.name === layersName && e.pid === rendererPid &&
    e.tid === task.tid && e.sourceFrameNumber === prepared.sourceFrameNumber && e.ts <= draw.ts)) : null;
  const frame = update ? only(rows.filter(e => e.name === mainName && e.ph === 'X' && fits(e, update) &&
    e.ts === base.commit.beginMainUs)) : null;
  return { ...base, status: 'matched-reply-in-submitted-draw', mainFrameStartUs: frame?.ts ?? null,
    sourceUpdateUs: frame ? update.ts : null, taskToReleasingMainFrameMs: delta(task?.ts, frame?.ts),
    submitUs: submit.ts, submitToReplySendMs: delta(submit.ts, sender.ts),
    ...presentation(rows, submit, main.firstDrawBeginFrame) };
}

export function summarizeVisualState(rows, { rendererPid, browserPid, nativeStartUs, browserMainUs, domUs }) {
  if (![rendererPid, browserPid, nativeStartUs, browserMainUs, domUs].every(Number.isFinite) ||
      nativeStartUs > browserMainUs || browserMainUs > domUs) return { status: 'missing-input-boundaries' };
  const forward = only(rows.filter(e => e.name === forwardName && e.pid === browserPid && contains(e, browserMainUs)));
  if (!forward) return { status: 'no-unique-standard-touch-forward' };
  const reply = only(rows.filter(e => e.name === replyName && thread(e, forward) &&
    e.ts >= nativeStartUs && contains(e, forward.ts) && contains(e, browserMainUs)));
  if (!reply) return { status: 'no-unique-visual-state-reply' };
  const request = only(rows.filter(e => e.name === requestName && e.pid === rendererPid &&
    e.ts >= nativeStartUs && e.ts <= reply.ts));
  if (!request) return { status: 'no-unique-visual-state-request', replyReceiveUs: reply.ts };
  const named = rows.filter(e => e.name === 'promise creation task' && e.pid === rendererPid &&
    request.ts <= e.ts && e.ts <= reply.ts);
  const taskFlows = rows.filter(e => e.name === taskFlow);
  const task = only(named.filter(e => {
    const post = uniqueTraceFlowStart(taskFlows, e);
    return post && thread(post, request) && contains(request, post.ts);
  }));
  const messages = rows.filter(e => e.name === mojoFlow);
  const outgoing = uniqueTraceFlowStart(messages, request);
  const browserSend = outgoing && thread(outgoing, forward) && outgoing.ts >= nativeStartUs ? outgoing.ts : null;
  const evidence = { requestUs: request.ts, replyReceiveUs: reply.ts, namedTaskUs: task?.ts ?? null,
    browserRequestSendUs: browserSend, nativeToRequestSendMs: delta(nativeStartUs, browserSend),
    requestTransitMs: delta(browserSend, request.ts),
    taskStatus: task ? 'matched-request-post-to-task' : 'no-unique-request-post-to-task',
    requestToReplyMs: delta(request.ts, reply.ts), requestToNamedTaskMs: delta(request.ts, task?.ts) };
  const sender = uniqueTraceFlowStart(messages, reply);
  if (!sender || !thread(sender, request) || sender.ts < request.ts || (task && sender.ts < task.ts)) {
    return { ...evidence, status: 'no-unique-renderer-reply-flow' };
  }
  return { ...evidence, status: 'matched-renderer-reply-flow', replySendUs: sender.ts,
    namedTaskToReplySendMs: delta(task?.ts, sender.ts), replyTransitMs: delta(sender.ts, reply.ts),
    callback: releasingDraw(rows, sender, rendererPid, task, request) };
}
