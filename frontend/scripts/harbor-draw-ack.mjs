// Match the incoming Viz IPC to the renderer callback that cleared the
// previous submission. The flow ID survives CDP's JSON conversion as a
// string. A surface_frame_trace_id may exceed JavaScript's safe integer range.
import { uniqueTraceFlowStart } from './harbor-visual-state.mjs';

const ackCallback = 'ProxyImpl::DidReceiveCompositorFrameAckOnImplThread';
const client = 'viz.mojom.CompositorFrameSinkClient';
// First four bytes of the SHA-256 of the fully qualified Mojo method name.
const methods = new Map([[0xb248dd40, 'DidReceiveCompositorFrameAck'], [0x8dc1e3f0, 'OnBeginFrame']]);
const only = rows => rows.length === 1 ? rows[0] : null;
const sameThread = (a, b) => a.pid === b.pid && a.tid === b.tid;
const encloses = (event, stamp) => event.ts <= stamp && stamp < event.end;
const deltaMs = (start, end) => (end - start) / 1000;

export function retainDrawAckEvent(e) {
  const { name, ph, ts, pid, tid, args } = e;
  if (name === 'thread_name' && ph === 'M' && args?.name === 'VizCompositorThread')
    return { name, pid, tid };
  if (ph !== 'X' || !Number.isFinite(ts) || !Number.isFinite(e.dur) || e.dur < 0) return null;
  const row = { name, pid, tid, ts, end: ts + e.dur };
  if (name === 'Receive mojo message') {
    const info = args?.chrome_mojo_event_info;
    const method = info?.mojo_interface_tag === client && methods.get(info.ipc_hash);
    return method ? { ...row, method } : null;
  }
  if (name === ackCallback || name === 'Display::DrawAndSwap') return row;
  if (name === 'Graphics.Pipeline' && args?.chrome_graphics_pipeline?.step === 'STEP_SURFACE_AGGREGATION')
    return { ...row, name: 'surface aggregation' };
  return null;
}

export function summarizeDrawAck(rows, mojoFlows, window) {
  const previous = window.queue?.previousFrame;
  if (!previous || !Number.isFinite(previous.ackUs)) return { status: 'no-identified-earlier-ack' };
  const target = { pid: window.rendererPid, tid: window.rendererTid };
  const ack = only(rows.filter(e => e.name === ackCallback && sameThread(e, target) && e.ts === previous.ackUs));
  if (!ack) return { status: 'no-unique-renderer-ack-callback' };
  const receiver = only(rows.filter(e => e.name === 'Receive mojo message' && sameThread(e, ack) &&
    encloses(e, ack.ts) && ack.end <= e.end));
  if (!receiver) return { status: 'no-unique-enclosing-ack-message' };
  const sender = uniqueTraceFlowStart(mojoFlows, receiver);
  const evidence = { method: receiver.method, receiveUs: receiver.ts, receiveToAckMs: deltaMs(receiver.ts, ack.ts) };
  if (!sender || sameThread(sender, receiver)) return { ...evidence, status: 'no-unique-ack-send' };
  const viz = rows.some(e => e.name === 'thread_name' && sameThread(e, sender));
  const draw = only(rows.filter(e => e.name === 'Display::DrawAndSwap' && sameThread(e, sender) && encloses(e, sender.ts)));
  const aggregate = only(rows.filter(e => e.name === 'surface aggregation' && sameThread(e, sender) && encloses(e, sender.ts)));
  const vizReceive = previous.vizReceiveUs;
  return { ...evidence, status: 'matched-ack-message-flow', sendUs: sender.ts, senderTid: sender.tid,
    sendToReceiveMs: deltaMs(sender.ts, receiver.ts), activationToSendMs: deltaMs(window.activationUs, sender.ts),
    senderIsVizCompositor: viz, sentDuringDisplayDraw: Boolean(draw), sentDuringSurfaceAggregation: Boolean(aggregate),
    displayDrawStartUs: draw?.ts ?? null, displayDrawToSendMs: draw ? deltaMs(draw.ts, sender.ts) : null,
    previousVizReceiveToSendMs: viz && previous.vizReceivePid === sender.pid && Number.isFinite(vizReceive) && vizReceive <= sender.ts
      ? deltaMs(vizReceive, sender.ts) : null };
}
