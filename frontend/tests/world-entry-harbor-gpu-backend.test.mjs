import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkGpuStartup, gpuBackendFromArgs, gpuLaunchOptions, inspectGpuBackend, readGameplayRenderer, requireHardwareBackend, requireRequestedGpuBackend } from '../scripts/harbor-gpu-backend.mjs';

test('software keeps the historical arguments and hardware removes the Playwright software opt-in', () => {
  assert.equal(gpuBackendFromArgs(['--touch-orbit']), 'swiftshader');
  assert.equal(gpuBackendFromArgs(['--gpu-backend', 'swiftshader']), 'swiftshader');
  assert.deepEqual(gpuLaunchOptions('swiftshader').args, ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']);
  assert.equal(gpuBackendFromArgs(['--gpu-backend', 'hardware']), 'hardware');
  assert.deepEqual(gpuLaunchOptions('hardware'), { args: ['--enable-gpu'], ignoreDefaultArgs: ['--enable-unsafe-swiftshader'] });
  assert.equal(gpuBackendFromArgs(['--gpu-backend', 'apple-virtual-metal']), 'apple-virtual-metal');
  assert.deepEqual(gpuLaunchOptions('apple-virtual-metal'), gpuLaunchOptions('hardware'));
  for (const args of [['--gpu-backend'], ['--gpu-backend', 'auto'], ['--gpu-backend=hardware'],
    ['--gpu-backend', 'hardware', '--gpu-backend', 'swiftshader']])
    assert.throws(() => gpuBackendFromArgs(args), /Supply --gpu-backend/);
});

test('the fixture reads only the active gameplay context and supports older builds', t => {
  const gl = { isContextLost: () => false,
    getExtension: ext => ext === 'WEBGL_debug_renderer_info' ? { UNMASKED_VENDOR_WEBGL: 1, UNMASKED_RENDERER_WEBGL: 2 } : null,
    getParameter: field => ({ 1: 'Vendor', 2: 'Actual gameplay renderer' })[field] };
  const audit = {};
  globalThis.window = { audit };
  t.after(() => { delete globalThis.window; });
  assert.deepEqual(readGameplayRenderer(), { vendor: null, renderer: null });
  audit.gameplayWebGLContext = () => gl;
  assert.deepEqual(readGameplayRenderer(), { vendor: 'Vendor', renderer: 'Actual gameplay renderer' });
  gl.getExtension = () => null;
  assert.deepEqual(readGameplayRenderer(), { vendor: null, renderer: null });
  gl.isContextLost = () => true;
  gl.getExtension = () => assert.fail('must not query a lost context');
  assert.deepEqual(readGameplayRenderer(), { vendor: null, renderer: null });
});

async function inspect(renderer, features = {}, glRenderer = renderer, beforeEntry = false, requested = 'hardware') {
  const session = { detached: false, async send(method) {
    assert.equal(method, 'SystemInfo.getInfo');
    return { gpu: { devices: [{ vendorString: 'NVIDIA', deviceString: 'GeForce RTX' }], auxAttributes: { glRenderer },
      featureStatus: { webgl: 'enabled', gpu_compositing: 'enabled', ...features } } };
  }, async detach() { this.detached = true; } };
  const browser = { newBrowserCDPSession: async () => session };
  const page = { evaluate(callback) {
    assert.equal(callback, readGameplayRenderer);
    return { vendor: 'Google', renderer };
  } };
  const result = await inspectGpuBackend(browser, beforeEntry ? null : page, requested);
  assert(session.detached);
  return result;
}

test('accelerated compositor and identifiable gameplay WebGL qualify', async () => {
  for (const name of ['ANGLE (Intel, Mesa Intel(R) Iris Graphics, OpenGL 4.6)', 'Apple M3 Pro',
    'ANGLE (AMD, AMD Radeon RX 6800 XT (radeonsi, LLVM 19.1.7))', 'Adreno (TM) 750']) {
    const gpu = await inspect(name, { webgl2: 'enabled_on' });
    assert.equal(gpu.rendererKind, 'hardware');
    assert.equal(gpu.gameplay.renderer, name);
    assert.equal(gpu.chromium.rendererKind, 'hardware');
    assert.equal(gpu.hardwareVerified, true);
    assert.doesNotThrow(() => requireHardwareBackend(gpu));
  }
});

test('before the first game render a browser GPU receipt can never qualify hardware', async () => {
  const gpu = await inspect('Apple M3 Pro', {}, 'Apple M3 Pro', true);
  assert.equal(gpu.gameplay, null);
  assert.equal(gpu.chromium.glRenderer, 'Apple M3 Pro');
  assert.equal(gpu.rendererKind, 'unknown');
  assert.equal(gpu.hardwareVerified, false);
  assert.throws(() => requireHardwareBackend(gpu), /Hardware replay/);
});

test('only an explicit WebGL startup refusal stops hardware before gameplay', () => {
  for (const [webgl, webgl2] of [['unavailable_software', null], ['disabled_off', 'unknown'], ['enabled', 'disabled_off']])
    assert.throws(() => checkGpuStartup({ requested: 'hardware', chromium: { webgl, webgl2 } }), /Chromium reports webgl2?=(?:disabled|unavailable)/);
  for (const chromium of [null, {}, { webgl: 'pending' }, { webgl: 'enabled', webgl2: null },
    { webgl: 'enabled_on', webgl2: 'enabled' }, { gpuCompositing: 'disabled_software', webgl: null }])
    assert.doesNotThrow(() => checkGpuStartup({ requested: 'hardware', chromium }));
  assert.doesNotThrow(() => checkGpuStartup({ requested: 'swiftshader', chromium: { webgl: 'unavailable_software' } }));
});

test('an installed hardware adapter cannot qualify a software, virtual or masked gameplay context', async () => {
  for (const [name, kind] of [
    ['ANGLE (Google, Vulkan 1.3 (SwiftShader Device (Subzero)))', 'software'],
    ['llvmpipe (LLVM 19.1.7, 256 bits)', 'software'], ['Microsoft Basic Render Driver', 'software'],
    ['SVGA3D; NVIDIA', 'unknown'], ['ANGLE (NVIDIA, Unknown Device, Vulkan)', 'unknown'],
    ['WebKit WebGL', 'unknown'], [null, 'unknown'],
  ]) {
    const gpu = await inspect(name, {}, 'ANGLE (Intel, Iris Graphics)');
    assert.equal(gpu.rendererKind, kind);
    assert.equal(gpu.chromium.rendererKind, 'hardware');
    assert.equal(gpu.hardwareVerified, false);
    assert.throws(() => requireHardwareBackend(gpu), /Hardware replay/);
  }
});

test('hardware gameplay cannot qualify a virtual, masked, missing or software Chromium renderer', async () => {
  for (const [name, kind] of [
    ['ANGLE (Google, Vulkan SwiftShader Device)', 'software'], ['llvmpipe', 'software'],
    ['virgl (Mesa Intel Iris)', 'unknown'], ['SVGA3D; NVIDIA GeForce', 'unknown'],
    ['ANGLE (NVIDIA, Unknown Device, Vulkan)', 'unknown'], ['WebKit WebGL', 'unknown'], [null, 'unknown'],
  ]) {
    const evidence = await inspect('Apple M2', {}, name);
    assert.equal(evidence.rendererKind, 'hardware');
    assert.equal(evidence.chromium.rendererKind, kind);
    assert.equal(evidence.hardwareVerified, false);
    assert.throws(() => requireHardwareBackend(evidence), /Hardware replay/);
  }
});

test('disabled Chromium features or unavailable browser evidence disqualify a hardware-looking page', async () => {
  for (const features of [{ webgl: null }, { webgl: 'unavailable_software' },
    { webgl2: 'disabled_off' }, { gpu_compositing: 'disabled_software' }]) {
    const evidence = await inspect('Apple M2', features);
    assert.throws(() => requireHardwareBackend(evidence), /Hardware replay/);
  }
  const missing = await inspectGpuBackend({ newBrowserCDPSession: async () => { throw Error('CDP unsupported'); } },
    { evaluate: async () => ({ vendor: 'Apple', renderer: 'Apple M2' }) }, 'swiftshader');
  assert.equal(missing.requested, 'swiftshader');
  assert.equal(missing.rendererKind, 'hardware');
  assert.equal(missing.chromium, null);
  assert.equal(missing.chromiumError, 'CDP unsupported');
  assert.throws(() => requireHardwareBackend(missing), /Hardware replay/);
});

test('a lost page and a failed CDP detach preserve completed Chromium observations', async () => {
  const evidence = await inspectGpuBackend({ newBrowserCDPSession: async () => ({
    send: async () => ({ gpu: { auxAttributes: { glRenderer: 'Apple M2' },
      featureStatus: { gpu_compositing: 'enabled', webgl: 'enabled' } } }),
    detach: async () => { throw Error('connection closed'); },
  }) }, { evaluate: async () => { throw Error('page context destroyed'); } }, 'hardware');
  assert.equal(evidence.gameplayError, 'page context destroyed');
  assert.equal(evidence.chromium.glRenderer, 'Apple M2');
  assert.equal(evidence.chromiumDetachError, 'connection closed');
  assert.equal(evidence.hardwareVerified, false);
  assert.throws(() => requireHardwareBackend(evidence), /Hardware replay/);
});

const virtualCanvas = 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)';
const virtualProcess = 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Version 15.8.2 (Build 24H232))';

test('the observed Apple virtual Metal pair qualifies its own mode and never qualifies as physical hardware', async () => {
  for (const requested of ['hardware', 'apple-virtual-metal']) {
    const evidence = await inspect(virtualCanvas, { webgl2: null }, virtualProcess, false, requested);
    assert.equal(evidence.rendererKind, 'apple-virtual-metal');
    assert.equal(evidence.chromium.rendererKind, 'apple-virtual-metal');
    assert.equal(evidence.appleVirtualMetalVerified, true);
    assert.equal(evidence.hardwareVerified, false);
    assert.throws(() => requireHardwareBackend(evidence), /Hardware replay/);
    if (requested === 'hardware') assert.throws(() => requireRequestedGpuBackend(evidence), /Hardware replay/);
    else assert.doesNotThrow(() => requireRequestedGpuBackend(evidence));
  }
});

test('Apple virtual Metal requires both specific renderer identities and accelerated Chromium features', async () => {
  const verify = async (canvas, processName, features = {}, beforeEntry = false) => {
    const evidence = await inspect(canvas, features, processName, beforeEntry, 'apple-virtual-metal');
    assert.equal(evidence.appleVirtualMetalVerified, false);
    assert.throws(() => requireRequestedGpuBackend(evidence), /Apple virtual Metal replay/);
  };
  const otherNames = ['SwiftShader', 'Apple M3 Pro', 'WebKit WebGL', null,
    'ANGLE (Apple, Apple Paravirtual device, Unspecified Version)',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Vulkan)',
    'ANGLE (Google, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)'];
  for (const name of otherNames) {
    await verify(virtualCanvas, name);
    await verify(name, virtualProcess);
  }
  for (const features of [{ webgl: null }, { webgl: 'disabled_off' }, { webgl2: 'unavailable_software' },
    { gpu_compositing: 'disabled_software' }]) await verify(virtualCanvas, virtualProcess, features);
  await verify(virtualCanvas, virtualProcess, {}, true);
  assert.throws(() => checkGpuStartup({ requested: 'apple-virtual-metal', chromium: { webgl2: 'disabled_off' } }),
    /Apple virtual Metal replay cannot start/);
  assert.doesNotThrow(() => requireRequestedGpuBackend({ requested: 'swiftshader' }));
});
