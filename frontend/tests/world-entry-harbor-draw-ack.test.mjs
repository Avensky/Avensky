import assert from 'node:assert/strict';
import test from 'node:test';
import { retainDrawAckEvent, summarizeDrawAck } from '../scripts/harbor-draw-ack.mjs';
import { retainVisualStateEvent } from '../scripts/harbor-visual-state.mjs';

const renderer = { pid: 9, tid: 2 };
const viz = { pid: 7, tid: 4 };
const window = { rendererPid: renderer.pid, rendererTid: renderer.tid, activationUs: 20,
  queue: { previousFrame: { ackUs: 1005, vizReceiveUs: 10, vizReceivePid: viz.pid } } };
function message(hash = 0xb248dd40) {
  return { ...renderer, ph: 'X', name: 'Receive mojo message', ts: 1000, dur: 10,
    args: { chrome_mojo_event_info: { mojo_interface_tag: 'viz.mojom.CompositorFrameSinkClient', ipc_hash: hash } } };
}
const ack = { ...renderer, ph: 'X', name: 'ProxyImpl::DidReceiveCompositorFrameAckOnImplThread', ts: 1005, dur: 4 };
const display = { ...viz, ph: 'X', name: 'Display::DrawAndSwap', ts: 210, dur: 70 };
const aggregate = { ...viz, ph: 'X', name: 'Graphics.Pipeline', ts: 240, dur: 10,
  args: { chrome_graphics_pipeline: { step: 'STEP_SURFACE_AGGREGATION' } } };
const vizThread = { ...viz, name: 'thread_name', ph: 'M', args: { name: 'VizCompositorThread' } };
const flow = { name: 'Send mojo message', cat: 'toplevel.flow,mojom.flow', id: '0xf7f288032a463c7e' };
const send = { ...flow, ...viz, ph: 's', ts: 248 };
const receive = { ...flow, ...renderer, ph: 'f', ts: 1000 };
function summarize(events = [message(), ack, display, aggregate, vizThread], flows = [send, receive], w = window) {
  return summarizeDrawAck(events.map(retainDrawAckEvent).filter(Boolean), flows.map(retainVisualStateEvent).filter(Boolean), w);
}

test('connects the actual renderer acknowledgment to a unique Viz send and its enclosing display work', () => {
  const report = summarize();
  assert.equal(report.status, 'matched-ack-message-flow');
  assert.equal(report.method, 'DidReceiveCompositorFrameAck');
  assert.equal(report.sendToReceiveMs, .752);
  assert.equal(report.receiveToAckMs, .005);
  assert.equal(report.activationToSendMs, .228);
  assert.equal(report.sentDuringDisplayDraw, true);
  assert.equal(report.sentDuringSurfaceAggregation, true);
  assert.equal(report.previousVizReceiveToSendMs, .238);
});

test('requires the typed receiver to enclose the exact callback, including for piggybacked acknowledgments', () => {
  assert.equal(summarize([message(0x8dc1e3f0), ack]).method, 'OnBeginFrame');
  assert.equal(summarize([message(123), ack]).status, 'no-unique-enclosing-ack-message');
  assert.equal(summarize([message(), { ...ack, dur: 90 }]).status, 'no-unique-enclosing-ack-message');
  assert.equal(summarize([message(), { ...ack, ts: 1004 }]).status, 'no-unique-renderer-ack-callback');
  assert.equal(summarize([], [], { ...window, queue: {} }).status, 'no-identified-earlier-ack');
});

test('discards ambiguous message flows and keeps other frames, processes and threads out of the display interval', () => {
  assert.equal(summarize(undefined, [send, { ...send, ts: 247 }, receive]).status, 'no-unique-ack-send');
  const other = summarize([message(), ack, { ...display, tid: 5 }, { ...aggregate, ts: 250 }, vizThread],
    undefined, { ...window, queue: { previousFrame: { ...window.queue.previousFrame, vizReceivePid: 3 } } });
  assert.equal(other.sentDuringDisplayDraw, false);
  assert.equal(other.sentDuringSurfaceAggregation, false);
  assert.equal(other.previousVizReceiveToSendMs, null);
});
