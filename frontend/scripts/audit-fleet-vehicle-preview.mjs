// Real GLB visual-tier pilot; browser dependencies are supplied separately.
// node frontend/scripts/audit-fleet-vehicle-preview.mjs --model brz --output /tmp/brz.json --images /tmp/brz-views
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import catalog from '../public/models/vehicles/catalog.json' with { type: 'json' };

const frontend = fileURLToPath(new URL('../', import.meta.url)), repo = resolve(frontend, '..');
const option = name => { const at = process.argv.indexOf(name); if (at >= 0 && !process.argv[at + 1]) throw Error(name + ' requires a value'); return at < 0 ? undefined : process.argv[at + 1]; };
const model = option('--model') || 'brz', output = option('--output'), imageOutput = option('--images');
assert(['brz', 'ae86'].includes(model), 'This pilot supports BRZ and AE86');
const asset = catalog.assets[model], assets = [];
for (const path of [asset.model, asset.lods.medium, asset.lods.near, '/models/world/garage_special.glb']) {
  const bytes = await readFile(resolve(frontend, 'public', path.slice(1)));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', 'Materialize the real asset: ' + path);
  assets.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
}
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url), { chromium } = require('playwright');
const vite = await createServer({ root: frontend, configFile: false, publicDir: resolve(frontend, 'public'),
  cacheDir: 'node_modules/.vite-fleet-vehicle-preview-audit', appType: 'mpa', logLevel: 'error',
  define: { __STAGING_ASSET_RELEASE__: 'null' },
  optimizeDeps: { entries: ['tests/fixtures/fleet-vehicle-preview-audit.html'], noDiscovery: true, include: ['three'] },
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
  await page.goto(`${vite.resolvedUrls.local[0]}tests/fixtures/fleet-vehicle-preview-audit.html?model=${model}`);
  await page.waitForFunction(() => window.fleetPreviewAudit || window.fleetPreviewAuditError, null, { timeout: 120000 });
  const result = await page.evaluate(() => ({ result: window.fleetPreviewAudit, error: window.fleetPreviewAuditError }));
  assert.equal(result.error, undefined); assert.deepEqual(errors, []);
  for (const measurement of result.result.measurements) {
    assert(measurement.subjectPixels > 1000 && measurement.illuminatedPixels > 1000, measurement.tier + ' must render a visible vehicle');
    assert(measurement.meshes > 0 && measurement.triangles > 100, measurement.tier + ' must contain real geometry');
  }
  const report = { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(), node: process.version,
    browser: browser.version(), fixtureSha256: createHash('sha256').update(await readFile(new URL('../tests/fixtures/fleet-vehicle-preview-audit.html', import.meta.url))).digest('hex'),
    assets, result: result.result };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  if (imageOutput) {
    await mkdir(resolve(imageOutput), { recursive: true });
    const images = await page.evaluate(() => window.fleetPreviewImages);
    for (const [tier, image] of Object.entries(images)) await writeFile(resolve(imageOutput, `${model}-${tier}.png`), Buffer.from(image.split(',')[1], 'base64'));
  }
  console.log(JSON.stringify(report, null, 2));
} finally { await browser?.close(); await vite.close(); }
