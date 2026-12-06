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

export function classifyHostedGpu(evidence, displays = []) {
  if (identifiedHardware(evidence, displays)) return { backend: 'hardware', status: 'hardware-candidate' };
  if (evidence?.appleVirtualMetalVerified === true && evidence.hardwareVerified === false &&
      evidence.rendererKind === 'apple-virtual-metal' && evidence.chromium?.rendererKind === 'apple-virtual-metal')
    return { backend: 'apple-virtual-metal', status: 'virtual-metal-candidate' };
  return { backend: null, status: 'unqualified' };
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
    Object.assign(receipt, classifyHostedGpu(evidence, receipt.displayModels));
  } finally { await browser.close(); }
}

async function optionalJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export function assessHardwareReplay(report, touch, candidate, head, expectedGame = head, requireMatchingHarness = false) {
  const run = summarizePresentReplay(report, touch);
  const gpu = report?.environment?.gpu;
  const fixture = run.fixture, viewport = run.viewport, analysis = run.analysis;
  const measured = classifyHostedGpu(gpu, candidate?.displayModels);
  // Physical preflight receipts written before virtual Metal was supported have no backend field.
  const requested = candidate?.backend ?? (candidate?.status === 'hardware-candidate' ? 'hardware' : null);
  const checks = {
    candidate: Boolean(measured.backend && requested === measured.backend && candidate?.status === measured.status && candidate.head === head),
    browser: run.chromium != null && run.chromium === candidate?.chromium && run.driverTracing === false,
    gameGpu: Boolean(measured.backend && gpu?.requested === measured.backend &&
      gpu.gameplay?.renderer === candidate?.probeCanvas?.renderer && gpu.chromium?.glRenderer === candidate?.gpuProcess?.glRenderer),
    source: Boolean(run.head === head && report?.environment?.buildHead === expectedGame && fixture.production === expectedGame && digest.test(fixture.sources) && digest.test(fixture.bundle)),
    assets: fixture.roads.length === 6 && [fixture.vehicle, fixture.driver, ...fixture.roads.map(road => road.sha256)].every(id => digest.test(id)),
    viewport: fixture.dpr === 0.5 && fixture.assetDelayMs === 1800 && viewport?.cssWidth === 844 && viewport.cssHeight === 390 &&
      viewport.viewportWidth === 844 && viewport.viewportHeight === 390 && viewport.bufferWidth === 422 && viewport.bufferHeight === 195,
    complete: run.complete && run.crashed === false && run.recoveryStatus === 'captured',
    capture: run.capture?.complete === true && run.capture.eventCount > 0 && run.capture.dataLossOccurred === false && digest.test(run.capture.sha256),
    needles: run.needleVisibility.length === 8 && run.needleVisibility.every(visible => visible === true),
    cockpit: run.cockpit?.status === 'matched-first-qualifying-render' && Number.isFinite(run.cockpit.snapshotToPresentationMs),
  };
  if (requireMatchingHarness) {
    const h = run.harness;
    checks.harness = digest.test(h.compiledObserver) && h.compiledObserver === h.replayObserver &&
      digest.test(h.buildRunner) && h.buildRunner === h.replayRunner;
  }
  const sameFrame = analysis?.frameId != null && analysis.frameId === run.cockpit?.firstFrameId &&
    analysis.render === run.cockpit?.firstRender && Number.isFinite(analysis.snapshotToFeedbackMs);
  const swap = analysis?.status === 'matched-swap' && sameFrame;
  const gameFrame = report?.deathAudit?.originalHudRespawn?.frames?.find(f => f.render === analysis?.render);
  // analyzeRespawnSwapTrace emits frame identity on unresolved-swap only after matching
  // the lossless trace's unique presentation and originating compositor frame to the game.
  const presentationOnly = measured.backend === 'apple-virtual-metal' && analysis?.status === 'unresolved-swap' &&
    sameFrame && Number.isSafeInteger(analysis.sourceFrame) && analysis.sourceFrame === gameFrame?.pipeline?.originatingMainFrame?.sourceFrameNumber &&
    Number.isSafeInteger(analysis.render) && analysis.snapshotToFeedbackMs === run.cockpit.snapshotToPresentationMs;
  let status = 'unqualified-replay';
  if (Object.values(checks).every(Boolean)) {
    if (swap) status = measured.backend === 'apple-virtual-metal' ? 'qualified-hosted-virtual-metal-replay' : 'qualified-hosted-hardware-replay';
    else if (presentationOnly) status = 'qualified-hosted-virtual-metal-presentation';
  }
  return { status, backend: measured.backend, gameCommit: report?.environment?.buildHead ?? null, checks: { ...checks, swap }, gameplay: gpu?.gameplay ?? null, gpuProcess: gpu?.chromium ?? null, run };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, target, head, first, second, expectedGame = head, arm] = process.argv.slice(2);
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.match(expectedGame, /^[a-f0-9]{40}$/);
  let receipt = { head, platform: process.platform, arch: process.arch, status: 'probe-error' };
  try {
    if (mode === 'probe') await probe(first, second, receipt);
    else if (mode === 'replay') {
      receipt.status = 'replay-error';
      receipt = { ...receipt, ...assessHardwareReplay(await optionalJson(join(first, 'report.json')),
        await optionalJson(join(first, 'touch-orbit.json')), await optionalJson(second), head, expectedGame, Boolean(arm)) };
      if (receipt.status === 'unqualified-replay') process.exitCode = 1;
    } else throw Error('Expected probe or replay.');
  } catch (error) { receipt.error = error.message.split('\n')[0]; process.exitCode = 1; }
  await writeFile(target, JSON.stringify(receipt, null, 2) + '\n');
  if (arm) {
    const run = receipt.run, native = run?.analysis?.firstDraw;
    console.log('\n###', arm, '\n');
    console.log(receipt.status);
    console.log('\nCockpit feedback (ms):', run?.cockpit?.snapshotToPresentationMs ?? 'unresolved');
    console.log('\nPacket to first correct main scene (ms):', run?.preRender?.intervalsMs?.receiptToMainScene ?? 'unresolved');
    console.log('\nNative first-draw analysis:', native?.status ?? 'unavailable');
    console.log('\nRenderer-thread style or layout in that interval (ms):', native?.styleOrLayout?.wallMs ?? 'unresolved');
    console.log('\nLargest style update has a verified gear-gate read:', native?.longestStyle?.compiledSite?.gearGateRead ?? 'unresolved');
  } else console.log(receipt.status);
}
