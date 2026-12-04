import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Local real-asset world-entry audit, separate from ordinary CI. It mounts
// production GameUI and the installed authored world with controlled transport.
// Private GLBs/captures remain at caller-selected paths outside the checkout.
const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const brz = option('--brz'), hero = option('--hero');
if (!brz || !hero) throw Error('Supply --brz <complete GLB> and --hero <Vesper GLB>; use installed private source files.');
const output = resolve(option('--output', '/tmp/avensky-world-entry'));
const checkout = dirname(frontend);
if (output === checkout || output.startsWith(checkout + '/')) throw Error('Keep private audit output outside the checkout.');
await mkdir(output, { recursive: true });
const source = {};
const mapSource = join(checkout, 'avenlab-server/src/assets/blocks/harbor_gate_colliders.json');
const mapBytes = await readFile(mapSource);
source.map = { bytes: mapBytes.length, sha256: createHash('sha256').update(mapBytes).digest('hex') };
const installedLods = new Map();
for (const [key, file] of Object.entries({ brz, hero })) {
  const bytes = await readFile(file);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', key + ' must be an actual GLB, not an LFS pointer');
  source[key] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
for (const tier of ['near', 'medium', 'far']) {
  const file = join(dirname(resolve(brz)), 'lod-' + tier + '.glb');
  const bytes = await readFile(file).catch(() => null);
  if (!bytes || bytes.toString('ascii', 0, 4) !== 'glTF') continue;
  installedLods.set(tier, file);
  source['brz-' + tier] = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
process.env.RAYON_NUM_THREADS ??= '2';
const dist = join(output, 'web');
const release = { id: 'local-world-entry-audit', paths: {
  '/models/vehicles/land/sports-cars/brz/model.glb': true,
  ...Object.fromEntries([...installedLods.keys()].map(tier => ['/models/vehicles/land/sports-cars/brz/lod-' + tier + '.glb', true])),
} };
const define = { 'process.env.NODE_ENV': '"production"', 'import.meta.env.VITE_RUST_WS_URL': '"ws://audit.invalid"',
  __STAGING_ASSET_RELEASE__: JSON.stringify(release),
  __BUNDLED_WARDROBE_LODS__: '{}', __STANDALONE_CORSET_LODS__: '{}', __CHARACTER_MODEL_FALLBACKS__: '{}',
  __CHARACTER_BAG_URL__: 'null', __DRESSING_ROOM_IMPORTED_IDS__: '[]', __DRESSING_ROOM_MOBILE_IDS__: '[]',
  __DRESSING_ROOM_REVISION_IDS__: '[]', __FITTED_HAIR_IDS__: '[]', __GARAGE_MODEL_URL__: '""',
  __GARAGE_STORY_TAKES__: '{}', __ROOK_DORIAN_ENABLED__: 'false', __ROOK_MODEL_URL__: 'null',
  __ROOK_PORTRAIT_URL__: 'null', __VILLAGER_MODEL_URL__: '"/audit-hero.glb"',
  __VILLAGER_PORTRAIT_URL__: '"/audit-hero.glb"', __WARDROBE_SET_IDS__: '[]' };
if (!args.includes('--reuse-build')) {
const { build } = await import('vite');
await build({ configFile: false, root: frontend, mode: 'staging', define, logLevel: 'warn',
  plugins: [{ name: 'audit-source-receipt', async generateBundle() {
    const inputs = {};
    for (const id of this.getModuleIds()) {
      const path = id.split('?')[0];
      if (!path.startsWith(checkout + '/') || path.includes('/node_modules/')) continue;
      if (!(await stat(path).catch(() => null))?.isFile()) continue;
      inputs[path.slice(checkout.length + 1)] = createHash('sha256').update(await readFile(path)).digest('hex');
    }
    await writeFile(join(output, 'build-sources.json'), JSON.stringify(inputs, null, 2));
  } }],
  build: { lib: { entry: join(frontend, 'previews/world-entry-audit.tsx'), formats: ['es'],
    fileName: () => 'runtime.js', cssFileName: 'runtime' }, outDir: dist, emptyOutDir: true,
    copyPublicDir: false, minify: false, target: 'esnext' } });
}
if (args.includes('--build-only')) process.exit(0);
if (args.includes('--reuse-build')) {
  const inputs = JSON.parse(await readFile(join(output, 'build-sources.json'), 'utf8'));
  for (const [path, hash] of Object.entries(inputs))
    assert.equal(createHash('sha256').update(await readFile(join(checkout, path))).digest('hex'), hash,
      'Rebuild the audit after changing ' + path);
}
const shell = (await readFile(join(frontend, 'previews/world-entry-audit.html'), 'utf8'))
  .replace('./world-entry-audit.tsx', '/runtime.js').replace('</head>', '<link rel="stylesheet" href="/runtime.css"></head>');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = decodeURIComponent(url.pathname.replace('/__staging-assets/' + release.id, ''));
    if (path === '/') { res.setHeader('content-type', 'text/html'); res.end(shell); return; }
    let file = path.endsWith('/brz/model.glb') ? resolve(brz) : path === '/audit-hero.glb' ? resolve(hero) : null;
    const lod = /\/brz\/lod-(near|medium|far)\.glb$/.exec(path)?.[1];
    if (lod) file = installedLods.get(lod) ?? null;
    if (path === '/audit/harbor_gate_colliders.json') file = mapSource;
    if (!file) {
      file = resolve(dist, '.' + path);
      if (!file.startsWith(dist + '/')) throw Error('path');
      if (!(await stat(file).catch(() => null))?.isFile()) {
        const publicRoot = join(frontend, 'public');
        file = resolve(publicRoot, '.' + path);
        if (!file.startsWith(publicRoot + '/')) throw Error('path');
      }
    }
    const info = await stat(file);
    const delay = Number(option('--asset-delay', '0'));
    if (delay > 0 && (file === resolve(brz) || file === resolve(hero)))
      await new Promise(resolve => setTimeout(resolve, delay));
    res.setHeader('content-type', mime[extname(file)] ?? 'application/octet-stream');
    res.setHeader('content-length', info.size);
    createReadStream(file).pipe(res);
  } catch { res.statusCode = 404; res.end('Not found'); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const playwrightModule = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
  ? pathToFileURL(join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright/index.mjs')).href : 'playwright';
const { chromium } = await import(playwrightModule);
const browser = await chromium.launch({ executablePath: option('--chromium', process.env.CHROME_BIN), headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--single-process', '--no-zygote', '--use-gl=angle',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// Single-process Chromium must retain one context between fixture pages.
const context = await browser.newContext({ deviceScaleFactor: 1 });
const report = { source, release, cases: [], errors: [], injectedFailureErrors: [], unavailableAssets: [], console: [], requests: [], crashed: false };
try {
  const query = new URLSearchParams({ dpr: option('--dpr', '1') });
  if (args.includes('--sync-gpu')) query.set('sync_gpu', '1');
  const address = `http://127.0.0.1:${server.address().port}/?${query}`;
  const failedEntry = await context.newPage();
  await failedEntry.setViewportSize({ width: 844, height: 390 });
  failedEntry.on('pageerror', error => report.injectedFailureErrors.push(error.message));
  await failedEntry.route('**/WorldContents-*.js', route => route.abort('failed'));
  await failedEntry.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await failedEntry.waitForFunction(() => window.ready && window.audit.state().screen === 'main', null, { timeout: 60000 });
  const recovered = await failedEntry.evaluate(() => window.audit.state());
  assert(!recovered.fatal, 'a rejected world chunk does not tear down the application');
  assert.deepEqual(recovered.body, [-57.2, .43, -270], 'the confirmed server vehicle survives the failed scene load');
  assert(await failedEntry.getByRole('button', { name: 'Reload game', exact: true }).isVisible(),
    'a missing code chunk exposes the existing explicit reload action');
  assert(report.injectedFailureErrors.every(message => /dynamically imported module/i.test(message)),
    'the intentionally rejected world chunk is the only reported failure');
  report.cases.push({ name: 'world-chunk-failure', state: recovered });
  await failedEntry.screenshot({ path: join(output, 'world-chunk-failure.png') });
  await failedEntry.close();
  console.log('world-chunk-failure: returned to Reload game with the admitted body intact');
  const page = await context.newPage();
  await page.setViewportSize({ width: 1024, height: 576 });
  page.on('pageerror', error => {
    // R3F reports errors caught by a local AssetBoundary through window.reportError
    // too. Omitted private scenery is explicit in this fixture's release; retain
    // those messages separately and still require the live world to survive.
    const missing = /^Staging asset is missing from release local-world-entry-audit: (.+)$/.exec(error.message)?.[1];
    if (missing && !Object.hasOwn(release.paths, missing)) {
      if (!report.unavailableAssets.includes(missing)) report.unavailableAssets.push(missing);
      return;
    }
    report.errors.push(error.stack ?? error.message);
    console.log('PAGE ERROR:', error.stack ?? error.message);
  });
  page.on('crash', () => { report.crashed = true; console.log('BROWSER PAGE CRASH'); });
  page.on('console', message => {
    if (!['error', 'warning'].includes(message.type())) return;
    report.console.push({ type: message.type(), text: message.text() });
    if (report.console.length < 35) console.log(message.type().toUpperCase() + ':', message.text().slice(0, 1600));
  });
  page.on('requestfailed', request => report.requests.push({ url: new URL(request.url()).pathname, failure: request.failure()?.errorText }));
  await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
  console.log('Fixture transport initialized');
  const capture = async name => {
    const state = await page.evaluate(() => window.audit.state());
    report.cases.push({ name, state });
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(name, JSON.stringify({ renders: state.renders, cameraMode: state.cameraMode,
      camera: state.camera, body: state.body, eye: state.eye, loading: state.loading,
      cockpit: state.cockpit.active, fatal: state.fatal, renderer: state.renderer }));
    await page.screenshot({ path: join(output, name + '.png'), timeout: 60000 });
    return state;
  };
  await page.waitForFunction(() => window.audit.state().renders >= 3 || window.audit.state().fatal, null, { timeout: 180000 });
  await capture('entry-first-frames');
  await page.waitForFunction(() => { const state = window.audit.state(); return state.eye && state.cockpit.console && !state.loading && state.reveals.length || state.fatal; }, null, { timeout: 180000 });
  const ready = await capture('entry-ready');
  assert(!ready.fatal, 'production world must not enter the application error fallback');
  assert.equal(ready.cameraMode, 'FIRST_PERSON');
  assert.equal(ready.map, 'harbor_gate');
  assert.equal(ready.authoredObjects, 1209, 'the actual installed map is rendered');
  assert(ready.cameraDistance < 3, 'the player camera attaches to the actual non-origin vehicle');
  assert(ready.eye && ready.avatar?.visible, 'the actual local-hero path has prepared its seated eye');
  assert.equal(ready.windshieldCount, 1, 'only the production camera owns windshield presentation');
  assert.equal(ready.legacyWheels, 0);
  if (!args.includes('--observe-loading')) {
    assert(ready.reveals.length > 0, 'the completed entry is revealed');
    for (const reveal of ready.reveals) {
      assert(reveal.eye && reveal.fullModel, 'first visible frame waits for the actual seated hero and detailed cockpit');
      assert(Math.hypot(...reveal.camera.map((value, index) => value - reveal.body[index])) < 3,
        'no visible frame starts at the canal origin');
    }
  }
  const settle = async () => {
    const rendered = (await page.evaluate(() => window.audit.state())).renders;
    await page.waitForFunction(count => window.audit.state().renders >= count + 4, rendered, { timeout: 120000 });
  };
  await page.evaluate(() => { window.audit.move(); window.audit.steer(.65); });
  await settle(); await capture('drive-turn');
  await page.evaluate(() => window.audit.rain());
  await settle(); const wet = await capture('rain-first-person');
  assert(wet.weather.rain > .5 && wet.weather.visible, 'the full production world is actually drawing rain');
  assert(wet.windshieldWater > 0, 'the production windshield is wet during the rain case');
  await page.evaluate(() => window.audit.view('DEFAULT'));
  await settle(); await capture('chase-diagnostic');
  await page.evaluate(() => window.audit.view('FIRST_PERSON'));
  await page.setViewportSize({ width: 844, height: 390 });
  await settle(); await capture('phone-first-person');
  if (args.includes('--camera-adjustment')) {
    const original = await page.evaluate(() => window.audit.state());
    await page.evaluate(() => window.audit.openCamera());
    await page.waitForFunction(() => window.audit.state().cameraDraft);
    const firstDraft = (await page.evaluate(() => window.audit.state())).cameraDraft;
    const preset = page.getByRole('button', { name: 'Touch layout · landscape', exact: true });
    await preset.click(); await settle();
    let adjusted = await page.evaluate(() => window.audit.state());
    for (const axis of ['x', 'y', 'z']) assert.equal(adjusted.cameraDraft.draft[axis], firstDraft.draft[axis], 'framing preserves the seated eye');
    assert.equal(adjusted.projection.fov, 88);
    assert.equal(adjusted.savedCamera, null, 'preview does not persist');
    await page.getByRole('button', { name: 'Hide camera adjustment controls for preview', exact: true }).click();
    await settle(); await capture('camera-touch-preview');
    await page.getByRole('button', { name: 'Show camera adjustment controls', exact: true }).click();
    await page.getByRole('button', { name: 'Orbit view', exact: true }).click();
    await settle(); const orbit = await capture('camera-orbit-inspection');
    assert.equal(orbit.cameraMode, 'DEFAULT', 'inspection releases first-person head masking');
    assert(orbit.cameraDistance > 3 && orbit.eyeMarker, 'orbit exposes the actual seat marker');
    assert(!orbit.projection.view?.enabled, 'driver framing cannot leak into inspection');
    await page.getByRole('button', { name: 'Seat view', exact: true }).click();
    await settle();
    const aim = (await page.evaluate(() => window.audit.state())).cameraDraft.draft.yaw;
    // Bare canvas to the left of the dock. UI gestures stay with the panel.
    const canvasPoint = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      for (const [x, y] of [[420, 40], [420, 120], [330, 40], [80, 80]])
        if (document.elementFromPoint(x, y) === canvas && document.elementFromPoint(x + 45, y + 10) === canvas) return { x, y };
      return null;
    });
    assert(canvasPoint, 'camera dock leaves a bare-canvas look region');
    await page.mouse.move(canvasPoint.x, canvasPoint.y); await page.mouse.down();
    await page.mouse.move(canvasPoint.x + 45, canvasPoint.y + 10, { steps: 3 }); await page.mouse.up();
    await settle(); adjusted = await page.evaluate(() => window.audit.state());
    assert.notEqual(adjusted.cameraDraft.draft.yaw, aim, 'real canvas drag updates the live aim draft');
    assert.equal(adjusted.input.steer, 0, 'camera adjustment cannot issue steering input');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await settle(); const cancelled = await page.evaluate(() => window.audit.state());
    assert.equal(cancelled.cameraDraft, null); assert.equal(cancelled.savedCamera, null);
    assert.equal(cancelled.cameraMode, original.cameraMode);
    assert(!cancelled.projection.view?.enabled, 'Cancel restores the unshifted default');
    assert(Math.hypot(...cancelled.camera.map((value, i) => value - original.camera[i])) < 1e-4);
    await page.evaluate(() => window.audit.openCamera());
    await preset.click(); await page.getByRole('button', { name: 'Save view', exact: true }).click();
    await settle(); const saved = await capture('camera-touch-saved-phone');
    assert.equal(saved.savedCamera.fov, 88); assert.equal(saved.cameraDraft, null);
    const wheel = await page.locator('.world-cockpit-wheel .steering-control').boundingBox();
    assert(wheel && (wheel.x + wheel.width / 2) / 844 < .36 && wheel.y > 390 * .35,
      'the real steering target occupies the lower-left phone area');
    const rim = await page.evaluate(() => {
      const wheel = document.querySelector('.world-cockpit-wheel'), rect = wheel?.getBoundingClientRect();
      if (!wheel || !rect) return null;
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
        const x = rect.x + rect.width * (.5 + Math.cos(angle) * .36);
        const y = rect.y + rect.height * (.5 + Math.sin(angle) * .36);
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest('.world-cockpit-wheel') === wheel && !hit.closest('.world-cockpit-horn'))
          return { x, y, centerX: rect.x + rect.width / 2, width: rect.width };
      }
      return null;
    });
    assert(rim, 'CSS hit testing reaches a visible real-wheel segment');
    await page.mouse.move(rim.x, rim.y); await page.mouse.down();
    await page.mouse.move(rim.centerX + rim.width * .25, rim.y - 20, { steps: 3 });
    assert(Math.abs((await page.evaluate(() => window.audit.state())).input.steer) > .05);
    await page.mouse.up(); assert.equal((await page.evaluate(() => window.audit.state())).input.steer, 0);
    report.cases.at(-1).wheelPointerPassed = true;
    report.cases.at(-1).wheelBounds = wheel;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.audit.openCamera()); await settle();
    const panel = await page.getByRole('dialog', { name: 'CAMERA', exact: true }).boundingBox();
    assert(panel && panel.x >= 0 && panel.x + panel.width <= 390 && panel.height <= 844 * .43,
      'portrait dock leaves most of the world visible');
    await page.getByRole('button', { name: 'Framing', exact: true }).click();
    const slider = page.getByRole('slider', { name: 'Frame left / right', exact: true });
    await slider.focus(); await page.keyboard.press('ArrowRight'); await settle();
    assert.equal((await page.evaluate(() => window.audit.state())).cameraDraft.draft.frameX, saved.savedCamera.frameX + 1);
    await capture('camera-adjustment-portrait');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.setViewportSize({ width: 1024, height: 576 }); await settle();
    const desktop = await capture('camera-touch-saved-desktop');
    assert.deepEqual(desktop.savedCamera, saved.savedCamera, 'portrait trial cancellation retains the saved landscape profile');
    assert(Math.abs(desktop.projection.view.offsetX / desktop.projection.view.fullWidth - .235) < 1e-6,
      'resize retains the same proportional framing');
    await page.evaluate(() => window.audit.view('DEFAULT')); await settle();
    assert(!(await page.evaluate(() => window.audit.state())).projection.view?.enabled, 'chase view clears the driver projection');
    await page.evaluate(() => window.audit.view('FIRST_PERSON'));
    await page.setViewportSize({ width: 844, height: 390 }); await settle();
  }
  await page.evaluate(() => window.audit.fullSpeed());
  await settle(); const fast = await capture('full-speed-first-person');
  assert(fast.canDrive && !fast.health.defeated, 'the driving scene is live before the impact');
  const assertLiveCockpit = (state, label) => {
    assert(!state.fatal && state.screen === 'sandbox' && !state.loading, label + ': the production world remains mounted');
    assert.equal(state.cameraMode, 'FIRST_PERSON', label + ': first-person mode is preserved');
    assert(state.camera.every(Number.isFinite) && state.cameraDistance < 3, label + ': camera stays at the actual body');
    assert(state.eye && state.avatar?.visible && state.cockpit.active && state.cockpit.instruments,
      label + ': the real hero and integrated instruments retain ownership');
    assert.equal(state.windshieldCount, 1, label + ': no duplicate windshield');
    assert.equal(state.legacyWheels, 0, label + ': no old wheel reappears');
  };
  for (let cycle = 1; cycle <= 3; cycle++) {
    await page.evaluate(() => window.audit.impact());
    await settle();
    const defeated = cycle === 1 ? await capture('fatal-impact-first-person') : await page.evaluate(() => window.audit.state());
    assertLiveCockpit(defeated, 'defeat ' + cycle);
    assert(defeated.health.defeated && defeated.health.hp === 0 && !defeated.canDrive);
    assert.equal(defeated.health.deaths, cycle, 'one confirmed defeat per replay');
    assert.equal(defeated.health.last_damage_kind, 'impact');
    assert.equal(defeated.recoveryLabel, 'Mechanic recovery window 12 seconds');
    await page.evaluate(() => window.audit.recovery(0));
    await settle();
    const waiting = cycle === 1 ? await capture('impact-waiting-for-safe-spawn') : await page.evaluate(() => window.audit.state());
    assertLiveCockpit(waiting, 'waiting ' + cycle);
    assert(waiting.health.defeated && !waiting.canDrive, 'a zero timer cannot locally heal the vehicle');
    assert.equal(waiting.recoveryLabel, 'Waiting for safe spawn');
    await page.evaluate(() => window.audit.respawn());
    await settle();
    const revived = cycle === 1 ? await capture('impact-recovered-first-person') : await page.evaluate(() => window.audit.state());
    assertLiveCockpit(revived, 'recovery ' + cycle);
    assert(!revived.health.defeated && revived.canDrive && revived.recovery === null);
    assert.equal(revived.health.stats.respawns, cycle);
    assert.deepEqual(revived.body, [-57.2, .43, -270], 'recovery uses the confirmed safe pose');
    assert(revived.renders > defeated.renders, 'the actual renderer continues across defeat and recovery');
    if (cycle < 3) { await page.evaluate(() => window.audit.fullSpeed()); await settle(); }
  }
  await page.evaluate(() => window.audit.reconnect());
  await settle(); await capture('same-tab-recovery');
  await page.evaluate(() => window.audit.remount());
  await page.waitForFunction(() => { const state = window.audit.state(); return state.screen === 'sandbox' && state.eye && state.cockpit.console; }, null, { timeout: 180000 });
  await settle(); const restored = await capture('fresh-world-remount');
  assert.equal(restored.cameraMode, 'FIRST_PERSON');
  assert(restored.cameraDistance < 3);
  assert.equal(restored.windshieldCount, 1);
  assert(!restored.fatal);
  for (const missing of report.unavailableAssets)
    assert(restored.caughtErrors.some(error => error.message.endsWith(': ' + missing)),
      'the unavailable fixture asset was contained by a real local boundary: ' + missing);
  assert.equal(report.errors.length, 0, 'no uncaught browser errors');
  assert.equal(report.crashed, false);
  assert.equal(restored.events.filter(event => event.type === 'webglcontextlost').length, 0, 'no graphics context loss');
} catch (error) {
  report.failure = error.stack ?? String(error);
  throw error;
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
