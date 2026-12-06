import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gpuLaunchOptions, inspectGpuBackend } from './harbor-gpu-backend.mjs';
import { summarizePresentReplay } from './harbor-present-summary.mjs';

const digest = /^[a-f0-9]{64}$/;

function virtualRenderer(name) {
  return /virtual|paravirt|virtio|virgl|svga|vmware|parallels|hyper-v/i.test(name);
}

export function identifiedHardware(gpu, displays = []) {
  if (gpu?.hardwareVerified !== true || displays.some(virtualRenderer)) return false;
  return [gpu.gameplay?.renderer, gpu.chromium?.glRenderer].every(name => {
    if (!name || virtualRenderer(name)) return false;
    // Apple GPU alone is insufficient to distinguish a device from a masked guest.
    return !/\bapple\b/i.test(name) || /\bapple\s+[am]\d+\b|\bradeon\b|\bgeforce\b|\biris\b/i.test(name);
  });
}

function displayModels() {
  if (process.platform !== 'darwin') return [];
  const json = execFileSync('system_profiler', ['SPDisplaysDataType', '-json'], { encoding: 'utf8', timeout: 30000 });
  // Only publish model names. The rest of the system profile stays on the host.
  return JSON.parse(json).SPDisplaysDataType.map(display => display.sppci_model ?? display._name).filter(Boolean);
}

async function probe(modulePath, binary, receipt) {
  const { chromium } = await import(pathToFileURL(modulePath));
  const gpu = gpuLaunchOptions('hardware');
  const browser = await chromium.launch({ executablePath: binary, headless: true, ignoreDefaultArgs: gpu.ignoreDefaultArgs,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-automation', ...gpu.args] });
  try {
    receipt.chromium = browser.version();
    receipt.displayModels = displayModels();
    const page = await browser.newPage();
    // This blank page implements the same canvas accessor as the real fixture.
    // It is only a capability check. A fresh browser will qualify the actual game.
    await page.evaluate(() => {
      const canvas = document.body.appendChild(document.createElement('canvas'));
      const gl = canvas.getContext('webgl2');
      if (gl) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.finish(); }
      window.audit = { gameplayWebGLContext: () => gl };
    });
    const evidence = await inspectGpuBackend(browser, page, 'hardware');
    if (evidence.chromiumError || evidence.gameplayError) throw Error(evidence.chromiumError || evidence.gameplayError);
    receipt.probeCanvas = evidence.gameplay;
    receipt.probeRendererKind = evidence.rendererKind;
    receipt.gpuProcess = evidence.chromium;
    receipt.status = identifiedHardware(evidence, receipt.displayModels) ? 'hardware-candidate' : 'unqualified';
  } finally { await browser.close(); }
}

async function optionalJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export function assessHardwareReplay(report, touch, candidate, head) {
  const run = summarizePresentReplay(report, touch);
  const gpu = report?.environment?.gpu;
  const fixture = run.fixture, viewport = run.viewport, analysis = run.analysis;
  const checks = {
    candidate: candidate?.status === 'hardware-candidate' && candidate.head === head,
    browser: run.chromium != null && run.chromium === candidate?.chromium && run.driverTracing === false,
    gameGpu: gpu?.requested === 'hardware' && identifiedHardware(gpu, candidate?.displayModels),
    source: Boolean(run.head === head && fixture.production === head && digest.test(fixture.sources) && digest.test(fixture.bundle)),
    assets: fixture.roads.length === 6 && [fixture.vehicle, fixture.driver, ...fixture.roads.map(road => road.sha256)].every(id => digest.test(id)),
    viewport: fixture.dpr === 0.5 && fixture.assetDelayMs === 1800 && viewport?.cssWidth === 844 && viewport.cssHeight === 390 &&
      viewport.viewportWidth === 844 && viewport.viewportHeight === 390 && viewport.bufferWidth === 422 && viewport.bufferHeight === 195,
    complete: run.complete && run.crashed === false && run.recoveryStatus === 'captured',
    capture: run.capture?.complete === true && run.capture.eventCount > 0 && run.capture.dataLossOccurred === false && digest.test(run.capture.sha256),
    needles: run.needleVisibility.length === 8 && run.needleVisibility.every(visible => visible === true),
    cockpit: run.cockpit?.status === 'matched-first-qualifying-render' && Number.isFinite(run.cockpit.snapshotToPresentationMs),
    swap: analysis?.status === 'matched-swap' && analysis.frameId != null && analysis.frameId === run.cockpit?.firstFrameId &&
      analysis.render === run.cockpit?.firstRender && Number.isFinite(analysis.snapshotToFeedbackMs),
  };
  return { status: Object.values(checks).every(Boolean) ? 'qualified-hosted-hardware-replay' : 'unqualified-replay',
    checks, gameplay: gpu?.gameplay ?? null, gpuProcess: gpu?.chromium ?? null, run };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, target, head, first, second] = process.argv.slice(2);
  assert.match(head, /^[a-f0-9]{40}$/);
  let receipt = { head, platform: process.platform, arch: process.arch, status: 'probe-error' };
  try {
    if (mode === 'probe') await probe(first, second, receipt);
    else if (mode === 'replay') {
      receipt.status = 'replay-error';
      receipt = { ...receipt, ...assessHardwareReplay(await optionalJson(join(first, 'report.json')),
        await optionalJson(join(first, 'touch-orbit.json')), await optionalJson(second), head) };
      if (receipt.status === 'unqualified-replay') process.exitCode = 1;
    } else throw Error('Expected probe or replay.');
  } catch (error) { receipt.error = error.message.split('\n')[0]; process.exitCode = 1; }
  await writeFile(target, JSON.stringify(receipt, null, 2) + '\n');
  console.log(receipt.status);
}
