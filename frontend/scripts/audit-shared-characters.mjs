#!/usr/bin/env node
// Node 24 + installed frontend deps, Playwright/Chromium and the two existing
// hero GLBs. Same harness supports --baseline REF and the current working tree.
// Optional --screenshots DIR must remain outside this public repository.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const frontend = resolve(fileURLToPath(new URL('../', import.meta.url))), repo = resolve(frontend, '..');
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1]; };
const output = option('--output'), screenshots = option('--screenshots'), baseline = option('--baseline');
const captureOnly = process.argv.includes('--capture-only');
assert(!captureOnly || screenshots, '--capture-only requires --screenshots');
const hash = value => createHash('sha256').update(value).digest('hex');
const paths = ['src/game/characters/villagerModel.ts', 'src/game/characters/villagerFace.ts', 'src/game/hub/hubCharacterMotion.ts'];
const sourceText = Object.fromEntries(await Promise.all(paths.map(async path => [path, baseline
  ? execFileSync('git', ['show', `${baseline}:frontend/${path}`], { cwd: repo, encoding: 'utf8' })
  : await readFile(resolve(frontend, path), 'utf8')])));
const assets = ['models/characters/villagers/villager-female/villager-female.portrait.glb', 'models/characters/villagers/villager-male/villager-male.glb'];
const assetInputs = Object.fromEntries(await Promise.all(assets.map(async path => {
  const bytes = await readFile(resolve(frontend, 'public', path));
  assert.equal(bytes.subarray(0, 4).toString(), 'glTF', `Materialize existing asset ${path}`);
  return [path, { bytes: bytes.length, sha256: hash(bytes) }];
})));
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url), { chromium } = require('playwright');
process.env.AVENSKY_LOCAL_HUB_PREVIEW = '1';
const runtimeSources = {};
const vite = await createServer({ root: frontend, mode: 'staging', appType: 'mpa', logLevel: 'error',
  cacheDir: 'node_modules/.vite-shared-character-audit', optimizeDeps: { entries: ['previews/shared-character-audit.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null, preTransformRequests: false },
  plugins: [{ name: 'shared-character-baseline', enforce: 'pre', transform(source, id) {
    const path = id.startsWith(frontend + '/') ? id.slice(frontend.length + 1).split('?')[0] : '';
    const selected = Object.hasOwn(sourceText, path) ? sourceText[path] : source;
    if (path.startsWith('src/game/characters/') || path.startsWith('src/game/hub/') || path === 'previews/shared-character-audit.ts') runtimeSources[path] = hash(selected);
    if (Object.hasOwn(sourceText, path)) return selected;
  } }],
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
    args: JSON.parse(process.env.CHROMIUM_ARGS_JSON || '[]') });
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${vite.resolvedUrls.local[0]}previews/shared-character-audit.html`);
  await page.waitForFunction(() => window.sharedCharacterAudit || window.sharedCharacterAuditError, undefined, { timeout: 120000 });
  const result = await page.evaluate(async captureOnly => ({ error: window.sharedCharacterAuditError,
    measurements: captureOnly ? [] : await window.sharedCharacterAudit?.measure(), renderer: window.sharedCharacterAudit?.renderer }), captureOnly);
  assert.equal(result.error, undefined); assert.deepEqual(errors, []);
  for (const path of paths) assert.equal(runtimeSources[path], hash(sourceText[path]), `Runtime source must match ${baseline ?? 'working tree'}: ${path}`);
  for (const row of result.measurements) { assert(row.independentSkeletonBones); assert(row.appearanceIsolated); }
  // Persist count evidence before optional software-renderer screenshots.
  // A slow image capture must not discard a completed measurement run.
  const report = { sourceRef: baseline ?? 'working-tree', head: execFileSync('git', ['rev-parse', baseline ?? 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    node: process.version, browser: browser.version(), captureOnly, assetInputs, runtimeSources, ...result,
    limits: ['Controlled eight-actor cohorts of each real base model; stock hair/clothing and dyes, no separately installed private garment variants.',
      'Renderer calls, skeleton updates and distinct typed-array bytes are counts, not physical-device FPS or total GPU/JS memory.',
      'Warm preparation timings exclude loading, image decoding, animation compilation and rendering; eight observations per hero are descriptive.',
      'Baseline replaces the three changed production entry modules; recorded transitive source hashes identify every shared character dependency.',
      'Transitive hashes describe Vite transform input; the three selected entry modules are pinned to their recorded raw source.',
      'No live multiplayer, phone or controller measurement. Licensed rendered images remain outside the repository.'] };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify({ sourceRef: report.sourceRef, measurements: result.measurements }, null, 2));
  if (screenshots) {
    const directory = resolve(screenshots); assert(!directory.startsWith(repo + '/'), 'Keep private model renders outside git');
    await mkdir(directory, { recursive: true });
    for (const hero of ['Vesper', 'Rook']) {
      await page.evaluate(hero => window.sharedCharacterAudit.sample(hero, 2), hero);
      await page.screenshot({ path: resolve(directory, `${hero}.png`), timeout: 60000 });
    }
  }
} finally { await browser?.close(); await vite.close(); }
