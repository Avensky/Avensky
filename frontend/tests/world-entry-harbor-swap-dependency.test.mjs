import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveHarborSwapDependency } from '../scripts/harbor-swap-dependency.mjs';

function fixture() {
  const events = [];
  const frame = { renderUs: 62, receiveUs: 102, drawUs: 151, feedbackUs: 223, frameId: 'frame-17', sourceFrame: 17 };
  const display = [2, 3], gpu = [2, 2], renderer = [4, 4], compositor = [4, 5];
  function row(name, ph, [pid, tid], ts, extra = {}) {
    const e = { name, ph, ts, pid, tid, cat: 'gpu', args: {}, ...extra };
    events.push(e);
    return e;
  }
  const span = (name, thread, ts, dur, args) => row(name, 'X', thread, ts, { dur, args });
  const graphics = (step, thread, ts, dur, args = {}) => span('Graphics.Pipeline', thread, ts, dur,
    { chrome_graphics_pipeline: { step: 'STEP_' + step }, ...args });
  const flow = (name, id, source, target) => {
    for (const [ph, e] of [['s', source], ['f', target]])
      row(name, ph, [e.pid, e.tid], e.ts, { id });
  };
  const receipt = graphics('RECEIVE_COMPOSITOR_FRAME', display, 100, 5);
  const aggregation = graphics('SURFACE_AGGREGATION', display, 146, 3);
  const send = graphics('SEND_BUFFER_SWAP', display, 160, 10);
  const post = graphics('BUFFER_SWAP_POST_SUBMIT', gpu, 220, 2, { current_task: { task_start_time_us: 200 } });
  const finish = graphics('FINISH_BUFFER_SWAP', gpu, 224, 2), ack = graphics('SWAP_BUFFERS_ACK', display, 240, 2);
  const steps = [receipt, aggregation, send, post, finish, ack];
  steps.slice(1).forEach((s, i) => flow('Graphics.Pipeline', i, steps[i], s));
  span('Display::DrawAndSwap', display, 145, 30);
  span('ThreadControllerImpl::RunTask', gpu, 200, 40, { src_func: 'RunNextTask' });
  const execution = span('Scheduler::RunTask', gpu, 201, 32);
  span('SkiaOutputSurfaceImplOnGpu::SwapBuffers', gpu, 210, 20);
  row('AnimationFrame::Presentation', 'n', renderer, frame.feedbackUs, { args: { id: frame.frameId } });
  for (const [name, ph, ts] of [['ReceiveCompositorFrameToStartDraw', 'b', 102], ['ReceiveCompositorFrameToStartDraw', 'e', 151],
    ['StartDrawToSwapStart', 'b', 151], ['SubmitCompositorFrameToPresentationCompositorFrame', 'e', 223]])
    row(name, ph, compositor, ts, { id2: { local: '0xf' } });

  const wait = span('SyncToken::Wait', display, 161, 1), scheduled = span('Scheduler::ScheduleTask', display, 163, 2);
  span('Scheduler::RunTask', gpu, 180, 20);
  const token = span('SyncToken::Release', gpu, 194, 4), awake = span('Scheduler::SequenceUnblocked', gpu, 195, 2);
  flow('Scheduler::ScheduleTask', 20, scheduled, awake);
  flow('Scheduler::SequenceUnblocked', 21, awake, execution);
  flow('SyncToken::Wait', 22, wait, token);
  span('CommandBuffer::Flush', gpu, 183, 17);
  span('CommandBufferService:PutChanged', gpu, 187, 12, { handler: '.WebGL-unit', put_offset: 41 });
  span('ProxyMain::BeginMainFrame', renderer, 60, 20);
  span('LayerTreeHost::DoUpdateLayers', renderer, 66, 12, { source_frame_number: 17 });
  const client = span('CommandBufferProxyImpl::OrderingBarrier', renderer, 70, 5, { put_offset: 41 });
  const position = ([pid,tid], ts) => ({ pid,tid,ts });
  const forward = position(compositor, 140);
  flow('CommandBuffer::OrderingBarrier', 30, position(renderer, 72), forward);
  flow('GpuChannel::Flush', 31, forward, position(gpu, 184));
  return { events, frame, client, score: () => resolveHarborSwapDependency(events, frame) };
}

test('identifies the typed swap, its unblocking release and the exact source-layer command offset', () => {
  const { score } = fixture();
  const r = score();
  assert.equal(r.status, 'matched-swap');
  assert.deepEqual([r.sendUs, r.taskStartUs, r.swapCallUs, r.postUs, r.finishUs, r.ackUs], [160, 200, 210, 220, 224, 240]);
  assert.equal(r.dependency.status, 'matched-sync-release');
  assert.equal(r.dependency.waitUs, 161);
  assert.equal(r.dependency.releaseUs, 194);
  assert.equal(r.dependency.command.issuer.status, 'matched-source-layer-update');
  assert.equal(r.dependency.command.issuer.sourceFrame, 17);
  assert.equal(r.dependency.command.issuer.putOffset, 41);
});

test('rejects ambiguous flow endpoints and incorrect reporter or dispatch identity', () => {
  for (const corrupt of [
    r => r.events.push({ ...r.events.find(e => e.name === 'Graphics.Pipeline' && e.ph === 'f' && e.id === 2) }),
    r => { r.events.find(e => e.name === 'StartDrawToSwapStart').id2 = { local: 'another' }; },
    r => { r.events.find(e => e.name === 'ThreadControllerImpl::RunTask').args.src_func = 'Other'; },
    r => { r.events.find(e => e.name === 'AnimationFrame::Presentation').args.id = 'other'; },
  ]) {
    const r = fixture(); corrupt(r);
    assert.equal(r.score().status, 'unresolved-swap');
  }
});

test('local flow IDs cannot join across processes even when their clocks and endpoints match', () => {
  const r = fixture();
  for (const e of r.events) {
    if (e.pid === 2 && e.tid === 2) e.pid = 8;
  }
  assert.equal(r.score().status, 'matched-swap');
  for (const e of r.events.filter(e => e.name === 'Graphics.Pipeline' && e.id === 2)) {
    delete e.id;
    e.id2 = { local: 2 };
  }
  assert.equal(r.score().status, 'unresolved-swap');
});

test('missing or ambiguous scheduler history preserves the independently verified swap queue', () => {
  for (const name of ['Scheduler::SequenceUnblocked', 'SyncToken::Wait']) {
    const r = fixture();
    const finish = r.events.find(e => e.name === name && e.ph === 'f');
    r.events.push({ ...finish });
    const result = r.score();
    assert.equal(result.status, 'matched-swap');
    assert.equal(result.dependency.status, 'unresolved-release');
  }
});

test('offset reuse, ambiguous service commands and a different layer source cannot acquire the scored frame identity', () => {
  for (const corrupt of [
    r => { r.client.args.put_offset++; }, r => { r.frame.sourceFrame++; },
    r => { r.frame.renderUs = 67; },
    r => {
      const main = r.events.find(e => e.name === 'ProxyMain::BeginMainFrame');
      const update = r.events.find(e => e.name === 'LayerTreeHost::DoUpdateLayers');
      r.events.push({ ...main, ts: 30 }, { ...update, ts: 36 });
      r.frame.renderUs = 32;
    },
    r => { r.events.push({ ...r.events.find(e => e.name === 'CommandBufferService:PutChanged') }); },
    r => { r.events.push({ ...r.events.find(e => e.name === 'CommandBuffer::OrderingBarrier' && e.ph === 's') }); },
  ]) {
    const r = fixture(); corrupt(r);
    const result = r.score();
    assert.equal(result.dependency.status, 'matched-sync-release');
    assert.equal(result.dependency.command.status, 'unresolved-producer-command');
  }
});

test('peer distribution excludes the selected swap, shared finishes and other display threads', () => {
  const run = fixture();
  function addSwap(shift, gapUs, displayTid = 3) {
    const original = fixture().events;
    const keepSteps = ['STEP_SEND_BUFFER_SWAP','STEP_BUFFER_SWAP_POST_SUBMIT','STEP_FINISH_BUFFER_SWAP','STEP_SWAP_BUFFERS_ACK'];
    const shifted = e => e.ts + shift + (e.ts >= 224 ? gapUs - 4 : 0);
    for (const e of original.filter(e => e.name === 'Graphics.Pipeline' &&
         (keepSteps.includes(e.args?.chrome_graphics_pipeline?.step) || [2,3,4].includes(e.id)))) {
      run.events.push({ ...e, ts: shifted(e), tid: e.tid === 3 ? displayTid : e.tid,
        ...(e.id == null ? {} : { id: e.id + shift }) });
    }
  }
  addSwap(400, 2); addSwap(800, 10); addSwap(1200, 18); addSwap(1600, 42, 15);
  const broken = run.events.find(e => e.id === 1203 && e.ph === 'f');
  run.events.push({ ...broken });
  assert.deepEqual(run.score().peerPostToFinish, { otherSends: 3, matched: 2, excluded: 1,
    earlierSends: 0, atLeastSelected: 1, medianMs: .006, p90Ms: .01, maxMs: .01 });
});
