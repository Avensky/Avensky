// Node 24, frontend dependencies and a separately installed Playwright browser.
// node frontend/scripts/audit-render-counters.mjs --output report.json
// Optional: PLAYWRIGHT_MODULE_PATH=/absolute/path/to/playwright/package.json
// CHROMIUM_EXECUTABLE_PATH=/absolute/path/to/chromium
// CHROMIUM_ARGS_JSON='["--no-sandbox"]' (only if required by the local runner).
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
if (at >= 0 && !output) throw Error('--output requires a path');
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url);
const { chromium } = require('playwright');
const vite = await createServer({ root: frontend, configFile: false, publicDir: false,
  cacheDir: 'node_modules/.vite-render-counter-audit', appType: 'mpa', logLevel: 'error',
  optimizeDeps: { entries: ['tests/fixtures/render-counter-audit.html'], noDiscovery: true, include: ['three'] },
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
  const response = await page.goto(`${vite.resolvedUrls.local[0]}tests/fixtures/render-counter-audit.html`);
  assert.equal(response.status(), 200, 'Audit fixture must be served');
  await page.waitForFunction(() => window.renderCounterAudit || window.renderCounterAuditError);
  const result = await page.evaluate(() => ({ result: window.renderCounterAudit, error: window.renderCounterAuditError }));
  assert.equal(result.error, undefined);
  assert.deepEqual(errors, []);
  assert.equal(result.result.defaultAutoReset, true);
  assert.deepEqual(result.result.firstPass, { calls: 2, triangles: 24 });
  assert.deepEqual(result.result.sampledAfterTwoPasses, { calls: 1, triangles: 12 });
  assert.deepEqual(result.result.accumulatedTwoPasses, result.result.expectedWholeFrame);
  const report = {
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    node: process.version, browser: browser.version(),
    fixtureSha256: createHash('sha256').update(await readFile(new URL('../tests/fixtures/render-counter-audit.html', import.meta.url))).digest('hex'),
    result: result.result,
  };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser?.close();
  await vite.close();
}
