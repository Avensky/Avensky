import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../previews/world-entry-frame-gpu.js', import.meta.url), 'utf8');
function fixture({ drain = false, ext = true } = {}) {
  let clock = 0, callback, serial = 0;
  const calls = [], live = new Set(), signals = new Set();
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, CONDITION_SATISFIED: 3,
    ALREADY_SIGNALED: 4, CURRENT_QUERY: 5, QUERY_RESULT_AVAILABLE: 6, QUERY_RESULT: 7,
    PACK_SKIP_PIXELS: 8, PACK_SKIP_ROWS: 9, READ_BUFFER: 10, BACK: 11, READ_FRAMEBUFFER_BINDING: 12,
    drawingBufferWidth: 1, drawingBufferHeight: 1, busy: false, lost: false, disjoint: false, surface: null,
    getExtension() { return ext ? { GPU_DISJOINT_EXT: 90, TIME_ELAPSED_EXT: 92 } : null; },
    createQuery() { live.add('query'); return 'query'; }, deleteQuery(id) { live.delete(id); },
    getParameter(p) {
      if (p === 90) return this.disjoint;
      if (p === this.PACK_SKIP_PIXELS || p === this.PACK_SKIP_ROWS) return 0;
      if (p === this.READ_BUFFER) return this.BACK;
      if (p === this.READ_FRAMEBUFFER_BINDING) return this.surface;
      return null;
    },
    isContextLost() { return this.lost; },
    fenceSync() { const id = ++serial; calls.push('fence-' + id); live.add(id); return id; },
    deleteSync(id) { live.delete(id); },
    clientWaitSync(id, flags, timeout) {
      assert.equal(flags, 0); assert.equal(timeout, 0); return signals.has(id) ? this.CONDITION_SATISFIED : this.TIMEOUT_EXPIRED;
    },
    getQuery() { return this.busy; }, beginQuery() { calls.push('begin'); }, endQuery() { calls.push('end'); },
    getQueryParameter(q, key) { return key === this.QUERY_RESULT_AVAILABLE ? true : 13500000; },
    finish() { calls.push('finish'); }, readPixels(x, y, w, h, format, type, output) { calls.push('read'); output.fill(0); },
  };
  const window = { auditFrameBacklogDrain: drain, setTimeout(fn) { callback = fn; return 0; }, clearTimeout() { callback = null; } };
  runInNewContext(script, { window, performance: { now: () => ++clock } });
  const probe = window.auditFrameGpu;
  probe.begin({ getContext: () => gl });
  const point = (type, x, changes = {}) => probe.pointer({ type, x, trusted: true, canvas: true, isPrimary: true, pointerId: 1, ...changes });
  const frame = mark => { probe.before({ mark }); probe.after({ mark }); };
  const capture = () => { point('pointerdown', 1); point('pointermove', 8); frame('target'); };
  const tick = () => { const fn = callback; callback = null; fn?.(); };
  return { gl, calls, probe, live, signals, point, capture, frame, tick };
}

test('brackets just the first render after one matching rightward trusted canvas contact', () => {
  const f = fixture();
  f.point('pointerdown', 1); f.point('pointermove', 8, { trusted: false }); f.frame('synthetic');
  f.point('pointermove', 8, { pointerId: 3 }); f.frame('other-contact');
  f.point('pointermove', 0); f.frame('wrong-direction');
  f.point('pointermove', 8); f.frame('target'); f.frame('later'); f.tick();
  f.signals.add(1); f.tick(); f.signals.add(2); f.tick();
  const r = f.probe.end();
  assert.deepEqual(f.calls, ['fence-1', 'begin', 'end', 'fence-2']);
  assert.equal(r.frameMark, 'target'); assert.equal(r.status, 'bracketed');
  assert.equal(r.elapsed.milliseconds, 13.5); assert.equal(r.pre.status, 'signaled'); assert.equal(r.post.status, 'signaled');
  assert(r.pre.observedAt < r.post.observedAt && r.pre.lastTimeoutAt < r.pre.observedAt);
  assert(!r.drain); assert.equal(f.live.size, 0);
});

test('charges one verified default-surface readback to the drain when finish leaves the fence pending', () => {
  const f = fixture({ drain: true, ext: false }); f.capture();
  const r = f.probe.end(); assert.deepEqual(f.calls, ['fence-1', 'finish', 'read', 'fence-2']);
  assert.equal(r.elapsed.status, 'unsupported'); assert.equal(r.pre.status, 'unobserved');
  assert.equal(r.drain.method, 'finish-and-read-pixel'); assert.equal(r.drain.status, 'completed');
  assert(r.pre.issuedAt < r.drain.startedAt && r.drain.finishedAt <= r.bracketReadyAt);
  assert.equal(f.live.size, 0);
  const other = fixture({ drain: true }); other.gl.surface = {}; other.capture();
  assert.equal(other.probe.end().drain.status, 'incompatible-read-surface'); assert(!other.calls.includes('read'));
  const signaled = fixture({ drain: true }); signaled.signals.add(1); signaled.capture();
  assert.equal(signaled.probe.end().drain.method, 'finish'); assert(!signaled.calls.includes('read'));
});

test('invalidates unavailable or disjoint measurements and frees resources on trial teardown', () => {
  const lost = fixture(); lost.capture(); lost.gl.lost = true; lost.tick();
  const r = lost.probe.end(); assert.equal(r.status, 'context-lost'); assert.equal(r.post.status, 'context-lost');
  assert.equal(r.elapsed.milliseconds, null); assert.equal(lost.live.size, 0);
  const disjoint = fixture(); disjoint.capture(); disjoint.gl.disjoint = true; disjoint.tick();
  assert.equal(disjoint.probe.end().elapsed.status, 'disjoint'); assert.equal(disjoint.live.size, 0);
  const busy = fixture(); busy.gl.busy = true; busy.capture();
  assert.equal(busy.probe.end().elapsed.status, 'query-in-use');
  assert(!busy.calls.includes('begin')); assert(!busy.calls.includes('end'));
  const quiet = fixture(); quiet.frame('no-input'); assert.equal(quiet.probe.end().status, 'no-matching-move');
  assert.equal(quiet.live.size, 0);
});
