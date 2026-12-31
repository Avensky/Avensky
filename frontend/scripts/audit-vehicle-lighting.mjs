// Node 24, frontend dependencies and a separately installed Playwright browser.
// node frontend/scripts/audit-vehicle-lighting.mjs --output report.json
// PLAYWRIGHT_MODULE_PATH=/absolute/path/to/playwright/package.json
// CHROMIUM_EXECUTABLE_PATH=/absolute/path/to/chromium
// CHROMIUM_ARGS_JSON='["--no-sandbox"]' when required by the local runner.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const frontend = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(frontend, '..');
const at = process.argv.indexOf('--output'), output = at < 0 ? undefined : process.argv[at + 1];
const real = process.argv.includes('--real-brz');
const imageAt = process.argv.indexOf('--images'), imageOutput = imageAt < 0 ? undefined : process.argv[imageAt + 1];
if (at >= 0 && !output) throw Error('--output requires a path');
if (imageAt >= 0 && !imageOutput) throw Error('--images requires a directory');
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url);
const { chromium } = require('playwright');
const vite = await createServer({ root: frontend, configFile: false, publicDir: real ? resolve(frontend, 'public') : false,
  cacheDir: 'node_modules/.vite-vehicle-lighting-audit', appType: 'mpa', logLevel: 'error',
  optimizeDeps: { entries: ['tests/fixtures/vehicle-lighting-audit.html'], noDiscovery: true, include: ['three'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null, preTransformRequests: false } });
let browser;
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
    args: JSON.parse(process.env.CHROMIUM_ARGS_JSON || '[]'),
  });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && /THREE|WebGL|GL_/.test(message.text())) errors.push(message.text()); });
  const query = new URLSearchParams();
  if (real) query.set('real-brz', '');
  if (imageOutput) query.set('images', '');
  const response = await page.goto(`${vite.resolvedUrls.local[0]}tests/fixtures/vehicle-lighting-audit.html?${query}`);
  assert.equal(response.status(), 200, 'Audit fixture must be served');
  await page.waitForFunction(() => window.vehicleLightingAudit || window.vehicleLightingAuditError, null, { timeout: 120000 });
  const result = await page.evaluate(() => ({ result: window.vehicleLightingAudit, error: window.vehicleLightingAuditError }));
  assert.equal(result.error, undefined);
  assert.deepEqual(errors, []);
  for (const comparison of result.result.comparisons) {
    assert(comparison.maxChannelDifference <= 1, `${comparison.id}: equivalent lighting must stay within one 8-bit channel step`);
    assert(comparison.subjectPixels > 1000, 'The transparent-background mask must contain actual subjects');
    assert(comparison.illuminatedPixels > 0, 'The subjects must receive light');
  }
  assert(result.result.draws >= 3 && result.result.triangles >= 4000, 'The expected geometry must actually render');
  const report = {
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    node: process.version, browser: browser.version(),
    fixtureSha256: createHash('sha256').update(await readFile(new URL('../tests/fixtures/vehicle-lighting-audit.html', import.meta.url))).digest('hex'),
    result: result.result,
  };
  if (real) {
    report.assets = [];
    for (const path of ['public/models/vehicles/land/sports-cars/brz/model.glb', 'public/models/world/garage_special.glb']) {
      const bytes = await readFile(resolve(frontend, path));
      assert.equal(bytes.toString('ascii', 0, 4), 'glTF', 'Real audit requires materialized GLBs');
      report.assets.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
  }
  if (imageOutput) {
    await mkdir(resolve(imageOutput), { recursive: true });
    const images = await page.evaluate(() => window.vehicleLightingImages);
    for (const [name, image] of Object.entries(images))
      await writeFile(resolve(imageOutput, `${real ? 'real-brz' : 'synthetic'}-${name}.png`), Buffer.from(image.split(',')[1], 'base64'));
  }
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  await vite.close();
}
