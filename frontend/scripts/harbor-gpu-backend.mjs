export function gpuBackendFromArgs(args) {
  const options = args.filter(arg => arg === '--gpu-backend' || arg.startsWith('--gpu-backend='));
  if (!options.length) return 'swiftshader';
  const value = args[args.indexOf('--gpu-backend') + 1];
  if (options.length !== 1 || options[0] !== '--gpu-backend' || !['swiftshader', 'hardware', 'apple-virtual-metal'].includes(value))
    throw Error('Supply --gpu-backend exactly once with swiftshader, hardware, or apple-virtual-metal.');
  return value;
}

export function gpuLaunchOptions(backend) {
  if (backend === 'hardware' || backend === 'apple-virtual-metal')
    return { args: ['--enable-gpu'], ignoreDefaultArgs: ['--enable-unsafe-swiftshader'] };
  return { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
}

// This runs in the fixture page. Reading the existing main renderer avoids a
// new WebGL context or an adapter from a different canvas. Older pinned
// fixtures lack this accessor and can still run the default software replay.
export function readGameplayRenderer() {
  const gl = window.audit?.gameplayWebGLContext?.();
  if (!gl || gl.isContextLost()) return { vendor: null, renderer: null };
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? { vendor: gl.getParameter(info.UNMASKED_VENDOR_WEBGL), renderer: gl.getParameter(info.UNMASKED_RENDERER_WEBGL) }
    : { vendor: null, renderer: null };
}

function rendererKind(name) {
  if (typeof name !== 'string' || !name.trim()) return 'unknown';
  if (/swiftshader|llvmpipe|softpipe|lavapipe|swrast|software (?:rasterizer|renderer|adapter)|basic render driver|\bwarp\b|gdi generic/i.test(name))
    return 'software';
  // The canvas masks the OS version; the GPU process may include its version and build.
  if (/^ANGLE \(Apple, ANGLE Metal Renderer: Apple Paravirtual device, (?:Unspecified Version|Version \d+(?:\.\d+)*(?: \(Build [A-Za-z0-9]+\))?)\)$/i.test(name.trim()))
    return 'apple-virtual-metal';
  if (/virtio|virgl|svga3d|vmware|virtualbox|parallels/i.test(name)) return 'unknown';
  // ANGLE can expose a known vendor while withholding the device name.
  const device = name.replace(/^ANGLE\s*\([^,]+,\s*/i, '');
  if (/\b(?:radeon|geforce|quadro|adreno|mali|immortalis|powervr|videocore|v3d|tegra|vivante|iris)\b|intel.*(?:graphics|\barc\b|\bxe\b)|nvidia\s+[a-z]*\d+|apple (?:gpu|[am]\d+)/i.test(device))
    return 'hardware';
  return 'unknown';
}

export async function inspectGpuBackend(browser, page, requested) {
  const result = { requested, gameplay: null, rendererKind: 'unknown', chromium: null, hardwareVerified: false, appleVirtualMetalVerified: false };
  if (page) {
    try {
      result.gameplay = await page.evaluate(readGameplayRenderer);
      result.rendererKind = rendererKind(result.gameplay?.renderer);
    } catch (error) { result.gameplayError = error.message; }
  }
  let session;
  try {
    session = await browser.newBrowserCDPSession();
    const { gpu } = await session.send('SystemInfo.getInfo');
    const glRenderer = gpu.auxAttributes?.glRenderer ?? null;
    result.chromium = { glRenderer, rendererKind: rendererKind(glRenderer),
      gpuCompositing: gpu.featureStatus?.gpu_compositing ?? null, webgl: gpu.featureStatus?.webgl ?? null,
      webgl2: gpu.featureStatus?.webgl2 ?? null };
  } catch (error) {
    result.chromiumError = error.message;
  } finally {
    if (session) {
      try { await session.detach(); }
      catch (error) { result.chromiumDetachError = error.message; }
    }
  }
  const accelerated = value => /^enabled(?:_force)?(?:_on)?$/.test(value);
  const info = result.chromium;
  const featuresAccelerated = Boolean(info && accelerated(info.gpuCompositing) &&
    accelerated(info.webgl) && (info.webgl2 == null || accelerated(info.webgl2)));
  result.hardwareVerified = result.rendererKind === 'hardware' && info?.rendererKind === 'hardware' && featuresAccelerated;
  result.appleVirtualMetalVerified = result.rendererKind === 'apple-virtual-metal' &&
    info?.rendererKind === 'apple-virtual-metal' && featuresAccelerated;
  return result;
}

export function requireHardwareBackend(evidence) {
  if (!evidence.hardwareVerified)
    throw Error('Hardware replay requires identifiable hardware renderers for the gameplay canvas and Chromium, with accelerated WebGL and compositing. ' +
      JSON.stringify(evidence));
}

export function requireRequestedGpuBackend(evidence) {
  if (evidence.requested === 'hardware') requireHardwareBackend(evidence);
  if (evidence.requested === 'apple-virtual-metal' && !evidence.appleVirtualMetalVerified)
    throw Error('Apple virtual Metal replay requires the Apple paravirtual Metal renderer on the gameplay canvas and Chromium, ' +
      'with accelerated WebGL and compositing. ' + JSON.stringify(evidence));
}

export function checkGpuStartup(evidence) {
  if (evidence.requested !== 'hardware' && evidence.requested !== 'apple-virtual-metal') return;
  for (const feature of ['webgl', 'webgl2']) {
    const status = evidence.chromium?.[feature];
    if (/^(?:disabled|unavailable)(?:_|$)/.test(status))
      throw Error(`${evidence.requested === 'hardware' ? 'Hardware' : 'Apple virtual Metal'} replay cannot start because Chromium reports ${feature}=${status}. ` +
        'Use a Chromium host with GPU-accelerated WebGL 2, or select --gpu-backend swiftshader for a software replay.');
  }
}
