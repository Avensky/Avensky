import assert from 'node:assert/strict';
import test from 'node:test';
import { compareProductBuilds, compareWindshieldBuilds } from '../scripts/harbor-linux-windshield.mjs';

const sha = n => n.toString(16).padStart(64, '0');
const file = 'frontend/src/effects/DriverWindshield.tsx';
function fixture() {
  const refs = { baseline: 'a'.repeat(40), candidate: 'b'.repeat(40) }, builds = {}, runs = {};
  let i = 0;
  for (const version of Object.keys(refs)) {
    const build = builds[version] = { sources: sha(i++), bundle: sha(i++), inputs: { [file]: sha(i++), other: sha(50) } };
    for (const trial of [1, 2]) runs[version + '-' + trial] = {
      status: 'qualified-native-swap', head: refs[version], mode: 'headless', checks: { firstPresentedCockpit: true },
      fixture: { production: refs[version], bundle: build.bundle, sources: build.sources, driver: sha(85) },
      chromium: '151', display: { executableSha256: sha(80), window: { width: 844, height: 390 } },
      capture: { sha256: sha(i++) }, timings: { receiptToFeedbackMs: version === 'baseline' ? 600 : 470, postToFinishMs: null },
    };
  }
  return [builds, refs, runs];
}

test('qualifies both ABBA pairs with the sole changed compiled game input and preserves missing native metrics', () => {
  const result = compareWindshieldBuilds(...fixture());
  assert.equal(result.status, 'qualified-comparison');
  assert.deepEqual(result.changedInputs, [file]);
  for (const pair of result.pairs) assert.deepEqual(pair.candidateMinusBaselineMs, { receiptToFeedbackMs: -130, postToFinishMs: null });
});

test('withholds comparisons across wrong builds, mixed inputs, repeated captures and different browser windows', () => {
  for (const change of [
    (builds, refs, r) => { builds.baseline.inputs.other = sha(150); },
    (builds, refs, r) => { r['candidate-1'].fixture.bundle = sha(152); },
    (builds, refs, r) => { r['candidate-2'].display.window.width++; },
    (builds, refs, r) => { r['candidate-1'].head = refs.baseline; },
    (builds, refs, r) => { r['candidate-1'].capture = r['candidate-2'].capture; },
    (builds, refs, r) => { delete r['baseline-2']; },
  ]) {
    const args = fixture(); change(...args);
    const result = compareWindshieldBuilds(...args);
    assert.equal(result.status, 'incomplete-comparison');
    assert.ok(result.pairs.every(pair => Object.values(pair.candidateMinusBaselineMs).every(n => n === null)));
  }
});

const forward = 'frontend/src/world/forwardBoxDraw.ts', rear = 'frontend/src/world/rearBoxDraw.ts';
const layout = 'frontend/src/worldBuilder/scene/LayoutMeshes.tsx';
function forwardFixture() {
  const [builds, refs, runs] = fixture();
  const swift = 'ANGLE (Google, Vulkan (SwiftShader Device (Subzero)), SwiftShader driver)';
  for (const [i, version] of ['baseline', 'candidate'].entries()) {
    builds[version].inputs[file] = sha(66);
    Object.assign(builds[version].inputs, { [rear]: sha(202 + i), [layout]: sha(204 + i) });
    for (const k of [1, 2]) {
      const r = runs[version + '-' + k];
      Object.assign(r.checks, { fullReplay: true, eightNeedles: true, swiftshader: true, compositor: true });
      r.gpu = { gameplay: { renderer: swift }, chromium: { rendererKind: 'software', glRenderer: swift } };
      r.fixture.vehicle = sha(55);
      r.vehicleLods = { near: sha(56), medium: sha(57) };
      r.fixture.roads = ['Road_Narrow_Oneway', 'Road_Wide_Twoway'].flatMap((name, n) => [0, 1, 2].map(lod =>
        ({ url: `/models/roads/${name}/${name}_LOD${lod}.glb`, sha256: sha(60 + n * 3 + lod) })));
      r.needleVisibility = Array(8).fill(true);
      r.firstFrame = { frameId: 'pinned-frame', sourceFrame: 200 + k, render: 100 + k, receiptToFeedbackMs: r.timings.receiptToFeedbackMs };
    }
  }
  builds.candidate.inputs[forward] = sha(250);
  return [builds, refs, runs];
}

test('separate forward-box ABBA binds exactly three compiled paths, ten assets and real rendering evidence', () => {
  const run = args => compareProductBuilds(...args, 'forward-boxes');
  const result = run(forwardFixture());
  assert.equal(result.status, 'qualified-comparison');
  assert.deepEqual(result.changedInputs, [forward, rear, layout]);
  assert.deepEqual(result.compiledInputs[forward], { baseline: null, candidate: sha(250) });
  assert.deepEqual(result.vehicleLods, { near: sha(56), medium: sha(57) });
  for (const mutate of [
    b => { b.baseline.inputs[forward] = 'malformed'; },
    b => { delete b.candidate.inputs[rear]; },
    b => { b.candidate.inputs[file] = sha(42); },
    b => { b.candidate.inputs[layout] = b.baseline.inputs[layout]; },
    (b, ref, r) => { for (const arm of Object.values(r)) arm.fixture.roads[0].url = '/other.glb'; },
    (b, ref, r) => { delete r['candidate-2'].vehicleLods.medium; },
    (b, ref, r) => { r['candidate-2'].vehicleLods.near = sha(40); },
    (b, ref, r) => { r['candidate-1'].gpu.gameplay.renderer = 'ANGLE (masked)'; },
    (b, ref, r) => { r['baseline-1'].gpu.chromium.glRenderer = 'Apple M1'; },
    (b, ref, r) => { r['candidate-2'].firstFrame.receiptToFeedbackMs = 1; },
    (b, ref, r) => { r['candidate-2'].needleVisibility[3] = false; },
    (b, ref, r) => { r['candidate-2'].capture.sha256 = r['baseline-2'].capture.sha256; },
  ]) {
    const args = forwardFixture(); mutate(...args);
    const dirty = run(args);
    assert.equal(dirty.status, 'incomplete-comparison');
    assert.ok(dirty.pairs.every(pair => Object.values(pair.candidateMinusBaselineMs).every(value => value === null)));
  }
  assert.throws(() => compareProductBuilds(...forwardFixture(), 'unexpected'));
  assert.equal(compareWindshieldBuilds(...forwardFixture()).status, 'incomplete-comparison');
});

test('later changes to an existing forward helper can be compared without changing its integration', () => {
  const args = forwardFixture(), [builds] = args;
  builds.baseline.inputs[forward] = sha(123);
  for (const path of [rear, layout]) builds.baseline.inputs[path] = builds.candidate.inputs[path];
  const run = () => compareProductBuilds(...args, 'forward-boxes');
  assert.deepEqual(run().changedInputs, [forward]);
  assert.equal(run().status, 'qualified-comparison');
  builds.candidate.inputs[file] = sha(333);
  assert.equal(run().status, 'incomplete-comparison');
  builds.candidate.inputs[file] = builds.baseline.inputs[file];
  builds.candidate.inputs[forward] = builds.baseline.inputs[forward];
  assert.equal(run().status, 'incomplete-comparison');
});

test('dashboard ABBA requires a changed display owner and its map, exact assets and uniquely owned presentation reads', () => {
  const args = forwardFixture(), [builds, , runs] = args;
  const prefix = 'frontend/src/vehicles/cockpit/';
  const files = ['brzDisplayMaterial.ts', 'racingGauges.ts', 'brzInstruments.ts', 'nativeConsole.ts', 'BrzDriverCockpit.tsx'];
  for (const build of Object.values(builds)) {
    for (const path of [forward, rear, layout]) build.inputs[path] = sha(300);
    for (const path of files) build.inputs[prefix + path] = sha(301);
  }
  for (const path of [files[0], files[1], files[4]]) builds.candidate.inputs[prefix + path] = sha(302);
  builds.candidate.inputs[forward] = sha(302);
  for (const r of Object.values(runs)) {
    r.recoveryFrames = Array.from({ length: 8 }, (_, i) => ({ render: 30 + i, seat: true, originalNeedles: true, mirror: true, matched: true }));
    r.wreckCadence = { status: 'measured-wreck-cadence', firstPresented: true, impactToFirstPresentationMs: 500,
      submissions: 7, submissionGaps: { intervals: 6 } };
    r.native = { status: 'matched-swap', postStatus: 'matched-present', readback: { status: 'observed-in-matched-swap', count: 1 } };
    Object.assign(r.timings, { readbackWallToFinishMs: 12, readbackThreadCpuToFinishMs: 1 });
  }
  const evalArgs = a => compareProductBuilds(...a, 'dashboard-textures');
  assert.equal(evalArgs(args).status, 'qualified-comparison');
  for (const mutate of [
    b => { b.candidate.inputs[prefix + 'racingGauges.ts'] = sha(301); },
    b => { b.candidate.inputs[prefix + 'brzDisplayMaterial.ts'] = sha(301); },
    b => { b.candidate.inputs.other = sha(451); },
    (b, refs, r) => { r['candidate-1'].wreckCadence.firstPresented = false; },
    (b, refs, r) => { r['candidate-1'].wreckCadence.submissionGaps.intervals = 2; },
    (b, refs, r) => { r['candidate-1'].native.readback.count = 2; },
    (b, refs, r) => { r['candidate-1'].timings.readbackWallToFinishMs = null; },
    (b, refs, r) => { r['candidate-2'].needleVisibility[4] = false; },
  ]) {
    const bad = structuredClone(args);
    mutate(...bad);
    const result = evalArgs(bad);
    assert.equal(result.status, 'incomplete-comparison');
    assert.ok(result.pairs.every(pair => Object.values(pair.candidateMinusBaselineMs).every(value => value === null)));
  }
});
