// Resolve the swap for one scored Chromium frame through typed trace flows.
// Numeric display_trace_id values can exceed JS precision. Flow endpoints use
// their own IDs and must match uniquely, including namespace and scope.
const graphics = 'Graphics.Pipeline';
const draw = 'Display::DrawAndSwap';
const nativeTask = 'ThreadControllerImpl::RunTask';
const swap = 'SkiaOutputSurfaceImplOnGpu::SwapBuffers';
const schedule = 'Scheduler::ScheduleTask', run = 'Scheduler::RunTask';
const unblock = 'Scheduler::SequenceUnblocked', release = 'SyncToken::Release', wait = 'SyncToken::Wait';
const put = 'CommandBufferService:PutChanged', flush = 'GpuChannel::Flush';
const barrier = 'CommandBuffer::OrderingBarrier', batch = 'CommandBuffer::Flush';
const clientFlush = 'CommandBufferProxyImpl::Flush', clientBarrier = 'CommandBufferProxyImpl::OrderingBarrier';
const layers = 'LayerTreeHost::DoUpdateLayers', main = 'ProxyMain::BeginMainFrame';
const receiveStage = 'ReceiveCompositorFrameToStartDraw', drawStage = 'StartDrawToSwapStart';
const feedbackStage = 'SubmitCompositorFrameToPresentationCompositorFrame', presentation = 'AnimationFrame::Presentation';
const graphicsSteps = new Set(['STEP_RECEIVE_COMPOSITOR_FRAME', 'STEP_SURFACE_AGGREGATION', 'STEP_SEND_BUFFER_SWAP',
  'STEP_BUFFER_SWAP_POST_SUBMIT', 'STEP_FINISH_BUFFER_SWAP', 'STEP_SWAP_BUFFERS_ACK']);
const gpuEvents = new Set([schedule, run, unblock, release, wait, put, flush, barrier, batch, clientFlush, clientBarrier]);
const otherEvents = new Set([draw, swap, layers, main, receiveStage, drawStage, feedbackStage, presentation]);
const isFlow = e => ['s', 't', 'f'].includes(e.ph);
const ends = e => e.ts + (e.dur ?? 0);
const thread = (a, b) => a.pid === b.pid && a.tid === b.tid;
const at = (a, b) => thread(a, b) && a.ts === b.ts;
const fits = (a, b) => thread(a, b) && a.ts <= b.ts && b.ts < ends(a) && ends(b) <= ends(a);
const covers = (e, t) => e.ts <= t && t < ends(e);
const isNative = e => e.ph === 'X' || e.ph === 'I';
const step = e => e.args?.chrome_graphics_pipeline?.step;

export function isHarborSwapDependencyEvent(e) {
  if (!Number.isSafeInteger(e?.ts) || !Number.isSafeInteger(e.pid) || !Number.isSafeInteger(e.tid)) return false;
  if (e.name === nativeTask) return e.ph === 'X' && e.args?.src_func === 'RunNextTask';
  if (e.name === graphics) return isFlow(e) || (e.ph === 'X' && graphicsSteps.has(step(e)));
  if (gpuEvents.has(e.name)) return (e.cat ?? '').split(',').includes('gpu') && (isNative(e) || isFlow(e));
  return otherEvents.has(e.name);
}

function traceId(e) {
  const id2 = e.id2 ?? {};
  if (id2.global != null && id2.local != null) return null;
  const kind = id2.local != null ? 'local' : id2.global != null ? 'global' : 'legacy';
  const id = kind === 'legacy' ? e.id : id2[kind];
  if (!(typeof id === 'string' && id.length || Number.isSafeInteger(id) && id >= 0)) return null;
  return JSON.stringify([e.cat ?? '', e.scope ?? '', kind, kind === 'local' ? e.pid : null, id]);
}

function unique(rows, label) {
  if (rows.length !== 1) throw Error(label + ': ' + rows.length + ' candidates');
  return rows[0];
}

function traceIndex(events) {
  const names = new Map(), flows = new Map();
  for (const e of events) {
    if (!isHarborSwapDependencyEvent(e)) continue;
    if (!names.has(e.name)) names.set(e.name, []);
    names.get(e.name).push(e);
    if (!isFlow(e)) continue;
    const id = traceId(e);
    if (id === null) continue;
    const key = e.name + id;
    if (!flows.has(key)) flows.set(key, []);
    flows.get(key).push(e);
  }
  const named = name => names.get(name) ?? [];
  const spans = name => named(name).filter(e => e.ph === 'X' && Number.isSafeInteger(e.dur) && e.dur >= 0);
  function peer(edge) {
    const pair = flows.get(edge.name + traceId(edge)) ?? [];
    if (pair.length !== 2) return null;
    const start = pair.find(e => e.ph === 's'), finish = pair.find(e => e.ph === 'f');
    if (!start || !finish || start.ts > finish.ts) return null;
    return edge === start ? finish : edge === finish ? start : null;
  }
  const enclosure = (name, value) => unique(spans(name).filter(e => fits(e, value)), name + ' enclosing ' + value.name);
  function incoming(name, dest) {
    const edge = unique(named(name).filter(e => e.ph === 'f' && at(e, dest)), name + ' incoming');
    const source = peer(edge);
    if (!source) throw Error(name + ' missing unique paired start');
    return source;
  }
  return { named, spans, peer, incoming, enclosure };
}

function linkGraphics(index, from, nextStep) {
  const endsAt = index.named(graphics).filter(e => e.ph === 's' && at(e, from)).map(index.peer);
  const hits = [];
  for (const edge of endsAt) {
    if (edge) hits.push(...index.spans(graphics).filter(e => step(e) === 'STEP_' + nextStep && at(edge, e)));
  }
  return unique(hits, nextStep);
}

// Other swaps on the same Viz and GPU threads provide a within-capture
// reference. Multiple surfaces can use these threads. Only the selected
// swap has the original cockpit's independently verified game-frame identity.
function comparePeerSwaps(index, selectedSend, selectedPost, selectedFinish) {
  const sends = index.spans(graphics).filter(e => step(e) === 'STEP_SEND_BUFFER_SWAP' &&
    thread(e, selectedSend) && e !== selectedSend);
  const pairs = [];
  const uses = new Map();
  for (const send of [selectedSend, ...sends]) {
    try {
      const post = linkGraphics(index, send, 'BUFFER_SWAP_POST_SUBMIT');
      const finish = linkGraphics(index, post, 'FINISH_BUFFER_SWAP');
      const ack = linkGraphics(index, finish, 'SWAP_BUFFERS_ACK');
      if (!thread(post, selectedPost) || !thread(post, finish) || !thread(ack, selectedSend) ||
          send.ts > post.ts || post.ts > finish.ts || finish.ts > ack.ts) continue;
      pairs.push({ send, post, finish, ack });
      for (const event of [post, finish, ack]) uses.set(event, (uses.get(event) ?? 0) + 1);
    } catch {
      // Missing or ambiguous links are counted outside the qualified sample.
    }
  }
  const qualified = pairs.filter(({ send, post, finish, ack }) => send !== selectedSend &&
    uses.get(post) === 1 && uses.get(finish) === 1 && uses.get(ack) === 1);
  const gaps = qualified.map(({ post, finish }) => finish.ts - post.ts).sort((a,b) => a-b);
  const n = gaps.length, selectedUs = selectedFinish.ts - selectedPost.ts;
  const middle = Math.floor(n / 2);
  return { otherSends: sends.length, matched: n, excluded: sends.length - n,
    earlierSends: qualified.filter(({send}) => send.ts < selectedSend.ts).length,
    atLeastSelected: gaps.filter(us => us >= selectedUs).length,
    medianMs: n ? (n % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2) / 1000 : null,
    p90Ms: n ? gaps[Math.ceil(.9 * n) - 1] / 1000 : null, maxMs: n ? gaps[n - 1] / 1000 : null };
}

function reporterProof(index, frame) {
  const point = unique(index.named(presentation).filter(e => e.ph === 'n' && e.args?.id === frame.frameId &&
    e.ts === frame.feedbackUs), 'animation frame presentation');
  const tracks = (name, phase, ts) => index.named(name).filter(e => e.ph === phase && e.ts === ts && e.pid === point.pid)
    .map(e => { const id = traceId(e); return id === null ? null : e.tid + '/' + id; }).filter(Boolean);
  const edges = [tracks(receiveStage, 'b', frame.receiveUs), tracks(receiveStage, 'e', frame.drawUs),
    tracks(drawStage, 'b', frame.drawUs), tracks(feedbackStage, 'e', frame.feedbackUs)];
  if (!edges[0].some(t => edges.every(group => group.includes(t)))) throw Error('No common receive/draw/feedback reporter track');
  return point;
}

function layerIssuer(index, command, point, frame) {
  const offset = command.args?.put_offset;
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('Missing command buffer offset');
  const service = index.enclosure(batch, command);
  unique(index.spans(put).filter(e => fits(service, e) && e.args?.put_offset === offset), 'service command offset');
  const target = unique(index.named(flush).filter(e => e.ph === 'f' && fits(service, e) && e.ts <= command.ts), 'service flush');
  let sender = index.peer(target), client;
  if (!sender) throw Error('Unpaired command buffer flush');
  const direct = index.spans(clientFlush).filter(e => fits(e, sender));
  if (direct.length) {
    client = unique(direct, 'client flush');
    unique(index.named(flush).filter(e => e.ph === 's' && fits(client, e)), 'flush inside client call');
  } else {
    // The renderer can enqueue on its main thread and dispatch later from its
    // compositor. Follow each distinct ordering barrier back to the client call.
    const visited = new Set();
    while (!client) {
      if (visited.has(sender)) throw Error('Cyclic client barrier flow');
      visited.add(sender);
      unique([...index.named(flush), ...index.named(barrier)].filter(e => e.ph === 's' && at(e, sender)), 'outgoing client flow');
      sender = index.incoming(barrier, sender);
      const matches = index.spans(clientBarrier).filter(e => fits(e, sender));
      if (matches.length) client = unique(matches, 'client ordering barrier');
    }
  }
  if (client.args?.put_offset !== offset || !thread(client, point)) throw Error('Unverified client offset or renderer main thread');
  const update = index.enclosure(layers, client);
  const owner = index.enclosure(main, client);
  if (!Number.isSafeInteger(frame.renderUs)) throw Error('Missing scored game render marker time');
  const renderOwner = unique(index.spans(main).filter(e => thread(e, point) && covers(e, frame.renderUs)), 'game render main frame');
  if (owner !== renderOwner || !fits(owner, update) || frame.renderUs >= update.ts ||
      !Number.isSafeInteger(frame.sourceFrame) || frame.sourceFrame < 0 || update.args?.source_frame_number !== frame.sourceFrame)
    throw Error('Client command is outside the scored frame layer update');
  return { status: 'matched-source-layer-update', sourceFrame: frame.sourceFrame, putOffset: offset,
    clientOperation: client.name, clientPid: client.pid, clientTid: client.tid, clientUs: client.ts };
}

function releaseEvidence(index, target, send, point, frame) {
  // For attribution, require a direct schedule -> unblock -> run path. A
  // continuation or missing flow leaves the queue measurement available.
  const gpuRun = index.enclosure(run, target);
  const back = (name, dest) => {
    const source = index.incoming(name, dest);
    if (source.pid !== dest.pid) throw Error('Scheduler flow crossed processes');
    return unique(index.named(name).filter(e => isNative(e) && at(e, source)), name + ' origin');
  };
  const awake = back(unblock, gpuRun);
  const scheduled = back(schedule, awake);
  if (!fits(send, scheduled)) throw Error('GPU task schedule outside the measured swap send');
  const token = index.enclosure(release, awake);
  const registration = back(wait, token);
  if (!fits(send, registration) || registration.ts > scheduled.ts) throw Error('Wait outside the swap schedule');
  const producerRun = index.enclosure(run, token);
  const result = { status: 'matched-sync-release', scheduleUs: scheduled.ts, waitUs: registration.ts,
    unblockUs: awake.ts, releaseUs: token.ts, producerRunUs: producerRun.ts, gpuRunUs: gpuRun.ts };
  try {
    const command = index.enclosure(put, token);
    if (!fits(producerRun, command)) throw Error('Releasing command outside producer task');
    result.command = { handler: command.args?.handler ?? null, putOffset: command.args?.put_offset ?? null,
      startUs: command.ts, issuer: layerIssuer(index, command, point, frame) };
  } catch (error) {
    result.command = { status: 'unresolved-producer-command', reason: error.message };
  }
  return result;
}

export function resolveHarborSwapDependency(events, frame) {
  try {
    if (!frame || ![frame.receiveUs, frame.drawUs, frame.feedbackUs].every(Number.isSafeInteger) ||
        frame.receiveUs > frame.drawUs || frame.drawUs > frame.feedbackUs || typeof frame.frameId !== 'string' || !frame.frameId)
      throw Error('Invalid scored frame clocks or identity');
    const index = traceIndex(events);
    const point = reporterProof(index, frame);
    const receipt = unique(index.spans(graphics).filter(e => step(e) === 'STEP_RECEIVE_COMPOSITOR_FRAME' &&
      covers(e, frame.receiveUs)), 'typed Viz receipt');
    const aggregation = linkGraphics(index, receipt, 'SURFACE_AGGREGATION');
    const display = unique(index.spans(draw).filter(e => fits(e, aggregation) && covers(e, frame.drawUs)), 'display draw');
    const send = linkGraphics(index, aggregation, 'SEND_BUFFER_SWAP');
    const post = linkGraphics(index, send, 'BUFFER_SWAP_POST_SUBMIT');
    const finish = linkGraphics(index, post, 'FINISH_BUFFER_SWAP');
    const ack = linkGraphics(index, finish, 'SWAP_BUFFERS_ACK');
    if (!thread(receipt, display) || !fits(display, send) || !thread(finish, post) || !thread(ack, display))
      throw Error('Swap flow changed expected display/GPU threads');
    const taskStartUs = post.args?.current_task?.task_start_time_us;
    const dispatch = index.enclosure(nativeTask, post);
    const call = index.enclosure(swap, post);
    if (!Number.isSafeInteger(taskStartUs) || Math.abs(dispatch.ts - taskStartUs) > 1 || !fits(dispatch, call) ||
        !(send.ts <= taskStartUs && taskStartUs <= call.ts && post.ts <= frame.feedbackUs && post.ts <= finish.ts && finish.ts <= ack.ts))
      throw Error('GPU task, swap call, or feedback clocks disagree');
    let dependency;
    try { dependency = releaseEvidence(index, post, send, point, frame); }
    catch (error) { dependency = { status: 'unresolved-release', reason: error.message }; }
    return { status: 'matched-swap', gpu: { pid: post.pid, tid: post.tid }, nativeReceiveUs: receipt.ts, nativeDrawUs: display.ts,
      aggregationUs: aggregation.ts, sendUs: send.ts, taskStartUs, swapCallUs: call.ts, postUs: post.ts,
      finishUs: finish.ts, ackUs: ack.ts, dependency, peerPostToFinish: comparePeerSwaps(index, send, post, finish) };
  } catch (error) {
    return { status: 'unresolved-swap', reason: error.message };
  }
}
