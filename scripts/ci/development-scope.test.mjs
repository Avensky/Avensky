import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { changedPaths, needsCharacters, needsServer } from './development-scope.mjs';

const checkPullRequest = (base, cwd) => needsCharacters(changedPaths(base, cwd));

test('isolated map and instrument changes can skip the extended character suite', () => {
  assert.equal(needsCharacters(['frontend/src/worldBuilder/roads.ts', 'frontend/tests/world-editor-curves.test.mjs',
    'frontend/src/navigation/lanes/lanes.ts', 'docs/roads.md']), false);
  assert.equal(needsCharacters(['frontend/src/vehicles/cockpit/racingGauges.ts']), false);
});

test('shared or mixed changes, missing history and unknown inputs keep full checks', () => {
  for (const path of ['frontend/src/game/characters/rookCoatDrape.ts', 'frontend/src/vehicles/drivers/localHeroSeat.ts',
    'frontend/src/game/preview/garageCockpit.ts', 'frontend/src/vehicles/cockpit/brzWheelFit.ts', 'frontend/src/App.tsx', 'frontend/package-lock.json',
    'frontend/src/worldBuilderExtra/file.ts', 'frontend/tests/rook-original-outfits.test.mjs',
    'packages/wardrobe-catalog/items.json', '.github/workflows/cloud-assets.yml', 'unknown']) {
    assert.equal(needsCharacters(['frontend/src/worldBuilder/map.ts', path]), true, path);
  }
  assert.equal(needsCharacters([]), true);
  for (const base of [undefined, '', '--help', 'f'.repeat(40)]) assert.equal(checkPullRequest(base, tmpdir()), true);
});

test('the merge diff treats a move out of the wardrobe as a character change', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'character-ci-'));
  try {
    const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=ci@example.invalid',
      '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
    const commit = () => { git('add', '-A'); git('commit', '-qm', 'fixture'); return git('rev-parse', 'HEAD'); };
    git('init', '-q');
    const source = 'frontend/src/game/characters/test.ts', map = 'frontend/src/worldBuilder/road\nmap.ts';
    for (const dir of ['frontend/src/game/characters', 'frontend/src/worldBuilder']) mkdirSync(join(cwd, dir), { recursive: true });
    writeFileSync(join(cwd, source), 'old');
    const first = commit();
    writeFileSync(join(cwd, map), 'new');
    const second = commit();
    assert.equal(checkPullRequest(first, cwd), false);
    renameSync(join(cwd, source), join(cwd, 'frontend/src/worldBuilder/old.ts'));
    commit();
    assert.equal(checkPullRequest(second, cwd), true);
    assert.equal(checkPullRequest(first, cwd), true);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test('only isolated presentation changes can omit server runs', () => {
  const art = ['frontend/src/worldBuilder/worldEditor.css', 'frontend/src/worldBuilder/components/PrefabPortrait.tsx',
    'frontend/src/world/WorldRain.tsx', 'frontend/src/game/hub/HubCamera.tsx', 'docs/weather.md'];
  assert.equal(needsServer(art), false);
  for (const file of ['frontend/src/worldBuilder/props/stagingScenery.json', 'frontend/src/worldBuilder/document/mapDocument.ts',
    'frontend/tests/fixtures/compact-snapshot-v3.json', 'frontend/src/world/weather.ts', 'frontend/src/net/rustSocket.ts',
    'frontend/src/game/hub/hubCharacterMotion.ts', 'frontend/src/worldBuilder/generation/parking.ts',
    'avenlab-server/src/server.rs', 'packages/wardrobe-catalog/character-appearance.json', 'unknown']) {
    assert.equal(needsServer([...art, file]), true, file);
  }
  assert.equal(needsServer([]), true);
  assert.equal(needsServer(changedPaths('invalid')), true);
});
