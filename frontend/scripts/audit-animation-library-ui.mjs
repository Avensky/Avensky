#!/usr/bin/env node
// Actual Wardrobe UI over one local scene. Requires Playwright/Chromium and
// the installed stock assets. Model screenshots stay outside the public repo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const frontend = resolve(fileURLToPath(new URL('../', import.meta.url)));
const repo = resolve(frontend, '..');
const option = name => { const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1]; };
const output = option('--output') ? resolve(option('--output')) : undefined;
const screenshots = option('--screenshots') ? resolve(option('--screenshots')) : undefined;
const hero = option('--hero') ?? 'vesper';
assert(['vesper', 'rook'].includes(hero), 'Use --hero vesper|rook.');
const viewportOption = option('--viewport');
const requestedViewport = viewportOption?.match(/^(\d+)x(\d+)$/);
assert(!viewportOption || requestedViewport, 'Use --viewport WIDTHxHEIGHT.');
const viewports = requestedViewport ? [{ width: Number(requestedViewport[1]), height: Number(requestedViewport[2]) }]
  : [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1366, height: 768 }];
if (screenshots) assert(!resolve(screenshots).startsWith(repo + '/'), 'Keep model screenshots outside the public repository.');
const require = createRequire(process.env.PLAYWRIGHT_MODULE_PATH || import.meta.url);
const { chromium } = require('playwright');
// Babel resolves the configured React compiler from cwd, including for previews.
process.chdir(frontend);
process.env.AVENSKY_LOCAL_HUB_PREVIEW = '1';
const vite = await createServer({ root: frontend, mode: 'staging', appType: 'mpa', logLevel: 'error',
  cacheDir: 'node_modules/.vite-animation-library-audit', optimizeDeps: { entries: ['previews/animation-library.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, ws: false, watch: null, preTransformRequests: false },
});
let browser;
const results = [], pageErrors = [], failedRequests = [];
try {
  await vite.listen();
  browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
    args: JSON.parse(process.env.CHROMIUM_ARGS_JSON || '[]'),
  });
  const page = await browser.newPage({ viewport: viewports[0], deviceScaleFactor: 1, hasTouch: true });
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('requestfailed', request => failedRequests.push({ url: new URL(request.url()).pathname, error: request.failure()?.errorText }));
  await page.goto(`${vite.resolvedUrls.local[0]}previews/animation-library.html?hero=${hero}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.animationLibraryPreview?.ready, undefined, { timeout: 120000 });
  if (screenshots) await mkdir(resolve(screenshots), { recursive: true });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    for (const tab of ['Emotes', 'Poses']) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      await page.waitForSelector(`.character-page--${tab.toLowerCase()} .motion-card`);
      await page.waitForFunction(() => [...document.querySelectorAll('.character-motion-inspector .motion-card img')]
        .filter(img => { const b = img.getBoundingClientRect(); return b.width && b.top < innerHeight && b.bottom > 0; })
        .every(img => img.complete && img.naturalWidth > 0), undefined, { timeout: 30000 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const state = await page.evaluate(() => {
        const inspector = document.querySelector('.character-motion-inspector');
        const rect = node => { const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
        const visible = node => { const r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0; };
        const controls = [...inspector.querySelectorAll('button, [role="button"], input:not([type=checkbox]), select')].filter(visible);
        const cards = [...inspector.querySelectorAll('.motion-card')].filter(visible);
        return {
          canvasCount: document.querySelectorAll('canvas').length,
          heroCount: window.animationLibraryQA.snapshot().heroCount,
          sceneMode: window.animationLibraryPreview?.sceneMode,
          fixtureErrors: window.animationLibraryPreview?.errors ?? [],
          pageOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
          inspector: rect(inspector),
          stage: rect(document.querySelector('[data-character-viewport]')),
          cards: inspector.querySelectorAll('.motion-card').length,
          visibleImages: [...inspector.querySelectorAll('.motion-card img')].filter(visible).length,
          clippedCards: cards.filter(card => {
            const box = card.getBoundingClientRect(), drawing = card.querySelector('img')?.getBoundingClientRect();
            const label = card.querySelector('.emote-name')?.getBoundingClientRect();
            return box.height < 133.5 || (drawing && (drawing.height < 87.5 || drawing.bottom > box.bottom + 1))
              || (label && (label.top < box.top || label.bottom > box.bottom + 1));
          }).map(card => card.getAttribute('aria-label')),
          smallTargets: controls.filter(node => { const r = node.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; })
            .map(node => ({ label: node.getAttribute('aria-label') ?? node.textContent?.trim().slice(0, 65), ...rect(node) })),
        };
      });
      results.push({ viewport, tab, hero, ...state });
      console.log(JSON.stringify({ viewport, tab, hero, ...state }));
      if (screenshots) await page.screenshot({ path: resolve(screenshots, `${hero}-${viewport.width}x${viewport.height}-${tab.toLowerCase()}.png`), timeout: 60000 });
      assert.equal(state.canvasCount, 1, 'The fixture must keep one live scene canvas.');
      assert.equal(state.heroCount, 1, 'Changing motion tabs must keep one live hero.');
      assert.equal(state.pageOverflow, 0, 'The responsive page must not overflow horizontally.');
      assert.deepEqual(state.fixtureErrors, []);
      assert(state.inspector.height >= 200, 'The motion inspector must leave usable room for illustrated choices.');
      assert(state.visibleImages >= Math.min(3, state.cards), 'At least one complete row of motion drawings must be visible.');
      assert.deepEqual(state.clippedCards, [], 'Motion cards must retain their drawing height and keep labels inside the tile.');
      assert.deepEqual(state.smallTargets, [], 'Visible motion controls must retain 44px touch targets.');
    }
  }
  assert.deepEqual(pageErrors, []);
  const report = {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    worktree: 'See validation record for the tested uncommitted implementation and final commit.',
    node: process.version, browser: browser.version(), results, pageErrors, failedRequests,
    limits: ['Local fixture with actual Wardrobe controls; no account or server persistence is exercised.',
      'Software-rendered Chromium viewport checks are not physical-phone FPS, thumb reach or hardware-controller evidence.',
      'Drawn card coverage does not certify animation quality or all clothing/prop contacts.',
      'Only the named viewports and default menu text scale are automated in this command.'],
  };
  if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify({ browser: report.browser, results, pageErrors, failedRequests }, null, 2));
} finally { await browser?.close(); await vite.close(); }
