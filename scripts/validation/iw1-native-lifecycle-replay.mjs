#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const targetRevision = '83600a390976ff2986257abcc86c723deac5fd30';
export const testFilter = 'regional_authored_';
export const expectedTests = [
  'regional_authored_interest_uses_native_bounds_and_preserves_vertical_levels',
  'regional_authored_interest_sweeps_authoritative_entity_bounds_without_camera_distance',
  'regional_authored_interest_rejects_invalid_swept_inputs',
  'regional_authored_interest_rejects_invalid_union_before_residency_changes',
  'regional_authored_lifecycle_unions_sector_and_actor_support_across_rejoin',
  'regional_authored_residency_retains_shared_bridge_until_the_final_reader_leaves',
  'regional_authored_residency_holds_old_support_during_delayed_prepare_and_abort',
  'regional_authored_residency_failed_updates_hold_existing_support',
];

export const sourceHashes = {
  'avenlab-server/Cargo.toml': '143fee507388531cd5ab035374b336bb113909edd91e8a2f32a0a606e5a1cda0',
  'avenlab-server/Cargo.lock': '96cd578ddca8636427e11362129753cf7ff46e8a76377cd0f062dc6dc8e99c71',
  'avenlab-server/src/world/authored_layout.rs': 'b126c0ef2657ac4b982c79f1f231de556bea95aa3716a4ca66392aa792a08bb4',
  'avenlab-server/src/world/block_colliders.rs': '336efe5c056315be48796fcd4d80d6744bbf2c84c89fe0f84a0137ec92778abb',
  'avenlab-server/src/world/regional_manifest.rs': '39a3bea15cfbe1f0cd84c9fe10c4d8ab9835a6caf52f80e0fc88afb9f06d215f',
};

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const stripAnsi = text => text.replace(/\u001b\[[0-9;]*m/g, '');

function git(repository, ...args) {
  return execFileSync('git', ['-C', repository, ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  }).trim();
}

export function verifyPinnedSource(repository = '.') {
  assert.equal(git(repository, 'cat-file', '-t', targetRevision), 'commit');
  const observed = {};
  for (const [path, expected] of Object.entries(sourceHashes)) {
    const bytes = execFileSync('git', ['-C', repository, 'show', `${targetRevision}:${path}`], {
      maxBuffer: 32 * 1024 * 1024,
    });
    observed[path] = digest(bytes);
    assert.equal(observed[path], expected, `${path} changed at the pinned World Core revision`);
  }

  const source = execFileSync('git', ['-C', repository, 'show',
    `${targetRevision}:avenlab-server/src/world/block_colliders.rs`], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  for (const name of expectedTests) {
    assert.match(source, new RegExp(`fn ${name}\\(`), `missing pinned native regression ${name}`);
  }
  assert.match(source, /IW1_NATIVE_LIFECYCLE bodies=6 colliders=6/,
    'the pinned test must emit native working-set and timing evidence');
  return { revision: targetRevision, sourceHashes: observed, tests: expectedTests };
}

export function parseLifecycleMetric(output) {
  const line = stripAnsi(output).split(/\r?\n/)
    .find(value => value.includes('IW1_NATIVE_LIFECYCLE '));
  assert.ok(line, 'native output did not contain IW1_NATIVE_LIFECYCLE');
  const values = Object.fromEntries([...line.matchAll(/([a-z0-9_]+)=([0-9]+)/g)]
    .map(([, key, value]) => [key, Number(value)]));
  const keys = [
    'bodies', 'colliders',
    'joined_prepare_ns', 'joined_commit_ns',
    'separated_prepare_ns', 'separated_commit_ns',
    'returned_prepare_ns', 'returned_commit_ns',
    'ticks', 'tick_total_ns', 'tick_mean_ns',
  ];
  assert.deepEqual(Object.keys(values).sort(), keys.sort());
  assert.equal(values.bodies, 6);
  assert.equal(values.colliders, 6);
  assert.equal(values.ticks, 32);
  for (const key of keys.filter(key => key.endsWith('_ns'))) {
    assert.ok(Number.isSafeInteger(values[key]) && values[key] >= 0, `${key} must be a nonnegative integer`);
  }
  assert.ok(values.tick_total_ns >= values.tick_mean_ns * values.ticks,
    'mean tick time cannot exceed the measured total');
  return values;
}

export function parseTestSummary(output) {
  const summaries = [...stripAnsi(output).matchAll(
    /test result: ok\. ([0-9]+) passed; 0 failed; 0 ignored; 0 measured;/g,
  )].map(match => Number(match[1]));
  assert.ok(summaries.includes(expectedTests.length),
    `native output did not report ${expectedTests.length} passing residency tests`);
  return expectedTests.length;
}

export function cargoArguments() {
  return [
    'test', '--locked', '--release',
    '--manifest-path', 'avenlab-server/Cargo.toml',
    testFilter, '--', '--nocapture',
  ];
}

export function runNativeReplay({ checkout, cargo = 'cargo', targetDir } = {}) {
  assert.ok(checkout, 'IW1_CHECKOUT is required');
  const root = resolve(checkout);
  assert.equal(git(root, 'rev-parse', 'HEAD'), targetRevision,
    'IW1_CHECKOUT must be detached at the pinned World Core revision');
  assert.equal(git(root, 'status', '--porcelain', '--', 'avenlab-server/src',
    'avenlab-server/Cargo.toml', 'avenlab-server/Cargo.lock'), '',
  'the pinned server source must be clean');
  verifyPinnedSource(root);

  const environment = { ...process.env };
  if (targetDir) environment.CARGO_TARGET_DIR = resolve(targetDir);
  const args = cargoArguments();
  const result = spawnSync(cargo, args, {
    cwd: root,
    encoding: 'utf8',
    env: environment,
    maxBuffer: 64 * 1024 * 1024,
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${result.stdout ?? ''}\n${result.stderr ?? ''}`);
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  return {
    schemaVersion: 1,
    evidence: 'native-rust-fixture',
    revision: targetRevision,
    command: [cargo, ...args],
    passed: parseTestSummary(output),
    metrics: parseLifecycleMetric(output),
    sourceHashes,
  };
}

const invoked = process.argv[1]
  && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const receipt = runNativeReplay({
    checkout: process.env.IW1_CHECKOUT,
    cargo: process.env.CARGO ?? 'cargo',
    targetDir: process.env.CARGO_TARGET_DIR,
  });
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}
