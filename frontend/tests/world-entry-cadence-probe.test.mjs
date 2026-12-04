import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../previews/world-entry-cadence-probe.js', import.meta.url), 'utf8');
function install() {
  const pending = new Map();
  let id = 0, clock = 0;
  const window = {
    requestAnimationFrame(callback) { const handle = ++id; pending.set(handle, callback); return handle; },
    cancelAnimationFrame(handle) { pending.delete(handle); },
  };
  const nativeRaf = window.requestAnimationFrame;
  const document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const performance = { timeOrigin: 1000, now: () => clock };
  runInNewContext(source, { window, performance, document });
  return { window, nativeRaf, probe: window.auditCadence, tick: ms => { clock += ms; },
    dispatch(handle, stamp) {
      const callback = pending.get(handle);
      if (!callback) return;
      pending.delete(handle);
      return callback.call(window, stamp);
    } };
}

test('links native RAF delivery, fiber subscribers and the outer canvas render on one monotonic clock', () => {
  const { window, probe, nativeRaf, tick, dispatch } = install();
  const scene = {}, mirror = {};
  let target = null;
  const renderer = { getRenderTarget: () => target, render(input) {
    assert.equal(this, renderer);
    if (input === mirror) { tick(2); return; }
    probe.scene(7);
    target = {}; renderer.render(mirror); target = null;
    tick(1); probe.finish(16, 17); tick(1); probe.sceneEnd(); tick(1);
    return 'rendered';
  } };
  const originalRender = renderer.render;
  const replacement = () => 99;
  const ref = { current(state, delta) {
    assert.equal(this, ref);
    assert.equal(state.gl, renderer);
    assert.equal(delta, 1);
    tick(3);
    ref.current = replacement; // React may publish a new callback during the loop.
    return 42;
  } };
  const state = { scene, gl: renderer, frameloop: 'always', internal: { subscribers: [{ ref, priority: -1 }] } };
  probe.bind(() => 'stationary');
  const canceled = window.requestAnimationFrame(() => assert.fail('Canceled callback ran'));
  window.cancelAnimationFrame(canceled);
  dispatch(canceled, 0);
  const handle = window.requestAnimationFrame(function (stamp) {
    assert.equal(this, window);
    probe.beginLoop(stamp, state);
    assert.equal(ref.current(state, 1), 42);
    assert.equal(renderer.render(scene), 'rendered');
    probe.endLoop();
    return 'dispatched';
  });
  tick(10);
  assert.equal(dispatch(handle, 8), 'dispatched');
  assert.equal(ref.current, replacement);
  const { rafs, loops, renders, visibility } = probe.snapshot();
  assert.equal(rafs.length, 1);
  assert.deepEqual([rafs[0].requestedAt, rafs[0].stamp, rafs[0].at, rafs[0].end], [0, 8, 10, 18]);
  assert.equal(loops.length, 1);
  assert.equal(loops[0].raf, rafs[0].id);
  assert.equal(loops[0].subscriberCalls, 1);
  assert.equal(loops[0].subscriberMs, 3);
  assert.equal(loops[0].slowestSubscriber.priority, -1);
  assert.equal(renders.length, 1);
  const r = renders[0];
  assert.deepEqual([r.render, r.raf, r.loop, r.phase, r.at, r.sceneAt, r.finishAt, r.finishEnd, r.sceneEnd, r.end],
    [7, rafs[0].id, loops[0].id, 'stationary', 13, 13, 16, 17, 17, 18]);
  assert.equal(visibility[0].state, 'visible');
  probe.dispose();
  assert.equal(renderer.render, originalRender);
  assert.equal(window.requestAnimationFrame, nativeRaf);
});

test('records a throwing callback and distinguishes its synchronous work from the next RAF delivery gap', () => {
  const { window, probe, tick, dispatch } = install();
  const failure = Error('original exception');
  const send = probe.timed('snapshot', function (value) { tick(4); throw value; });
  const first = window.requestAnimationFrame(() => send(failure));
  tick(12);
  assert.throws(() => dispatch(first, 8), e => e === failure);
  tick(80);
  const second = window.requestAnimationFrame(() => 2);
  tick(10);
  dispatch(second, 101);
  const { rafs: [a, b], work: [work] } = probe.snapshot();
  assert.equal(b.at - a.end, 90);
  assert.equal(work.raf, a.id);
  assert.deepEqual([work.kind, work.at, work.end], ['snapshot', 12, 16]);
  assert.equal(b.at - b.stamp, 5);
  assert.equal(b.requestedAt, 96);
});

test('restores the last subscribed callback after an interrupted fiber loop and exposes dropped samples', () => {
  const { window, probe, dispatch } = install();
  const failure = Error('subscriber');
  const original = () => { throw failure; };
  const ref = { current: original };
  const state = { gl: { render() {}, getRenderTarget: () => null }, scene: {},
    internal: { subscribers: [{ ref, priority: 0 }] } };
  const handle = window.requestAnimationFrame(stamp => { probe.beginLoop(stamp, state); ref.current(); });
  assert.throws(() => dispatch(handle, 0), e => e === failure);
  assert.equal(ref.current, original);
  assert.equal(probe.snapshot().loops[0].interrupted, true);
  const cap = probe.snapshot().limits.rafs;
  const noop = () => {};
  for (let i = 0; i < cap; i++) dispatch(window.requestAnimationFrame(noop), i + 1);
  const { dropped, rafs } = probe.snapshot();
  assert.equal(rafs.length, cap);
  assert.equal(dropped.rafs, 1);
  assert.equal(rafs[0].stamp, 1);
  assert.equal(rafs.at(-1).stamp, cap);
});

test('render waiter distinguishes slow progress from a stalled renderer and caps its total wait', async () => {
  // Use the public fixture method with a virtual clock. Loading the full fixture
  // would start the 3D game and require the private browser replay assets.
  const { default: ts } = await import('typescript');
  const fixture = readFileSync(new URL('../previews/world-entry-audit.tsx', import.meta.url), 'utf8');
  const tree = ts.createSourceFile('fixture.tsx', fixture, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const methods = [];
  function visit(node) {
    if (ts.isMethodDeclaration(node) && node.name.getText(tree) === 'waitForRenders') methods.push(node);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.equal(methods.length, 1);
  const { outputText } = ts.transpileModule(`({ ${methods[0].getText(tree)} }).waitForRenders`, {
    compilerOptions: { target: ts.ScriptTarget.ESNext },
  });
  const scenarios = [
    { renders: [40], error: /observed 40, no render progress for two minutes/ },
    { renders: [44, 44], error: /observed 44, no render progress for two minutes/ },
    { renders: [41, 45, 49], error: /observed 49, six-minute deadline/ },
  ];
  for (const { renders, error } of scenarios) {
    let now = 0, pending;
    const renderWaiters = new Set();
    const scope = { cadence: true, renderCount: 40, renderWaiters, performance: { now: () => now },
      window: { setTimeout(callback, delay) {
        assert.equal(pending, undefined, 'At most one watchdog may be active');
        pending = { callback, at: now + delay };
        return pending;
      } } };
    const waitForRenders = runInNewContext(outputText, scope);
    const rejected = assert.rejects(waitForRenders(12), error);
    for (const count of renders) {
      assert.equal([...renderWaiters][0].timeout, pending, 'Completion or disposal can cancel the current handle');
      assert.equal(pending.at - now, 120_000);
      const timer = pending;
      pending = undefined;
      now = timer.at;
      scope.renderCount = count;
      timer.callback();
    }
    await rejected;
    assert.equal(renderWaiters.size, 0);
    assert.equal(pending, undefined);
  }
});
