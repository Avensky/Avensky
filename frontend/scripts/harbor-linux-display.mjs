import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';
import { summarizePresentReplay, verifyPresentReplay } from './harbor-present-summary.mjs';

const modes = ['headless', 'x11', 'software'];
const arms = ['headless-1', 'x11-1', 'software-1', 'software-2', 'x11-2', 'headless-2'];
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
const duration = value => Number.isFinite(value) && value >= 0 ? value : null;
const swift = value => typeof value === 'string' && /\bSwiftShader\b/i.test(value);
const same = isDeepStrictEqual;
const dimensions = area => positive(area?.width) && positive(area?.height);

function verifiedPresentation(recovery) {
  const first = recovery?.frames?.[0], endpoint = recovery?.seatMirrorAndNeedleDom;
  const p = first?.presentation, pipe = first?.pipeline, source = pipe?.originatingMainFrame;
  // The HUD observer's matched flag also checks uniqueness against the previous wreck.
  if (!first?.matched || !first.seat || !first.mirror || !first.originalNeedles ||
      !Number.isSafeInteger(first.render) || first.render !== endpoint?.firstRender ||
      endpoint.status !== 'matched-first-qualifying-render' || typeof p?.frameId !== 'string' || !p.frameId ||
      p.frameId !== endpoint.firstFrameId || p.status !== 'matched-browser-frame' ||
      first.marker !== 'orbit:confirmed-respawn:frame:' + first.render || p.firstChangedFrameMark !== first.marker ||
      p.firstMoveMark !== 'orbit:confirmed-respawn:snapshot' || duration(p.moveToBrowserPresentationMs) == null ||
      endpoint.snapshotToPresentationMs !== p.moveToBrowserPresentationMs || duration(p.moveToRenderMarkMs) == null ||
      p.moveToRenderMarkMs > p.moveToBrowserPresentationMs || pipe?.frameId !== p.frameId ||
      pipe.status !== 'matched-pipeline' || pipe.complete !== true || pipe.animationFramesSharingFeedback !== 1 ||
      source?.status !== 'matched-originating-main-frame' || !Number.isSafeInteger(source.sourceFrameNumber) ||
      !recovery.frames.every((f, i) => f.render === first.render + i) ||
      recovery.frames.some((f, i) => i && (f.presentation?.frameId === p.frameId ||
        f.pipeline?.originatingMainFrame?.sourceFrameNumber === source.sourceFrameNumber))) return null;
  return { frameId: p.frameId, sourceFrame: source.sourceFrameNumber, render: first.render,
    receiptToFeedbackMs: p.moveToBrowserPresentationMs, receiptToRenderMs: p.moveToRenderMarkMs,
    renderToFeedbackMs: duration(pipe.renderToFeedbackMs) };
}

function displayChecks(display, mode) {
  const x11 = display?.x11Window;
  return {
    fullLinuxChromium: display?.platform === 'linux' && ['chrome', 'chromium'].includes(display.executableName) &&
      digest(display.executableSha256),
    launchMode: modes.includes(mode) && display?.mode === mode && display.headless === (mode !== 'x11') &&
      display.ozonePlatform === (mode === 'x11' ? 'x11' : 'headless') &&
      display.softwareCompositor === (mode === 'software') && display.driverTracing === true,
    mappedX11: mode !== 'x11' || (x11?.mapped === true && x11.pidMatched === true && x11.titleMatched === true && dimensions(x11)),
    surface: dimensions(display?.screen) && display.screen.devicePixelRatio === 1 && dimensions(display.window) &&
      display.window.state === 'normal' && display.page?.width === 844 && display.page.height === 390 && display.page.visible === true,
  };
}

function readbackEvidence(post) {
  const read = post?.readback;
  const unresolved = reason => ({ status: 'unresolved', reason, count: null, wallToFinishMs: null, threadCpuToFinishMs: null });
  if (post?.status !== 'matched-present' || !positive(post.observedDriverCallsOnGpuThread))
    return unresolved(post?.reason ?? 'No matched GPU swap with service-call coverage.');
  if (!read || read.incompleteEventsOnThread !== 0 || read.ambiguousOwnership !== 0 ||
      read.toFinish?.overlappingSpans !== false || read.toFeedback?.overlappingSpans !== false)
    return unresolved('Missing or ambiguous native readback coverage.');
  const count = read.callsInSwapOverlappingWindow;
  if (count === 0 && read.status === 'no-observed-readback-in-swap') {
    if (duration(post.postToFinishMs) == null || post.postToFinishInsideSwapMs !== post.postToFinishMs ||
        read.outsideSwapOverlappingWindow !== 0)
      return unresolved('The wrapper does not cover the full post-to-finish window, or another read overlaps.');
    return { status: 'absent-in-matched-swap', count, wallToFinishMs: null, threadCpuToFinishMs: null };
  }
  if (!positive(count) || read.status !== 'observed-readback-in-swap' || duration(read.toFinish.observedWallMs) == null)
    return unresolved(read.status);
  return { status: 'observed-in-matched-swap', count, wallToFinishMs: read.toFinish.observedWallMs,
    threadCpuToFinishMs: duration(read.toFinish.threadCpuMs) };
}

function emptyCanvasEvidence(ref, gameFrame) {
  if (!ref) return null;
  const frame = typeof ref.frameId === 'string' && ref.frameId.length > 0 && ref.frameId !== gameFrame?.frameId &&
    Number.isSafeInteger(ref.sourceFrame) && ref.sourceFrame >= 0;
  const matched = frame && ref.status === 'matched-swap';
  const exactRead = matched && ref.readbackStatus === 'observed-readback-in-swap' && positive(ref.driverCallsOnGpuThread) &&
    ref.readback?.name === 'TraceGLAPI::glReadPixels';
  return { status: ref.status, reason: ref.reason ?? null, frameId: frame ? ref.frameId : null,
    sourceFrame: frame ? ref.sourceFrame : null, renderToFeedbackMs: frame ? duration(ref.renderToFeedbackMs) : null,
    postToFinishMs: matched ? duration(ref.postToFinishMs) : null, readbackStatus: ref.readbackStatus ?? null,
    longestReadWallMs: exactRead ? duration(ref.readback.wallMs) : null,
    longestReadThreadCpuMs: exactRead ? duration(ref.readback.threadCpuMs) : null };
}

export function linuxDisplayReceipt(report, touch, head, mode) {
  const run = summarizePresentReplay(report, touch), environment = report?.environment, gpu = environment?.gpu;
  const display = environment?.linuxDisplay ?? null, process = gpu?.chromium;
  const audit = report?.deathAudit, settings = audit?.settings, frame = verifiedPresentation(audit?.originalHudRespawn);
  const analysis = run.analysis, post = analysis?.postSubmit, processes = touch?.inputControls?.processes;
  const sameFrame = Boolean(frame && analysis?.frameId === frame.frameId && analysis.render === frame.render &&
    analysis.sourceFrame === frame.sourceFrame && analysis.snapshotToFeedbackMs === frame.receiptToFeedbackMs);
  const nativeSwap = sameFrame && analysis?.status === 'matched-swap';
  // When software compositing supplies no GPU swap, the HUD observer can still
  // independently verify the first draw's unique animation and compositor feedback.
  const independent = mode === 'software' && analysis?.status === 'unresolved-swap' && frame != null &&
    ['frameId', 'sourceFrame', 'render', 'snapshotToFeedbackMs'].every(key => analysis[key] == null);
  let verificationError = null;
  try { verifyPresentReplay(run, head, true); }
  catch (error) { verificationError = error.message.split('\n')[0]; }
  const h = run.harness;
  const checks = {
    fullReplay: verificationError === null, ...displayChecks(display, mode),
    source: /^[a-f0-9]{40}$/.test(head) && environment?.buildHead === head && digest(h.compiledObserver) &&
      h.compiledObserver === h.replayObserver && digest(h.buildRunner) && h.buildRunner === h.replayRunner &&
      digest(report?.source?.linuxDisplayObserver?.sha256),
    swiftshader: gpu?.requested === 'swiftshader' && gpu.rendererKind === 'software' && swift(gpu.gameplay?.renderer) &&
      process?.rendererKind === 'software' && swift(process.glRenderer),
    compositor: mode === 'software' ? ['disabled_software', 'unavailable_software'].includes(process?.gpuCompositing) :
      /^enabled(?:_force)?(?:_on)?$/.test(process?.gpuCompositing),
    workload: ['coldFirstRecoveryOnly', 'touchOrbit', 'inputLatency', 'multiprocess', 'originalHudRespawn',
      'respawnSwapTrace', 'respawnGlCalls', 'framePipelineOnly'].every(k => settings?.[k] === true) &&
      ['synchronousGpu', 'screenshots'].every(k => settings?.[k] === false) && processes?.mode === 'standard-multiprocess' &&
      processes.separateGpu === true && processes.separateRenderer === true,
    eightNeedles: run.needleVisibility.length === 8 && run.needleVisibility.every(visible => visible === true),
    firstPresentedCockpit: Boolean(frame && (sameFrame || independent)),
  };
  const qualified = Object.values(checks).every(Boolean);
  const nativePost = nativeSwap && post?.status === 'matched-present' ? post : null;
  const readback = readbackEvidence(nativePost);
  return { status: qualified ? (nativeSwap ? 'qualified-native-swap' : 'qualified-presentation') : 'unqualified',
    head, mode, checks, verificationError, display, gpu: gpu ? { gameplay: gpu.gameplay, chromium: process } : null,
    chromium: run.chromium, fixture: run.fixture, viewport: run.viewport, harness: run.harness,
    observer: report?.source?.linuxDisplayObserver?.sha256 ?? null, settings: settings ?? null, capture: run.capture,
    firstFrame: frame, needleVisibility: run.needleVisibility, emptyCanvas: emptyCanvasEvidence(analysis?.emptyCanvas, frame),
    native: { status: nativeSwap ? 'matched-swap' : 'unresolved', reason: nativeSwap ? null : analysis?.reason ?? null,
      postStatus: nativePost?.status ?? null, driverCallsOnGpuThread: nativePost?.observedDriverCallsOnGpuThread ?? null,
      readback, readbackSize: null },
    timings: { receiptToFeedbackMs: frame?.receiptToFeedbackMs ?? null, receiptToRenderMs: frame?.receiptToRenderMs ?? null,
      renderToFeedbackMs: frame?.renderToFeedbackMs ?? null, swapQueueMs: nativeSwap ? duration(analysis.swapQueueMs) : null,
      postToFinishMs: duration(nativePost?.postToFinishMs), postToFeedbackMs: duration(nativePost?.postToFeedbackMs),
      readbackWallToFinishMs: readback.wallToFinishMs, readbackThreadCpuToFinishMs: readback.threadCpuToFinishMs } };
}

function sharedInputs(r) {
  return { head: r.head, chromium: r.chromium, executableName: r.display?.executableName, executableSha256: r.display?.executableSha256,
    fixture: r.fixture, viewport: r.viewport, harness: r.harness, observer: r.observer, settings: r.settings,
    gameplay: r.gpu?.gameplay, gpuRenderer: r.gpu?.chromium?.glRenderer, page: r.display?.page,
    devicePixelRatio: r.display?.screen?.devicePixelRatio };
}

function geometry(r) {
  return { screen: r.display.screen, window: r.display.window, mappedX11Window: r.display.x11Window,
    page: r.display.page, gameCanvas: r.viewport };
}

function comparePair(runs, mode, i, qualified) {
  const control = runs['headless-' + i], alternative = runs[mode + '-' + i];
  const deltaMs = {};
  for (const key of Object.keys(control?.timings ?? {})) {
    const c = control.timings[key], a = alternative?.timings?.[key];
    deltaMs[key] = qualified && Number.isFinite(a) && Number.isFinite(c) ? Number((a - c).toFixed(3)) : null;
  }
  return { emptyCanvas: { control: control?.emptyCanvas ?? null, alternative: alternative?.emptyCanvas ?? null },
    control: control?.timings ?? null, alternative: alternative?.timings ?? null, alternativeMinusHeadlessMs: deltaMs,
    readback: [control?.native?.readback.status ?? null, alternative?.native?.readback.status ?? null] };
}

// A complete experiment can reject the optional compositor for losing a later HUD frame.
// The individual replay remains unqualified and cannot supply a paired speed difference.
function laterSoftwareNeedleLoss(r) {
  const required = ['fullReplay', 'fullLinuxChromium', 'launchMode', 'mappedX11', 'surface', 'source',
    'swiftshader', 'compositor', 'workload', 'firstPresentedCockpit'];
  const f = r?.firstFrame, needles = r?.needleVisibility;
  if (r?.mode !== 'software' || r.status !== 'unqualified' || r.checks?.eightNeedles !== false ||
      !required.every(key => r.checks[key] === true) || Object.entries(r.checks).some(([k, v]) => k !== 'eightNeedles' && v !== true) ||
      !digest(r.capture?.sha256) || r.capture.complete !== true || r.capture.dataLossOccurred !== false ||
      !positive(r.capture.eventCount) || !positive(r.capture.bytes) ||
      !f?.frameId || !Number.isSafeInteger(f.sourceFrame) || !Number.isSafeInteger(f.render) ||
      duration(f.receiptToFeedbackMs) === null || duration(f.receiptToRenderMs) === null ||
      !Array.isArray(needles) || needles.length !== 8 || needles[0] !== true || !needles.every(v => typeof v === 'boolean')) return null;
  const missingOnRenders = needles.flatMap((visible, i) => visible ? [] : [f.render + i]);
  return missingOnRenders.length ? { firstCorrectRender: f.render, missingOnRenders } : null;
}

export function compareLinuxDisplays(runs, head, includeSoftware = true) {
  const selectedArms = includeSoftware ? arms : arms.filter(arm => !arm.startsWith('software-'));
  const comparedModes = includeSoftware ? ['x11', 'software'] : ['x11'];
  const control = runs['headless-1'], errors = [], invalid = new Set(), traces = new Map(), rejectedSoftware = {};
  const reject = (arm, reason) => { invalid.add(arm); errors.push(arm + ': ' + reason); };
  for (const arm of selectedArms) {
    const r = runs[arm], mode = arm.split('-')[0];
    const hudLoss = mode === 'software' ? laterSoftwareNeedleLoss(r) : null;
    const qualified = ['qualified-native-swap', 'qualified-presentation'].includes(r?.status) &&
      r.checks?.firstPresentedCockpit === true && r.checks.eightNeedles === true && Object.values(r.checks).every(v => v === true);
    if (r?.head !== head || r?.mode !== mode || (!qualified && !hudLoss)) {
      reject(arm, 'missing or unqualified replay'); continue;
    }
    if (hudLoss) {
      invalid.add(arm);
      rejectedSoftware[arm] = hudLoss;
    }
    const trace = r.capture?.sha256;
    if (!digest(trace)) reject(arm, 'missing capture digest');
    else if (traces.has(trace)) {
      reject(arm, 'repeated capture from ' + traces.get(trace));
      reject(traces.get(trace), 'capture reused in ' + arm);
    } else traces.set(trace, arm);
    if (control && !same(sharedInputs(r), sharedInputs(control))) reject(arm, 'shared browser, workload, game or viewport differs');
    if (mode === 'software' && control && (!same(r.display?.window, control.display?.window) || !same(r.display?.screen, control.display?.screen)))
      reject(arm, 'software compositor changed the headless window or screen');
  }
  const comparisons = {};
  for (const mode of comparedModes) {
    const comparable = ![mode + '-1', mode + '-2', 'headless-1', 'headless-2'].some(arm => invalid.has(arm));
    const pairs = [1, 2].map(i => comparePair(runs, mode, i, comparable));
    let readbackComparison = 'unresolved';
    if (comparable && pairs.every(p => p.readback.every(status =>
      ['observed-in-matched-swap', 'absent-in-matched-swap'].includes(status)))) {
      readbackComparison = pairs.every(p => p.readback[0] === 'observed-in-matched-swap' && p.readback[1] === 'absent-in-matched-swap')
        ? 'observed-only-in-both-headless-controls' : 'see-paired-observations';
    }
    comparisons[mode] = { comparable, pairs, readbackComparison };
  }
  const status = errors.length ? 'incomplete-comparison' : Object.keys(rejectedSoftware).length
    ? 'rejected-software-configuration' : 'qualified-comparison';
  return { status, head, arms: selectedArms, errors, rejectedSoftware, comparisons,
    surfaces: Object.fromEntries(selectedArms.map(arm => [arm, runs[arm]?.display ? geometry(runs[arm]) : null])),
    scope: 'Matched content viewport and game drawing buffer. Browser outer bounds can differ by display mode. Native glReadPixels arguments and output dimensions are unavailable.' };
}

async function optionalJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, root, arg, head, mode] = process.argv.slice(2);
  let receipt, target;
  if (action === 'receipt') {
    target = arg;
    const [report, touch] = await Promise.all(['report.json', 'touch-orbit.json'].map(file => optionalJson(join(root, file))));
    receipt = linuxDisplayReceipt(report, touch, head, mode);
  } else if (action === 'compare' || action === 'compare-controls') {
    target = join(root, 'comparison.json');
    const entries = await Promise.all(arms.map(async arm => [arm, await optionalJson(join(root, arm + '.json'))]));
    receipt = compareLinuxDisplays(Object.fromEntries(entries), arg, action === 'compare');
  } else throw Error('Expected receipt or compare');
  await writeFile(target, JSON.stringify(receipt, null, 2) + '\n');
  console.log(receipt.status);
  if (action === 'compare' && receipt.status === 'rejected-software-configuration') {
    console.log(JSON.stringify(receipt.rejectedSoftware));
  } else if (!receipt.status.startsWith('qualified-')) {
    console.error(receipt.errors ?? Object.keys(receipt.checks).filter(key => !receipt.checks[key]));
    process.exitCode = action === 'receipt' && laterSoftwareNeedleLoss(receipt) ? 2 : 1;
  }
}
