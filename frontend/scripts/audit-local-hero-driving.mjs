#!/usr/bin/env node
// Materialize the existing two hero GLBs and BRZ/AE86. This probe publishes only
// source-safe measurements; optional private screenshots must stay outside git.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const frontend = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(frontend, '..');
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1]; };
const output = option('--output'), screenshots = option('--screenshots');
const hash = value => createHash('sha256').update(value).digest('hex');
const paths = ['models/characters/villagers/villager-female/villager-female.portrait.glb',
  'models/characters/villagers/villager-male/villager-male.glb',
  'models/vehicles/land/sports-cars/brz/model.glb', 'models/vehicles/land/sports-cars/ae86/model.glb'];
const assetInputs = Object.fromEntries(await Promise.all(paths.map(async path => {
  const data = await readFile(resolve(frontend, 'public', path));
  assert.equal(data.subarray(0, 4).toString(), 'glTF', `Materialize ${path}`);
  return [path, { bytes: data.length, sha256: hash(data) }];
})));
const sourcePaths = ['src/game/characters/preparedHeroLease.ts', 'src/game/characters/usePreparedHero.ts',
  'src/game/characters/villagerModel.ts', 'src/game/characters/wardrobePreviewAssets.ts',
  'src/game/hub/HubCharacter.tsx', 'src/game/hub/HubAvatars.tsx', 'src/vehicles/GameplayDrivers.tsx',
  'src/vehicles/drivers/LocalHeroDriver.tsx', 'src/vehicles/drivers/localHeroSeat.ts',
  'src/utils/starterDriverCamera.ts', 'src/components/PlayerCameraControls.tsx', 'src/effects/Cameras.tsx',
  'previews/local-hero-driving-audit.ts'];
const sourceInputs = Object.fromEntries(await Promise.all(sourcePaths.map(async path =>
  [path, hash(await readFile(resolve(frontend, path)))])));
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url), { chromium } = require('playwright');
process.env.AVENSKY_LOCAL_HUB_PREVIEW = '1';
const vite = await createServer({ root: frontend, mode: 'staging', appType: 'mpa', logLevel: 'error',
  cacheDir: 'node_modules/.vite-local-hero-audit', optimizeDeps: { entries: ['previews/local-hero-driving-audit.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null, preTransformRequests: false } });
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
    args: JSON.parse(process.env.CHROMIUM_ARGS_JSON || '[]') });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${vite.resolvedUrls.local[0]}previews/local-hero-driving-audit.html`);
  await page.waitForFunction(() => window.localHeroDrivingAudit || window.localHeroDrivingAuditError, undefined, { timeout: 120000 });
  const result = await page.evaluate(() => ({ error: window.localHeroDrivingAuditError,
    measurements: window.localHeroDrivingAudit?.measure(), renderer: window.localHeroDrivingAudit?.renderer }));
  assert.equal(result.error, undefined); assert.deepEqual(errors, []);
  if (screenshots) {
    const target = resolve(screenshots); assert(!target.startsWith(repo + '/'), 'Keep licensed model renders outside the repository');
    await mkdir(target, { recursive: true });
    for (const name of ['Vesper', 'Rook']) for (const car of ['brz', 'ae86']) for (const view of ['exterior', 'chase', 'driver']) {
      await page.evaluate(([name, car, view]) => window.localHeroDrivingAudit.sample(name, car, view), [name, car, view]);
      await page.screenshot({ path: resolve(target, `${name}-${car}-${view}.png`) });
    }
  }
  const report = { sourceRef: 'working-tree', head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    node: process.version, browser: browser.version(), sourceInputs, assetInputs, ...result,
    limits: ['Controlled real-asset renderer/lifecycle probe, not a networked staging playthrough or physical-device FPS benchmark.',
      'Driver view calls the production starter-eye preset in the GLB source frame. Body alignment and saved overrides have focused regressions; saved profiles can differ.',
      'Source GLBs load once per hero and vehicle in this fixture. Handoff itself has no loader calls.',
      'The detailed local hero intentionally costs more triangles/draws than the old procedural proxy. Remote fleet is unchanged.',
      'Licensed model screenshots remain outside the repository.'] };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify(report, null, 2));
} finally { await browser?.close(); await vite.close(); }
