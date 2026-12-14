import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  cargoArguments,
  expectedTests,
  parseLifecycleMetric,
  parseTestSummary,
  targetRevision,
  verifyPinnedSource,
} from './iw1-native-lifecycle-replay.mjs';

const repository = fileURLToPath(new URL('../..', import.meta.url));

test('pin the exact World Core lifecycle source before native replay', t => {
  const receipt = verifyPinnedSource(repository);
  assert.equal(receipt.revision, targetRevision);
  assert.deepEqual(receipt.tests, expectedTests);
  assert.equal(Object.keys(receipt.sourceHashes).length, 5);
  t.diagnostic(JSON.stringify(receipt));
});

test('parse native residency counts and lifecycle timing separately', () => {
  const output = [
    'running 8 tests',
    'IW1_NATIVE_LIFECYCLE bodies=6 colliders=6 joined_prepare_ns=101 joined_commit_ns=11 separated_prepare_ns=202 separated_commit_ns=12 returned_prepare_ns=303 returned_commit_ns=13 ticks=32 tick_total_ns=3200 tick_mean_ns=100',
    'test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured; 754 filtered out; finished in 0.04s',
  ].join('\n');
  assert.equal(parseTestSummary(output), 8);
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
  assert.deepEqual(cargoArguments(), [
    'test', '--locked', '--release',
    '--manifest-path', 'avenlab-server/Cargo.toml',
    'regional_authored_', '--', '--nocapture',
  ]);
});

test('reject incomplete or misleading native receipts', () => {
  assert.throws(() => parseTestSummary(
    'test result: ok. 7 passed; 0 failed; 0 ignored; 0 measured;',
  ), /8 passing/);
  assert.throws(() => parseLifecycleMetric(
    'IW1_NATIVE_LIFECYCLE bodies=6 colliders=5 ticks=32 tick_total_ns=3200 tick_mean_ns=100',
  ));
  assert.throws(() => parseLifecycleMetric(
    'test result: ok. 8 passed; 0 failed; 0 ignored; 0 measured;',
  ), /did not contain/);
});
