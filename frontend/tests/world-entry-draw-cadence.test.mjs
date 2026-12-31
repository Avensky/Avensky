import test from 'node:test';
import assert from 'node:assert/strict';
import { installDrawControl } from '../scripts/recovery-draw-control.mjs';

const geometry = ['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced'];
const clears = ['clear', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi'];
const batched = ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL'];

function fixture({ available = true, missing = false } = {}) {
  const log = [], token = {};
  function methods(names) {
    return Object.fromEntries(names.map(name => [name, function (...args) {
      log.push({ name, receiver: this, args });
      if (args[0] instanceof Error) throw args[0];
      return token;
    }]));
  }
  const ext = Object.create(methods(batched));
  const gl = Object.create(methods([...geometry, ...clears]));
  Object.assign(gl, { getSupportedExtensions: () => available ? ['WEBGL_multi_draw'] : [],
    getExtension(name) { assert.equal(name, 'WEBGL_multi_draw'); return ext; } });
  Object.defineProperty(gl, 'drawArrays', { configurable: true, enumerable: true, writable: false, value: gl.drawArrays });
  if (missing) Object.defineProperty(ext, 'multiDrawElementsWEBGL', { configurable: false, writable: false, value: null });
  return { gl, ext, token, log, host: { document: { querySelector: () => ({ getContext: () => gl }) } } };
}

test('normal, suppressed and restored draws preserve native returns, receivers, exceptions and clear operations', () => {
  const { host, gl, ext, log, token } = fixture();
  const before = Object.getOwnPropertyDescriptors(gl), beforeExt = Object.getOwnPropertyDescriptors(ext);
  installDrawControl(host);
  const control = host.auditDrawControl, error = Error('native failure');
  for (const suppress of [false, true, false]) {
    control.setSuppression(suppress);
    control.start();
    assert.throws(() => control.setSuppression(!suppress));
    const start = log.length;
    for (const [target, names] of [[gl, geometry], [ext, batched]]) {
      for (const name of names) {
        assert.equal(target[name](5, 6), suppress ? undefined : token);
        if (!suppress) assert.deepEqual(log.at(-1), { name, receiver: target, args: [5, 6] });
      }
    }
    assert.equal(log.length - start, suppress ? 0 : geometry.length + batched.length);
    for (const name of clears) assert.equal(gl[name](3), token);
    if (!suppress) assert.throws(() => gl.drawArrays(error), caught => caught === error);
    const result = control.end();
    assert.equal(result.suppress, suppress);
    assert.deepEqual(result.calls['WEBGL_multi_draw.multiDrawArraysWEBGL'], {
      geometry: true, attempted: 1, delivered: +!suppress, suppressed: +suppress });
    assert.deepEqual(result.calls.clear, { geometry: false, attempted: 1, delivered: 1, suppressed: 0 });
  }
  control.dispose();
  assert.equal(host.auditDrawControl, undefined);
  assert.deepEqual(Object.getOwnPropertyDescriptors(gl), before);
  assert.deepEqual(Object.getOwnPropertyDescriptors(ext), beforeExt);
});

test('partial installation rolls back previous own descriptors and inherited methods when a later method is missing', () => {
  const { host, gl, ext } = fixture({ missing: true });
  const before = Object.getOwnPropertyDescriptors(gl), beforeExt = Object.getOwnPropertyDescriptors(ext);
  assert.throws(() => installDrawControl(host), /Native method missing/);
  assert.deepEqual(Object.getOwnPropertyDescriptors(gl), before);
  assert.deepEqual(Object.getOwnPropertyDescriptors(ext), beforeExt);
  assert.equal(host.auditDrawControl, undefined);
});

test('optional multi-draw absence is reported without extending or changing capability', () => {
  const { host, gl } = fixture({ available: false });
  gl.getExtension = () => assert.fail('unsupported extension must not be requested');
  installDrawControl(host);
  const control = host.auditDrawControl;
  control.start();
  const result = control.end();
  assert.equal(result.multiDrawAvailable, false);
  assert.equal(Object.keys(result.calls).length, geometry.length + clears.length);
  control.dispose();
});
