import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../previews/world-entry-frame-limit.js', import.meta.url), 'utf8');
function fixture(mode, hasSync = true) {
  const calls = [], live = new Set();
  const scene = {}, camera = {}, window = {};
  let now = 0, render = 0, serial = 0, target = null;
  const gl = { SYNC_GPU_COMMANDS_COMPLETE: 1, ALREADY_SIGNALED: 2, CONDITION_SATISFIED: 3, TIMEOUT_EXPIRED: 4,
    status: 4, lost: false,
    fenceSync(condition, flags) {
      assert.equal(condition, 1); assert.equal(flags, 0);
      live.add(++serial); calls.push('fence'); return serial;
    },
    clientWaitSync(sync, flags, timeout) {
      assert(live.has(sync)); assert.equal(flags, 0); assert.equal(timeout, 0);
      calls.push('poll'); return this.status;
    },
    flush() { calls.push('flush'); },
    deleteSync(sync) { assert(live.delete(sync)); calls.push('delete'); },
    isContextLost() { return this.lost; },
  };
  const state = { eligible: true, tick: 0, map: 'harbor_gate', mode: 'DEFAULT', defeated: false, scene: 'world', camera: 'main' };
  const renderer = { getRenderTarget: () => target,
    getContext() { calls.push('context'); return hasSync ? gl : {}; },
    render(world) {
      assert.equal(this, renderer);
      if (world === scene && !target) render++;
      calls.push(world === scene && !target ? 'main' : 'aux');
      return 'drawn';
    } };
  runInNewContext(script, { window, performance: { now: () => now } });
  const probe = window.auditFrameLimit, original = renderer.render;
  probe.configure(mode, () => ({ ...state }), () => render);
  probe.bind(renderer, scene);
  return { renderer, scene, gl, state, calls, live, probe, original,
    draw() { state.tick++; return renderer.render(scene, camera); },
    setTime(ms) { now = ms; }, setTarget(value) { target = value; } };
}

test('plain records scene attempts with no graphics instrumentation and passes through other scenes and targets', () => {
  const f = fixture('plain');
  assert.equal(f.draw(), 'drawn'); assert.equal(f.renderer.render({}, {}), 'drawn');
  f.setTarget({}); f.draw(); f.setTarget(null); f.draw();
  assert.deepEqual(f.calls, ['main', 'aux', 'aux', 'main']);
  const r = f.probe.snapshot();
  assert.equal(r.attempts, 2); assert.equal(r.submitted, 2); assert.equal(r.skipped, 0);
  assert.equal(r.samples[1].render, 2); assert.equal(r.samples[1].tick, 3);
  assert.equal(r.counters.issued, 0); assert.equal(r.pending, 0);
});

test('nonblocking admission polls outside the render, skips while the tail is pending and resumes with current state', () => {
  const f = fixture('limit');
  f.draw(); f.draw(); f.gl.status = f.gl.CONDITION_SATISFIED; f.draw();
  assert.deepEqual(f.calls, ['context', 'main', 'fence', 'flush', 'poll', 'poll', 'delete', 'main', 'fence', 'flush']);
  const r = f.probe.snapshot();
  assert.equal(r.attempts, 3); assert.equal(r.skipped, 1); assert.equal(r.submitted, 2);
  assert.equal(r.samples[1].render, 1); assert.equal(r.samples[1].submitted, false);
  assert.equal(r.samples[2].render, 2); assert.equal(r.samples[2].tick, 3);
  f.probe.dispose(); assert.equal(f.live.size, 0); assert.equal(f.original, f.renderer.render);
});

test('observer replaces its latest unsignaled tail and still submits every ordinary frame', () => {
  const f = fixture('observe'); f.draw(); f.draw(); f.draw();
  const r = f.probe.snapshot(), c = r.counters;
  assert.equal(r.submitted, 3); assert.equal(r.skipped, 0); assert.equal(c.issued, 3);
  assert.equal(c.polls, 2); assert.equal(c.superseded, 2); assert.equal(c.forcedTransitions, 0);
  assert.equal(f.live.size, 1); f.probe.dispose(); assert.equal(f.live.size, 0);
});

test('visible world, camera-mode, camera-object and defeat transitions get their required submissions', () => {
  const f = fixture('limit'); f.draw();
  f.state.defeated = true; f.state.mode = 'DEFAULT'; f.draw();
  f.state.camera = 'replacement'; f.draw();
  f.state.eligible = false; f.draw(); f.draw(); f.state.eligible = true; f.draw();
  const r = f.probe.snapshot(), c = r.counters;
  assert.equal(r.attempts, 6); assert.equal(r.submitted, 6); assert.equal(c.eligible, 4);
  assert.equal(c.protected, 4); assert.equal(c.forcedTransitions, 2); assert.equal(c.superseded, 2);
  assert.equal(c.polls, 2); assert.equal(c.issued, 4); assert.equal(f.live.size, 1);
});

test('lost or unavailable WebGL sync fails open with a receipt and releases owned handles', () => {
  for (const reason of ['context-lost', 'fence-wait-failed', 'no-webgl2-sync']) {
    const f = fixture('limit', reason !== 'no-webgl2-sync'); f.draw();
    if (reason === 'context-lost') f.gl.lost = true;
    if (reason === 'fence-wait-failed') f.gl.status = 99;
    f.draw(); f.draw();
    const r = f.probe.snapshot();
    assert.equal(r.failures[0].reason, reason); assert.equal(r.counters.failOpen, 1);
    assert.equal(r.submitted, 3); assert.equal(r.pending, 0); assert.equal(f.live.size, 0);
  }
});

test('restoring a replaced renderer preserves other wrappers and releases an outstanding fence', () => {
  const f = fixture('limit'); f.draw();
  const installed = f.renderer.render, outer = function (...args) { return installed.apply(this, args); };
  f.renderer.render = outer;
  f.probe.dispose(); assert.equal(f.renderer.render, outer); assert.equal(f.live.size, 0);
  assert.equal(f.draw(), 'drawn'); assert.equal(f.probe.snapshot().attempts, 1);
});

test('cockpit, other maps, covered/loading state and offscreen draws alone create no tracked GPU work', () => {
  const f = fixture('limit');
  f.state.mode = 'FIRST_PERSON'; f.draw();
  f.state.mode = 'DEFAULT'; f.state.map = 'alpine'; f.draw();
  f.state.map = 'harbor_gate'; f.state.eligible = false; f.draw();
  assert.deepEqual(f.calls, ['main', 'main', 'main']);
  f.state.eligible = true; f.setTarget({}); f.draw(); f.setTarget(null); f.draw();
  const r = f.probe.snapshot(); assert.equal(r.counters.eligible, 1);
  assert.equal(r.samples.at(-1).reason, 'transition'); assert.equal(r.counters.issued, 1);
});

test('an aged tail allows live draws without extra fences until it signals, then ordinary admission resumes', () => {
  for (const mode of ['observe', 'limit']) {
    const f = fixture(mode);
    f.draw(); f.setTime(1001); f.draw(); f.setTime(2000); f.draw();
    let r = f.probe.snapshot();
    assert.equal(r.failures[0].permanent, false); assert.equal(r.counters.clockTimeout, 1);
    assert.equal(r.samples[1].reason, 'fallback-pending'); assert.equal(r.samples[2].reason, 'fallback-pending');
    assert.equal(r.submitted, 3); assert.equal(r.counters.issued, 1); assert.equal(r.resumes.length, 0);
    f.gl.status = f.gl.ALREADY_SIGNALED; f.draw(); f.gl.status = f.gl.TIMEOUT_EXPIRED; f.draw();
    r = f.probe.snapshot();
    assert.equal(r.samples[3].reason, 'ready'); assert.equal(r.resumes[0].reason, 'fence-signaled');
    assert.equal(r.resumes[0].failureAt, r.failures[0].at); assert.equal(r.counters.resumed, 1);
    assert.equal(r.skipped, mode === 'limit' ? 1 : 0); assert.equal(f.live.size, 1);
  }
});

test('stale-tail fallback resets when leaving the measured exterior or submitting a required transition', () => {
  for (const boundary of ['camera', 'scene', 'defeat', 'scope-exit']) {
    const f = fixture('limit');
    f.draw(); f.setTime(1001); f.draw();
    if (boundary === 'camera') f.state.camera = 'new-camera';
    if (boundary === 'scene') f.state.scene = 'new-scene';
    if (boundary === 'defeat') f.state.defeated = true;
    if (boundary === 'scope-exit') f.state.mode = 'FIRST_PERSON';
    f.draw();
    if (boundary === 'scope-exit') { f.state.mode = 'DEFAULT'; f.draw(); }
    const r = f.probe.snapshot();
    assert.equal(r.samples.at(-1).reason, 'transition'); assert.equal(r.counters.issued, 2);
    assert.equal(r.resumes[0].reason, boundary === 'scope-exit' ? 'scope-exit' : 'transition');
    assert.equal(r.resumes[0].failureAt, r.failures[0].at);
    f.draw(); assert.equal(f.probe.snapshot().skipped, 1);
  }
});
