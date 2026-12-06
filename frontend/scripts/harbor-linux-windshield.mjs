import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';

const gameFile = 'frontend/src/effects/DriverWindshield.tsx';
const arms = ['baseline-1', 'candidate-1', 'candidate-2', 'baseline-2'];
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function fixedInputs(r) {
  const { production, bundle, sources, ...assets } = r.fixture;
  return { assets, chromium: r.chromium, display: r.display, viewport: r.viewport, gpu: r.gpu,
    harness: r.harness, observer: r.observer, settings: r.settings };
}

export function compareWindshieldBuilds(builds, refs, runs) {
  const errors = [], traces = new Set(), changedInputs = [];
  for (const version of ['baseline', 'candidate']) {
    const build = builds[version];
    if (!/^[a-f0-9]{40}$/.test(refs[version]) || !digest(build?.sources) || !digest(build?.bundle) ||
        !digest(build?.inputs?.[gameFile])) errors.push(version + ': missing source or bundle verification');
  }
  if (refs.baseline === refs.candidate) errors.push('The two revisions are identical');
  if (builds.baseline?.inputs && builds.candidate?.inputs) {
    const a = builds.baseline.inputs, b = builds.candidate.inputs;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[key] !== b[key]) changedInputs.push(key);
    if (!same(changedInputs, [gameFile]) || builds.baseline.bundle === builds.candidate.bundle)
      errors.push('Expected the windshield alone to change the compiled game');
  }
  const control = runs['baseline-1'];
  for (const arm of arms) {
    const r = runs[arm], version = arm.split('-')[0], build = builds[version];
    if (r?.mode !== 'headless' || !['qualified-native-swap', 'qualified-presentation'].includes(r?.status) ||
        !r.checks?.firstPresentedCockpit || !Object.values(r.checks).every(value => value === true) ||
        r.head !== refs[version] || r.fixture?.production !== refs[version] || !build ||
        r.fixture.sources !== build.sources || r.fixture.bundle !== build.bundle) {
      errors.push(arm + ': missing or unqualified replay for this build'); continue;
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
      readback: [a?.native?.readback?.status ?? null, b?.native?.readback?.status ?? null] };
  });
  return { status: qualified ? 'qualified-comparison' : 'incomplete-comparison', refs, errors, changedInputs, pairs };
}

async function optional(path) {
  try { return await readFile(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, baseline, candidate] = process.argv.slice(2);
  const runs = {}, builds = {};
  for (const arm of arms) runs[arm] = JSON.parse(await optional(join(root, arm + '.json')));
  for (const version of ['baseline', 'candidate']) {
    const directory = join(root, version);
    const [sources, bundle] = await Promise.all(['build-sources.json', 'build-output.json'].map(name => optional(join(directory, name))));
    builds[version] = sources && bundle ? { inputs: JSON.parse(sources), sources: sha256(sources), bundle: sha256(bundle) } : null;
  }
  const result = compareWindshieldBuilds(builds, { baseline, candidate }, runs);
  await writeFile(join(root, 'comparison.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
  if (result.status !== 'qualified-comparison') process.exitCode = 1;
}
