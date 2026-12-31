import assert from 'node:assert/strict';
import test from 'node:test';
import { retainInputEvent, summarizeInputTrace } from '../scripts/input-latency-trace.mjs';

const marker = 'orbit:touch-first-impact:pointermove:1';
const point = { label: 'touch-first-impact', firstMoveMark: marker, moveDispatchDelayMs: 125 };
const row = (name, ph, ts, extra) => ({ name, ph, ts, tid: 12, pid: 37, id2: { local: '0x25' }, ...extra });
function sequence(origin = 500000) {
  const boundaries = [
    ['GenerationToBrowserMain', 0, 25000],
    ['BrowserMainToRendererCompositor', 25000, 26000],
    ['RendererCompositorQueueingDelay', 26000, 30000],
    ['RendererCompositorProcessing', 30000, 31000],
    ['RendererCompositorToMain', 31000, 124000],
    ['RendererMainProcessing', 124000, 127000],
  ];
  return [
    row('EventLatency', 'b', origin, { args: { event_latency: { event_type: 'TOUCH_MOVED' } } }),
    row('InputLatency::TouchMove', 'b', origin, { tid: 1, args: { chrome_latency_info: {
      is_coalesced: false, component_info: [{ component_type: 'COMPONENT_INPUT_EVENT_LATENCY_ORIGINAL', time_us: origin }],
    } } }),
    ...boundaries.flatMap(([name, start, end]) => [row(name, 'b', origin + start), row(name, 'e', origin + end)]),
    row('EventDispatch', 'X', origin + 124500, { dur: 700, args: { data: { type: 'pointermove' } } }),
    row(marker, 'I', origin + 125000, { cat: 'blink.user_timing' }),
    row('EventLatency', 'e', origin + 127000),
  ];
}
function analyze(events, trial = point) {
  return summarizeInputTrace(events.map(retainInputEvent).filter(Boolean), [trial]).cases[0];
}

test('joins a move to its native stage track, ending the main stage at the DOM listener marker', () => {
  const earlier = sequence(10000).filter(e => e.name !== marker);
  const result = analyze([...earlier, ...sequence()].reverse());
  assert.equal(result.status, 'matched-input-stages');
  assert.deepEqual(result.stages.map(stage => stage.durationMs), [25, 1, 4, 1, 93, 1]);
  assert.equal(result.stages.at(-1).name, 'RendererMainToDomMarker');
  assert.equal(result.generationToDomMs, 125);
  assert.equal(result.dispatchStartToMarkerMs, .5);
  assert.equal(result.domClockResidualMs, 0);
});

test('requires both the native origin and a unique same-thread pointer dispatch', () => {
  const events = sequence();
  const browser = events.find(e => e.name === 'InputLatency::TouchMove');
  assert.equal(analyze(events, { ...point, moveDispatchDelayMs: 129 }).status, 'no-unique-native-touch-move');
  assert.equal(analyze(events.map(e => e.name === 'EventDispatch' ? { ...e, tid: 55 } : e)).status, 'no-unique-pointer-dispatch');
  assert.equal(analyze([...events, ...events.filter(e => e.name === 'EventDispatch')]).status, 'no-unique-pointer-dispatch');
  browser.args.chrome_latency_info.is_coalesced = true;
  assert.equal(analyze(events).status, 'missing-or-coalesced-native-touch');
  browser.args.chrome_latency_info.is_coalesced = false;
  browser.args.chrome_latency_info.component_info[0].time_us += 1;
  assert.equal(analyze(events).status, 'missing-or-coalesced-native-touch');
});

test('gaps, duplicate boundaries and unrelated tracks cannot fill a missing input stage', () => {
  const events = sequence(), name = 'RendererCompositorToMain';
  const omitted = events.filter(e => e.name !== name);
  assert.equal(analyze(omitted).status, 'incomplete-or-ambiguous-input-stages');
  const wrongTrack = events.map(e => e.name === name ? { ...e, id2: { local: '0x26' } } : e);
  assert.equal(analyze(wrongTrack).status, 'incomplete-or-ambiguous-input-stages');
  const gap = events.map(e => e.name === name && e.ph === 'b' ? { ...e, ts: e.ts + 400 } : e);
  assert.equal(analyze(gap).status, 'incomplete-or-ambiguous-input-stages');
  assert.equal(analyze([...events, ...events.filter(e => e.name === name)]).status, 'incomplete-or-ambiguous-input-stages');
});

test('other gesture types and unmatched DOM input remain unclassified', () => {
  const events = sequence();
  events[0].args.event_latency.event_type = 'GESTURE_SCROLL_UPDATE';
  assert.equal(analyze(events).status, 'no-unique-native-touch-move');
  assert.equal(analyze(events, { ...point, firstMoveMark: null }).status, 'no-delivered-move');
  assert.equal(analyze(events.filter(e => e.name !== marker)).status, 'missing-or-ambiguous-pointer-marker');
  assert.equal(retainInputEvent(row('RunTask', 'X', 399, { args: { url: 'excluded' } })), null);
  assert.equal(retainInputEvent(row('EventDispatch', 'X', 399, { dur: 4, args: { data: { type: 'keydown' } } })), null);
});

test('links the visual-state reply enclosing the touch forward across browser and renderer processes', () => {
  const events = sequence();
  const browser = events.find(e => e.name === 'InputLatency::TouchMove');
  browser.pid = 81;
  const ipc = { chrome_mojo_event_info: { mojo_interface_tag: 'blink.mojom.WidgetCompositor', ipc_hash: 0x6c46dbc2 } };
  const request = row('Receive mojo message', 'X', 500500, { dur: 12, args: ipc, tid: 11 });
  const reply = row('Receive mojo reply', 'X', 524600, { dur: 600, args: ipc, pid: 81, tid: 1 });
  const forward = row('RenderWidgetHostInputEventRouter::ForwardEmulatedTouchEvent', 'X', 524900, { dur: 140, pid: 81, tid: 1 });
  const named = row('ThreadControllerImpl::RunTask', 'X', 500600, { dur: 3, args: {
    src_file: 'third_party/blink/renderer/platform/widget/compositing/widget_compositor.cc', src_func: 'VisualStateRequest',
  } });
  const withIpc = [...events, request, reply, forward, named];
  const { visualState, browserMainToDomMs } = analyze(withIpc);
  assert.deepEqual(visualState, { status: 'matched-visual-state-handoff', methodHash: 0x6c46dbc2, forwardToDomMs: 100.1,
    originToRequestMs: .5, requestToReplyMs: 24.1, replyToForwardMs: .3, requestToNamedTaskMs: .1 });
  assert.equal(browserMainToDomMs, 100);
  const duplicate = analyze([...withIpc, request]);
  assert.equal(duplicate.status, 'matched-input-stages');
  assert.equal(duplicate.visualState.status, 'no-unique-visual-state-request');
  assert.equal(analyze([...events, request, { ...reply, dur: 80 }, forward]).visualState.status, 'no-enclosing-visual-state-reply');
  assert.equal(retainInputEvent({ ...request, args: { chrome_mojo_event_info: { ...ipc.chrome_mojo_event_info, ipc_hash: 9 } } }), null);
});

test('route counts include one begin per synthetic run and observed platform dispatches', () => {
  const events = [
    row('SyntheticGestureController::running', 'b', 4),
    row('SyntheticGestureController::running', 'e', 9),
    row('SyntheticGestureTarget::DispatchInputEventToPlatform', 'X', 6, { dur: 1 }),
  ];
  assert.deepEqual(summarizeInputTrace(events.map(retainInputEvent).filter(Boolean), []).routes,
    { emulatedForwards: 0, syntheticGestureRuns: 1, syntheticPlatformDispatches: 1 });
});

test('the renderer compositor may own the event track while the DOM dispatch stays on its main thread', () => {
  const events = sequence();
  const owned = events.map(e => ['b', 'e'].includes(e.ph) && e.name !== 'InputLatency::TouchMove' ? { ...e, tid: 87 } : e);
  assert.equal(analyze(owned).status, 'matched-input-stages');
  const foreign = owned.map(e => e.tid === 87 ? { ...e, pid: 99 } : e);
  assert.equal(analyze(foreign).status, 'no-unique-native-touch-move');
  assert.equal(analyze([...events, ...owned.filter(e => e.tid === 87)]).status, 'no-unique-native-touch-move');
});
