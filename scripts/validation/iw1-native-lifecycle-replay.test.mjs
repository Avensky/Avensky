import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  cargoArguments,
  authoredTestFilter,
  authoredTests,
  expectedTests,
  parseLifecycleMetric,
  parseTestSummary,
  readinessTestFilter,
  readinessTests,
  roadTestFilter,
  roadTests,
  targetRevision,
  verifyPinnedSource,
} from './iw1-native-lifecycle-replay.mjs';

const repository = fileURLToPath(new URL('../..', import.meta.url));

test('pin the exact World Core lifecycle source before native replay', t => {
  const receipt = verifyPinnedSource(repository);
  assert.equal(receipt.revision, targetRevision);
  assert.deepEqual(receipt.tests, expectedTests);
  assert.equal(Object.keys(receipt.sourceHashes).length, 8);
  assert.equal(authoredTests.length, 9);
  assert.deepEqual(roadTests, [roadTestFilter]);
  assert.deepEqual(readinessTests, [
    'regional_readiness_adapts_two_vehicle_sweeps_to_native_collision_readers',
    'regional_readiness_prewarms_and_commits_an_opt_in_native_union',
  ]);
  t.diagnostic(JSON.stringify(receipt));
});

test('parse native residency counts and lifecycle timing separately', () => {
  const output = [
    'running 9 tests',
    'IW1_NATIVE_LIFECYCLE bodies=6 colliders=6 joined_prepare_ns=101 joined_commit_ns=11 separated_prepare_ns=202 separated_commit_ns=12 returned_prepare_ns=303 returned_commit_ns=13 ticks=32 tick_total_ns=3200 tick_mean_ns=100',
    'test result: ok. 9 passed; 0 failed; 0 ignored; 0 measured; 754 filtered out; finished in 0.04s',
  ].join('\n');
  assert.equal(parseTestSummary(output, 9), 9);
  assert.equal(parseTestSummary(
    'test result: ok. 2 passed; 0 failed; 0 ignored; 0 measured;',
    readinessTests.length,
  ), 2);
  assert.deepEqual(parseLifecycleMetric(output), {
    bodies: 6,
    colliders: 6,
    joined_prepare_ns: 101,
    joined_commit_ns: 11,
    separated_prepare_ns: 202,
    separated_commit_ns: 12,
    returned_prepare_ns: 303,
    returned_commit_ns: 13,
    ticks: 32,
    tick_total_ns: 3200,
    tick_mean_ns: 100,
  });
  assert.deepEqual(cargoArguments(authoredTestFilter), [
    'test', '--locked', '--release',
    '--manifest-path', 'avenlab-server/Cargo.toml',
    authoredTestFilter, '--', '--nocapture',
  ]);
  assert.deepEqual(cargoArguments(readinessTestFilter), [
    'test', '--locked', '--release',
    '--manifest-path', 'avenlab-server/Cargo.toml',
    readinessTestFilter, '--', '--nocapture',
  ]);
  assert.deepEqual(cargoArguments(roadTestFilter), [
    'test', '--locked', '--release',
    '--manifest-path', 'avenlab-server/Cargo.toml',
    roadTestFilter, '--', '--nocapture',
  ]);
});

test('reject incomplete or misleading native receipts', () => {
  assert.throws(() => parseTestSummary(
    'test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured;', 9,
  ), /9 passing/);
  assert.throws(() => parseLifecycleMetric(
    'IW1_NATIVE_LIFECYCLE bodies=6 colliders=5 ticks=32 tick_total_ns=3200 tick_mean_ns=100',
  ));
  assert.throws(() => parseLifecycleMetric(
    'test result: ok. 9 passed; 0 failed; 0 ignored; 0 measured;',
  ), /did not contain/);
});
