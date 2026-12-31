#!/usr/bin/env node
// Node 24, frontend dependencies, Playwright and a local Chromium executable.
// AVENSKY_LOCAL_HUB_PREVIEW=1 node scripts/audit-hub-locomotion.mjs --output report.json
// Default Dorian requires the private playable GLB. --rig Rook runs the older fallback only.
// Use --rig Vesper or --rig all for the other captures.
// Add --baseline REF to sample those motion sources on the same existing hero assets.
// Optional --screenshots /tmp/private-hero-review writes local licensed-asset renders;
// Use --capture traversal for the walking, jump, wall, water and vault sequence.
// Never commit or publish that directory. Reports contain only source-safe metrics.
import assert from 'node:assert/strict';
import { selectAuditRigs } from './hub-audit-rigs.ts';
import catalog from './staging-rook-character.json' with { type: 'json' };
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const frontend = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(frontend, '..');
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1]; };
const output = option('--output'), screenshots = option('--screenshots'), baseline = option('--baseline'), capture = option('--capture');
const hash = value => createHash('sha256').update(value).digest('hex');
const sources = ['frontend/src/game/hub/hubGait.ts', 'frontend/src/game/hub/hubCharacterMotion.ts', 'frontend/src/game/characters/walkingEmotes.ts',
  'frontend/src/game/hub/hubJumpMotion.ts', 'frontend/src/game/hub/hubVaultMotion.ts'];
const sourceText = Object.fromEntries(await Promise.all(sources.map(async path => [path, baseline
  ? execFileSync('git', ['show', `${baseline}:${path}`], { cwd: repo, encoding: 'utf8' })
  : await readFile(resolve(repo, path), 'utf8')])));
const selection = option('--rig') ?? 'Dorian';
const rigs = selectAuditRigs(selection);
const assetInputs = Object.fromEntries(await Promise.all(rigs.map(async ({ name, url }) => {
  const path = url.slice(1);
  const bytes = await readFile(resolve(frontend, 'public', path));
  assert.equal(bytes.subarray(0, 4).toString(), 'glTF', `Materialize the ${name} GLB at ${path}`);
  const sha256 = hash(bytes);
  if (name === 'Dorian') assert.equal(sha256, catalog[url].sha256, 'Expected the sealed playable Dorian export');
  return [path, { name, bytes: bytes.length, sha256 }];
})));
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url), { chromium } = require('playwright');
process.env.AVENSKY_LOCAL_HUB_PREVIEW = '1';
const vite = await createServer({ root: frontend, mode: 'staging', appType: 'mpa', logLevel: 'error',
  cacheDir: 'node_modules/.vite-hub-locomotion-audit',
  optimizeDeps: { entries: ['previews/hub-locomotion-audit.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null, preTransformRequests: false },
  plugins: [{ name: 'hub-locomotion-baseline', enforce: 'pre', transform(source, id) {
    if (!baseline) return;
    const path = id.startsWith(repo + '/') ? id.slice(repo.length + 1) : '';
    if (Object.hasOwn(sourceText, path)) return sourceText[path];
  } }],
});
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
    args: JSON.parse(process.env.CHROMIUM_ARGS_JSON || '[]'),
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 640 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${vite.resolvedUrls.local[0]}previews/hub-locomotion-audit.html?rig=${selection}`);
  await page.waitForFunction(() => window.hubLocomotionAudit || window.hubLocomotionAuditError, undefined, { timeout: 120000 });
  const result = await page.evaluate(() => ({ error: window.hubLocomotionAuditError,
    measurements: window.hubLocomotionAudit?.measure(), renderer: window.hubLocomotionAudit?.renderer }));
  assert.equal(result.error, undefined); assert.deepEqual(errors, []);
  assert.deepEqual(Object.keys(result.measurements), rigs.map(rig => rig.name));
  if (screenshots) {
    const directory = resolve(screenshots);
    assert.ok(!directory.startsWith(repo + '/'), 'Private model renders must be stored outside the repository');
    await mkdir(directory, { recursive: true });
    const cases = capture === 'traversal' ? [
      ['walk', [.08, .33], 'three-quarter'], ['brisk', [.12], 'side'], ['run', [.12, .38], 'side'],
      ['backWalk', [.14, .62], 'three-quarter'], ['backRun', [.25], 'side'],
      ['jumpTakeoff', [.125, .38], 'three-quarter'], ['jumpRise', [.5], 'side'],
      ['jumpApex', [.5], 'three-quarter'], ['jumpFall', [.5], 'side'], ['jumpLand', [.23, .99], 'three-quarter'],
      ['climb', [.25, .75], 'side'], ['hang', [.35], 'three-quarter'], ['shimmy', [.25], 'front'],
      ['corner', [.5], 'three-quarter'], ['swim', [.25, .75], 'side'], ['tread', [.3], 'front'],
      ['vault', [.075, .17, .49, .86], 'three-quarter'], ['vaultLowFar', [.17], 'side'],
      ['vaultHighNear', [.17, .49, .67], 'three-quarter'], ['vaultHighFar', [.17, .49], 'side'],
    ] : capture === 'garage' ? [['garage-casual', [.065, .1, .16, .2], 'side']] : [
      ['run', [.296875, .3125, .328125, .34375], 'side'], ['brisk', [0, .125, .25, .375], 'three-quarter'],
      ['garage-casual', [.065, .1, .16, .2], 'side'],
    ];
    for (const { name: hero } of rigs) for (const [kind, phases, view] of cases) for (const phase of phases) {
      await page.evaluate(([hero, kind, phase, view]) => window.hubLocomotionAudit.sample(hero, kind, phase, view), [hero, kind, phase, view]);
      await page.screenshot({ path: resolve(directory, `${hero}-${kind}-${phase}-${view}.png`) });
    }
  }
  const report = { sourceRef: baseline ?? 'working-tree', head: execFileSync('git', ['rev-parse', baseline ?? 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    node: process.version, browser: browser.version(), sourceSha256: Object.fromEntries(Object.entries(sourceText).map(([path, source]) => [path, hash(source)])),
    assetInputs, ...result,
    limits: ['Deterministic real-hero GLB poses in headless software WebGL; not physical-device FPS or a network playthrough.',
      'Pose boundary measurements concern the generated continuous trajectory before the existing 64-key clip sampling.',
      'Private rendered model images remain outside the repository. Visual approval is a separate manual inspection.'],
  };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify(report, null, 2));
} finally { await browser?.close(); await vite.close(); }
