import assert from 'node:assert/strict';
import test from 'node:test';
import { compareWindshieldBuilds } from '../scripts/harbor-linux-windshield.mjs';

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
