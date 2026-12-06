import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';

const windshieldFile = 'frontend/src/effects/DriverWindshield.tsx';
const forwardFile = 'frontend/src/world/forwardBoxDraw.ts';
const productFiles = new Map([
  ['passive-hud', ['frontend/src/ui/DrivingHUD.tsx', 'frontend/src/ui/drivingHud.css']],
  ['windshield', [windshieldFile]],
  ['forward-boxes', [forwardFile, 'frontend/src/world/rearBoxDraw.ts', 'frontend/src/worldBuilder/scene/LayoutMeshes.tsx']],
]);
const roadUrls = ['Road_Narrow_Oneway', 'Road_Wide_Twoway'].flatMap(name =>
  [0, 1, 2].map(lod => `/models/roads/${name}/${name}_LOD${lod}.glb`));
const arms = ['baseline-1', 'candidate-1', 'candidate-2', 'baseline-2'];
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function fixedInputs(r) {
  const { production, bundle, sources, ...assets } = r.fixture;
  return { assets, chromium: r.chromium, display: r.display, viewport: r.viewport, gpu: r.gpu,
    harness: r.harness, observer: r.observer, settings: r.settings };
}

export function compareWindshieldBuilds(builds, refs, runs) {
  return compareProductBuilds(builds, refs, runs, 'windshield');
}

export function compareProductBuilds(builds, refs, runs, feature) {
  const files = productFiles.get(feature);
  if (!files) throw Error('Unknown comparison feature: ' + feature);
  const errors = [], traces = new Set(), changedInputs = [];
  const introducingForward = feature === 'forward-boxes' && builds.baseline?.inputs &&
    !Object.hasOwn(builds.baseline.inputs, forwardFile);
  for (const version of ['baseline', 'candidate']) {
    const build = builds[version];
    const required = introducingForward && version === 'baseline' ? files.filter(file => file !== forwardFile) : files;
    if (!/^[a-f0-9]{40}$/.test(refs[version]) || !digest(build?.sources) || !digest(build?.bundle) ||
        !required.every(file => digest(build?.inputs?.[file]))) errors.push(version + ': missing source or bundle verification');
  }
  if (refs.baseline === refs.candidate) errors.push('The two revisions are identical');
  if (builds.baseline?.inputs && builds.candidate?.inputs) {
    const a = builds.baseline.inputs, b = builds.candidate.inputs;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[key] !== b[key]) changedInputs.push(key);
    changedInputs.sort();
    const scopedChange = feature === 'forward-boxes' && !introducingForward
      ? changedInputs.length > 0 && changedInputs.every(file => files.includes(file))
      : same(changedInputs, files);
    if (!scopedChange || builds.baseline.bundle === builds.candidate.bundle)
      errors.push('Compiled input changes must match the selected game feature and produce a different bundle');
  }
  if (feature === 'passive-hud' && (!digest(builds.baseline?.css) || !digest(builds.candidate?.css) ||
      builds.baseline.css === builds.candidate.css || builds.baseline.passiveHudSelector !== false ||
      builds.candidate.passiveHudSelector !== true))
    errors.push('Both emitted runtime stylesheets must be verified and different');
  const control = runs['baseline-1'];
  for (const arm of arms) {
    const r = runs[arm], version = arm.split('-')[0], build = builds[version];
    if (r?.mode !== 'headless' || !['qualified-native-swap', 'qualified-presentation'].includes(r?.status) ||
        !r.checks?.firstPresentedCockpit || !Object.values(r.checks).every(value => value === true) ||
        r.head !== refs[version] || r.fixture?.production !== refs[version] || !build ||
        r.fixture.sources !== build.sources || r.fixture.bundle !== build.bundle) {
      errors.push(arm + ': missing or unqualified replay for this build'); continue;
    }
    if (feature !== 'windshield') {
      const roads = r.fixture.roads ?? [];
      const swift = value => typeof value === 'string' && /\bSwiftShader\b/i.test(value);
      const correctFrame = r.checks.fullReplay && r.checks.eightNeedles && r.checks.swiftshader && r.checks.compositor &&
        r.needleVisibility?.length === 8 && r.needleVisibility.every(value => value === true) &&
        r.firstFrame?.frameId && Number.isSafeInteger(r.firstFrame.sourceFrame) &&
        Number.isSafeInteger(r.firstFrame.render) && Number.isFinite(r.firstFrame.receiptToFeedbackMs) &&
        r.firstFrame.receiptToFeedbackMs === r.timings?.receiptToFeedbackMs;
      if (feature === 'passive-hud' && (r.status !== 'qualified-native-swap' ||
          r.native?.status !== 'matched-swap' || r.native?.postStatus !== 'matched-present' ||
          r.native?.readback?.status !== 'observed-in-matched-swap' || r.native.readback.count !== 1 ||
          !Number.isFinite(r.timings?.readbackWallToFinishMs) || !Number.isFinite(r.timings?.readbackThreadCpuToFinishMs)))
        errors.push(arm + ': missing uniquely owned native presentation readback');
      if (feature === 'passive-hud' && (r.recoveryFrames?.length !== 8 ||
          !r.recoveryFrames.every(f => f.seat === true && f.originalNeedles === true && typeof f.mirror === 'boolean') ||
          r.recoveryFrames[0].mirror !== true || r.recoveryFrames[0].matched !== true))
        errors.push(arm + ': missing per-render seat, center mirror, gauge or first-frame evidence');
      if (feature === 'passive-hud' && (!r.styleEvidence || !Number.isSafeInteger(r.styleEvidence.elementCount) ||
          r.styleEvidence.elementCount < 0 || !Number.isFinite(r.styleEvidence.styleAndLayoutMs)))
        errors.push(arm + ': missing native restore style and layout evidence');
      if (feature === 'passive-hud' && (r.wreckCadence?.status !== 'measured-wreck-cadence' ||
          r.wreckCadence.firstPresented !== true || !Number.isFinite(r.wreckCadence.impactToFirstPresentationMs) ||
          r.wreckCadence.submissions < 2 || r.wreckCadence.submissionGaps?.intervals !== r.wreckCadence.submissions - 1))
        errors.push(arm + ': missing first exterior presentation or consecutive wreck submissions');
      if (!correctFrame || !digest(r.display?.executableSha256) || !swift(r.gpu?.gameplay?.renderer) ||
          r.gpu?.chromium?.rendererKind !== 'software' || !swift(r.gpu.chromium.glRenderer))
        errors.push(arm + ': missing gameplay renderer or first displayed cockpit evidence');
      if (!same(roads.map(road => road.url).sort(), roadUrls) ||
          ![r.fixture.vehicle, r.fixture.driver, r.vehicleLods?.near, r.vehicleLods?.medium, ...roads.map(road => road.sha256)].every(digest) ||
          !same(r.vehicleLods, control?.vehicleLods))
        errors.push(arm + ': missing or different BRZ, LOD, driver or road assets');
    }
    const trace = r.capture?.sha256;
    if (!digest(trace) || traces.has(trace)) errors.push(arm + ': missing or reused trace');
    traces.add(trace);
    if (control?.fixture && !same(fixedInputs(r), fixedInputs(control))) errors.push(arm + ': shared runtime, assets or surface differs');
  }
  const qualified = errors.length === 0;
  const pairs = [1, 2].map(i => {
    const a = runs['baseline-' + i], b = runs['candidate-' + i], changeMs = {};
    for (const key of Object.keys(a?.timings ?? {})) {
      const before = a.timings[key], after = b?.timings?.[key];
      changeMs[key] = qualified && Number.isFinite(before) && Number.isFinite(after) ? Number((after - before).toFixed(3)) : null;
    }
    return { baseline: a?.timings ?? null, candidate: b?.timings ?? null, candidateMinusBaselineMs: changeMs,
      ...(feature === 'passive-hud' ? { wreck: { baseline: a?.wreckCadence ?? null, candidate: b?.wreckCadence ?? null },
        recoveryFrames: { baseline: a?.recoveryFrames ?? null, candidate: b?.recoveryFrames ?? null },
        style: { baseline: a?.styleEvidence ?? null, candidate: b?.styleEvidence ?? null },
        wreckPhases: { baseline: a?.wreckPhases ?? null, candidate: b?.wreckPhases ?? null } } : {}),
      readback: [a?.native?.readback?.status ?? null, b?.native?.readback?.status ?? null] };
  });
  return { status: qualified ? 'qualified-comparison' : 'incomplete-comparison', feature, refs, errors, changedInputs, pairs,
    compiledInputs: Object.fromEntries(files.map(file => [file, {
      baseline: builds.baseline?.inputs?.[file] ?? null, candidate: builds.candidate?.inputs?.[file] ?? null }])),
    ...(feature === 'passive-hud' ? { emittedRuntimeCss: { baseline:builds.baseline?.css??null, candidate:builds.candidate?.css??null } } : {}),
    ...(feature !== 'windshield' ? { vehicleLods: control?.vehicleLods ?? null } : {}) };
}

async function optional(path) {
  try { return await readFile(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, baseline, candidate, feature = 'windshield'] = process.argv.slice(2);
  const runs = {}, builds = {};
  for (const arm of arms) {
    const r = runs[arm] = JSON.parse(await optional(join(root, arm + '.json')));
    if (r && feature !== 'windshield') {
      const report = JSON.parse(await optional(join(root, 'runs', arm, 'report.json')));
      if (feature === 'passive-hud') {
        r.wreckPhases = report?.deathAudit?.summary?.filter(phase =>
          ['fatal-impact-destruction','defeat-mouse-orbit','defeat-touch-orbit','waiting-for-safe-spawn-1'].includes(phase.phase))
          .map(({ phase, frames, frameGapMs, renderDurationMs }) => ({ phase, frames, frameGapMs, renderDurationMs })) ?? null;
        const style = report?.deathAudit?.respawnSwapTrace?.analysis?.firstDraw;
        r.styleEvidence = style?.status === 'matched-first-draw' && style.frameId === r.firstFrame?.frameId ?
          { elementCount: style.longestStyle?.elementCount ?? null, addedToLayout:style.longestStyle?.topStack?.addedToLayout??null, longestStyleMs:style.longestStyle?.wallInWindowMs??null,
            styleAndLayoutMs:style.styleOrLayout?.wallMs??null, rendererCpuMs:style.rendererThreadCpuMs??null } : null;
        const { wreckCadence } = await import('./harbor-wreck-cadence.mjs');
        r.recoveryFrames = report?.deathAudit?.originalHudRespawn?.frames?.map(({ render, seat, mirror, originalNeedles, matched }) =>
          ({ render, seat, mirror, originalNeedles, matched })) ?? null;
        r.wreckCadence = await wreckCadence(join(root, 'runs', arm), report, r);
      }
      r.vehicleLods = { near: report?.source?.['brz-near']?.sha256 ?? null, medium: report?.source?.['brz-medium']?.sha256 ?? null };
    }
  }
  for (const version of ['baseline', 'candidate']) {
    const directory = join(root, version);
    const [sources, bundle] = await Promise.all(['build-sources.json', 'build-output.json'].map(name => optional(join(directory, name))));
    builds[version] = sources && bundle ? { inputs: JSON.parse(sources), sources: sha256(sources), bundle: sha256(bundle) } : null;
    if (feature === 'passive-hud' && builds[version]) {
      const emitted = await optional(join(directory,'web','runtime.css'));
      const expected = JSON.parse(bundle)['runtime.css'];
      if (emitted && digest(expected) && sha256(emitted) === expected) {
        builds[version].css = expected;
        builds[version].passiveHudSelector = emitted.toString('utf8').includes('.hud-top-left[inert]');
      }
    }
  }
  const result = compareProductBuilds(builds, { baseline, candidate }, runs, feature);
  await writeFile(join(root, 'comparison.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
  if (result.status !== 'qualified-comparison') process.exitCode = 1;
}
