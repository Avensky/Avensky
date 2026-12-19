#!/usr/bin/env node

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const targetRevision = '35ec1c6cde1fa929ba99d4567bb641bc69dfdd6d';
export const authoredTestFilter = 'regional_authored_';
export const authoredTests = [
  'regional_authored_interest_uses_native_bounds_and_preserves_vertical_levels',
  'regional_authored_interest_sweeps_authoritative_entity_bounds_without_camera_distance',
  'regional_authored_interest_rejects_invalid_swept_inputs',
  'regional_authored_interest_rejects_invalid_union_before_residency_changes',
  'regional_authored_lifecycle_unions_sector_and_actor_support_across_rejoin',
  'regional_authored_lifecycle_rejects_late_transition_after_retry',
  'regional_authored_residency_retains_shared_bridge_until_the_final_reader_leaves',
  'regional_authored_residency_holds_old_support_during_delayed_prepare_and_abort',
  'regional_authored_residency_failed_updates_hold_existing_support',
];
export const readinessTestFilter = 'regional_readiness_';
export const readinessTests = [
  'regional_readiness_adapts_two_vehicle_sweeps_to_native_collision_readers',
  'regional_readiness_prewarms_and_commits_an_opt_in_native_union',
];
export const roadTestFilter = 'regional_selected_spawn_south_bay_release_resolves_stable_ids_and_holds_shared_ramp_support';
export const roadTests = [roadTestFilter];
export const expectedTests = [...authoredTests, ...roadTests, ...readinessTests];

export const sourceHashes = {
  'avenlab-server/Cargo.toml': '143fee507388531cd5ab035374b336bb113909edd91e8a2f32a0a606e5a1cda0',
  'avenlab-server/Cargo.lock': '96cd578ddca8636427e11362129753cf7ff46e8a76377cd0f062dc6dc8e99c71',
  'avenlab-server/src/world/authored_layout.rs': 'b126c0ef2657ac4b982c79f1f231de556bea95aa3716a4ca66392aa792a08bb4',
  'avenlab-server/src/world/block_colliders.rs': 'd78758f23726d4bdc929a890a5765722e9bcf66637190453232fa59a2c788e28',
  'avenlab-server/src/world/regional_manifest.rs': '39a3bea15cfbe1f0cd84c9fe10c4d8ab9835a6caf52f80e0fc88afb9f06d215f',
  'avenlab-server/src/world_sessions/regional.rs': '79cb2fcc6e79fd6ae445ef139dc7fcbb7233c8bcdc358fcbae42b9357a12d97d',
  'avenlab-server/src/world_sessions/regional/tests.rs': '833e4ed3be3629af2323ae8a079f4af5417e2df38f1ebe1ee54026840fc926c6',
  'docs/world-builder/infinite-world-streaming-checkpoint.json': 'cb807d35593b3a794f205e9d95595fcfaa348849afd93277034e6731e48ce7ee',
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

  const authoredSource = execFileSync('git', ['-C', repository, 'show',
    `${targetRevision}:avenlab-server/src/world/block_colliders.rs`], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  for (const name of authoredTests) {
    assert.match(authoredSource, new RegExp(`fn ${name}\\(`), `missing pinned native regression ${name}`);
  }
  for (const name of roadTests) {
    assert.match(authoredSource, new RegExp(`fn ${name}\\(`), `missing pinned road residency regression ${name}`);
  }
  const readinessSource = execFileSync('git', ['-C', repository, 'show',
    `${targetRevision}:avenlab-server/src/world_sessions/regional/tests.rs`], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  for (const name of readinessTests) {
    assert.match(readinessSource, new RegExp(`fn ${name}\\(`),
      `missing pinned readiness adapter regression ${name}`);
  }
  assert.match(authoredSource, /IW1_NATIVE_LIFECYCLE bodies=6 colliders=6/,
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

export function parseTestSummary(output, expected) {
  const summaries = [...stripAnsi(output).matchAll(
    /test result: ok\. ([0-9]+) passed; 0 failed; 0 ignored; 0 measured;/g,
  )].map(match => Number(match[1]));
  assert.ok(summaries.includes(expected),
    `native output did not report ${expected} passing residency tests`);
  return expected;
}

export function cargoArguments(filter = authoredTestFilter) {
  return [
    'test', '--locked', '--release',
    '--manifest-path', 'avenlab-server/Cargo.toml',
    filter, '--', '--nocapture',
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
  const suites = [
    {name:'authored-lifecycle', filter:authoredTestFilter, expected:authoredTests.length},
    {name:'south-bay-road-control', filter:roadTestFilter, expected:roadTests.length},
    {name:'readiness-adapter', filter:readinessTestFilter, expected:readinessTests.length},
  ].map(suite => {
    const args = cargoArguments(suite.filter);
    const result = spawnSync(cargo, args, {
      cwd: root,
      encoding: 'utf8',
      env: environment,
      maxBuffer: 64 * 1024 * 1024,
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, `${result.stdout ?? ''}\n${result.stderr ?? ''}`);
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
    return {...suite, command:[cargo, ...args], passed:parseTestSummary(output,suite.expected), output};
  });
  return {
    schemaVersion: 1,
    evidence: 'native-rust-fixture',
    revision: targetRevision,
    commands: suites.map(({command}) => command),
    passed: suites.reduce((sum,suite)=>sum+suite.passed,0),
    suites: suites.map(({name,filter,expected,passed})=>({name,filter,expected,passed})),
    metrics: parseLifecycleMetric(suites[0].output),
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
