import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Local real-asset audit, separate from ordinary CI. It uses the production
// Brz, Cameras, DrivingHUD and seated-hero paths with controlled server data.
// Private GLBs/captures remain at caller-selected paths outside the checkout.
const args = process.argv.slice(2);
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const brz = option('--brz'), hero = option('--hero');
if (!brz || !hero) throw Error('Supply --brz <complete GLB> and --hero <Vesper GLB>; use installed private source files.');
const output = resolve(option('--output', '/tmp/avensky-cockpit-runtime'));
const checkout = dirname(frontend);
if (output === checkout || output.startsWith(checkout + '/')) throw Error('Keep private audit output outside the checkout.');
await mkdir(output, { recursive: true });
const source = {};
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
const { build } = await import('vite');
const dist = join(output, 'web');
const define = { 'process.env.NODE_ENV': '"production"', __STAGING_ASSET_RELEASE__: 'null',
  __BUNDLED_WARDROBE_LODS__: '{}', __STANDALONE_CORSET_LODS__: '{}', __CHARACTER_MODEL_FALLBACKS__: '{}',
  __CHARACTER_BAG_URL__: 'null', __DRESSING_ROOM_IMPORTED_IDS__: '[]', __DRESSING_ROOM_MOBILE_IDS__: '[]',
  __DRESSING_ROOM_REVISION_IDS__: '[]', __FITTED_HAIR_IDS__: '[]', __GARAGE_MODEL_URL__: '""',
  __GARAGE_STORY_TAKES__: '{}', __ROOK_DORIAN_ENABLED__: 'false', __ROOK_MODEL_URL__: 'null',
  __ROOK_PORTRAIT_URL__: 'null', __VILLAGER_MODEL_URL__: '"/audit-hero.glb"',
  __VILLAGER_PORTRAIT_URL__: '"/audit-hero.glb"', __WARDROBE_SET_IDS__: '[]' };
await build({ configFile: false, root: frontend, mode: 'staging', define, logLevel: 'warn',
  build: { lib: { entry: join(frontend, 'previews/cockpit-runtime-audit.tsx'), formats: ['es'],
    fileName: () => 'runtime.js', cssFileName: 'runtime' }, outDir: dist, emptyOutDir: true,
    copyPublicDir: false, minify: false, target: 'esnext' } });
const shell = (await readFile(join(frontend, 'previews/cockpit-runtime-audit.html'), 'utf8'))
  .replace('./cockpit-runtime-audit.tsx', '/runtime.js').replace('</head>', '<link rel="stylesheet" href="/runtime.css"></head>');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost'), path = url.pathname;
    if (path === '/') { res.setHeader('content-type', 'text/html'); res.end(shell); return; }
    let file = path.endsWith('/brz/model.glb') ? resolve(brz) : path === '/audit-hero.glb' ? resolve(hero) : null;
    const lod = /\/brz\/lod-(near|medium|far)\.glb$/.exec(path)?.[1];
    if (lod) file = installedLods.get(lod) ?? null;
    if (!file) {
      file = resolve(dist, '.' + path);
      if (!file.startsWith(dist + '/')) throw Error('path');
      if (!(await stat(file).catch(() => null))?.isFile()) {
        const publicRoot = resolve(option('--public-root', join(frontend, 'public')));
        file = resolve(publicRoot, '.' + path);
        if (!file.startsWith(publicRoot + '/')) throw Error('path');
      }
    }
    const info = await stat(file);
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
const report = { source, cases: [], errors: [] };
async function runAudit() {
  const windshield = args.includes('--windshield') ? await import('./audit-cockpit-windshield.mjs') : null;
  const viewport = windshield ? { width: 844, height: 390 } : { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  if (windshield) await page.addInitScript(windshield.observeWindshieldDraws);
  page.on('pageerror', error => { report.errors.push(error.message); console.log('PAGE ERROR:', error.message); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  for (let i = 0; i < 30; i++) {
    await page.evaluate(() => window.audit.advance(2));
    const ready = await page.evaluate(() => window.audit.state());
    if (ready.cockpit.console && ready.fleet.some(part => part.count > 0 && !part.name.includes('-seed-'))) break;
  }
  if (windshield) {
    report.windshield = await windshield.captureWindshield(page);
    windshield.verifyWindshield(report.windshield);
    return;
  }
  const capture = async name => {
    const state = await page.evaluate(() => window.audit.state());
    report.cases.push({ name, state });
    assert.deepEqual(state.wheelPoses.map(wheel => wheel.id).sort(), ['fl', 'fr', 'rl', 'rr'],
      name + ': the controlled snapshot includes all four measured wheel hubs');
    for (const wheel of state.wheelPoses) {
      assert(Number.isFinite(wheel.error) && wheel.error < 1e-5,
        name + ': ' + wheel.id + ' follows the body through the production wheel snapshot path');
    }
    await page.screenshot({ path: join(output, name + '.png') });
    const mirror = await page.evaluate(() => window.audit.mirrorImage());
    if (mirror) {
      report.cases.at(-1).mirrorUV = mirror.uv;
      report.cases.at(-1).mirrorTraffic = mirror.traffic;
      await writeFile(join(output, name + '-mirror.png'), Buffer.from(mirror.face.split(',')[1], 'base64'));
      await writeFile(join(output, name + '-mirror-camera.png'), Buffer.from(mirror.raw.split(',')[1], 'base64'));
    }
    console.log(name, JSON.stringify({ cockpit: state.cockpit, legacyWheels: state.legacyWheels,
      legacyMaps: state.legacyMaps, legacyRadio: state.legacyRadio, eye: state.eye, exit: state.exit }));
    return state;
  };
  const checkMirrorDpr = async () => {
    const baseline = report.cases.find(entry => entry.name === 'phone').mirrorTraffic;
    assert(baseline?.redPixels > 30, 'the real following car is recognizable in the sensor image');
    for (const ratio of [.75, 2]) {
      await page.evaluate(ratio => window.audit.dpr(ratio), ratio);
      const state = await capture('phone-dpr-' + ratio);
      assert.equal(state.pixelRatio, ratio);
      const traffic = report.cases.at(-1).mirrorTraffic;
      assert.equal(traffic.width, baseline.width, 'the sensor retains its own resolution');
      assert.equal(traffic.height, baseline.height);
      traffic.bounds.forEach((value, index) => assert(Math.abs(value - baseline.bounds[index]) <= 2,
        'canvas DPR cannot crop or scale the following car in the rear camera'));
      assert(Math.abs(traffic.redPixels / baseline.redPixels - 1) < .1,
        'canvas DPR preserves the rendered following car');
    }
    await page.evaluate(() => window.audit.dpr(1));
  };
  const checkWheelPointer = async name => {
    const point = await page.evaluate(() => {
      const wheel = document.querySelector('.world-cockpit-wheel'), rect = wheel?.getBoundingClientRect();
      if (!wheel || !rect) return null;
      for (let angle = Math.PI; angle <= Math.PI * 2; angle += Math.PI / 24) {
        const x = rect.x + rect.width * (.5 + .40 * Math.cos(angle));
        const y = rect.y + rect.height * (.5 + .40 * Math.sin(angle));
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest('.world-cockpit-wheel') === wheel && !hit.closest('.world-cockpit-horn'))
          return { x, y, centerX: rect.x + rect.width / 2, centerY: rect.y + rect.height / 2, width: rect.width };
      }
      return null;
    });
    assert(point, name + ': browser CSS hit testing exposes a real visible wheel segment');
    await page.mouse.move(point.x, point.y); await page.mouse.down();
    await page.mouse.move(point.centerX + point.width * .25, point.y - 30, { steps: 3 });
    assert(Math.abs((await page.evaluate(() => window.audit.state())).input.steer) > .05,
      name + ': dragging the visible physical rim changes the actual steering input');
    await page.mouse.up();
    assert.equal((await page.evaluate(() => window.audit.state())).input.steer, 0, name + ': releasing the rim releases steering');
    report.cases.find(entry => entry.name === name).wheelPointerPassed = true;
  };
  let state = await capture('desktop');
  assert(state.cockpit.wheel && state.cockpit.instruments && state.cockpit.console, 'actual native cockpit prepared');
  assert.equal(state.rearInMainView, false, 'the following car is outside the main view');
  assert(state.fleet.some(part => part.count > 0 && !part.name.includes('-seed-')),
    'the production remote fleet retains actual installed rear-car art for the secondary view');
  assert.equal(state.legacyWheels, 0);
  assert(state.cockpit.targets.wheel, 'the visible physical wheel retains a touch target');
  if (args.includes('--mirror-only')) {
    for (const [name, x] of [['rear-left', -.7], ['rear-center', 0], ['rear-right', .7]]) {
      await page.evaluate(async x => { window.audit.rear(x); await window.audit.advance(15); }, x);
      state = await capture(name);
      assert(state.mirror?.visible, 'the physical mirror stays present as following traffic changes lanes');
      assert.equal(state.ownership.length, 1);
    }
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(async () => { window.audit.rear(0); await window.audit.resize(844, 390); await window.audit.advance(15); });
    state = await capture('phone');
    assert(state.mirror?.visible);
    assert.equal(state.legacyWheels, 0);
    await checkMirrorDpr();
  } else {
  await checkWheelPointer('desktop');
  if (args.includes('--steering-sweep')) {
    for (const amount of [.25, .4, .5, .75]) {
      await page.evaluate(amount => { window.audit.steer(amount); return window.audit.advance(25); }, amount);
      await capture('right-' + amount);
    }
  }
  await page.evaluate(() => { window.audit.steer(1); return window.audit.advance(25, true); });
  await capture('right-turn');
  if (args.includes('--isolate-sleeves')) {
    await page.evaluate(() => window.audit.sleeveDrape(false));
    await capture('right-turn-undraped');
    await page.evaluate(() => window.audit.sleeveDrape(true));
    await page.evaluate(() => { window.audit.steer(.5); return window.audit.advance(25); });
    await capture('half-turn');
    await page.evaluate(() => window.audit.sleeveDrape(false));
    await capture('half-turn-undraped');
    await page.evaluate(() => window.audit.sleeveDrape(true));
  }
  if (args.includes('--steering-sweep')) {
    for (const amount of [-.25, -.5, -.75]) {
      await page.evaluate(amount => { window.audit.steer(amount); return window.audit.advance(25); }, amount);
      await capture('left-' + Math.abs(amount));
    }
  }
  await page.evaluate(() => { window.audit.steer(-1); return window.audit.advance(25, true); });
  state = await capture('left-turn');
  if (args.includes('--isolate-sleeves')) {
    await page.evaluate(() => window.audit.sleeveDrape(false));
    await capture('left-turn-undraped');
    await page.evaluate(() => window.audit.sleeveDrape(true));
  }
  assert.equal(state.ownership.length, 1, 'moving and turning must not switch native/legacy ownership');
  assert.equal(state.legacyWheels, 0);
  assert.equal(state.legacyMaps, 0);
  assert.equal(state.legacyRadio, 0);
  await page.evaluate(() => { window.audit.steer(0); return window.audit.advance(25); });
  for (const [name, width, height] of [['phone', 844, 390], ['short-phone', 568, 320], ['portrait', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(([width, height]) => window.audit.resize(width, height), [width, height]);
    state = await capture(name);
    assert.equal(state.legacyWheels, 0, 'resize cannot bring back the floating wheel');
    assert(state.cockpit.targets.wheel, name + ': the visible physical wheel retains its target');
    await checkWheelPointer(name);
    if (name === 'phone') await checkMirrorDpr();
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.audit.resize(1280, 720));
  if (args.includes('--rain')) {
    await page.evaluate(() => { window.audit.rain(); window.audit.wipers(3); return window.audit.advance(15); });
    state = await capture('rain-outward');
    assert.equal(state.windshield.physicalWipers, 1);
    assert(state.windshield.vertices > 4, 'rain uses the curved authored windshield');
    assert(state.windshield.sweep > .1, 'physical blades are in an active pass');
    await page.evaluate(() => { window.audit.wipers(0); return window.audit.advance(1); });
    assert((await page.evaluate(() => window.audit.state())).windshield.sweep > .1,
      'switching OFF cannot snap a moving blade to park');
    await page.evaluate(() => window.audit.advance(60));
    state = await capture('rain-parked');
    assert.equal(state.windshield.sweep, 0, 'OFF allows the current pass to finish and park');
    assert(state.windshield.water > .2);
  }
  await page.evaluate(() => { window.audit.steer(0); window.audit.speed(0); window.audit.tab('car'); return window.audit.advance(25); });
  state = await capture('stopped-car-page');
  assert.match(state.exit, /Get out/);
  assert.equal(state.overlay, null);
  const gauge = page.getByRole('button', { name: 'Open vehicle health and racing gauge readings' });
  if (await gauge.isVisible()) {
    await gauge.hover(); await page.evaluate(() => window.audit.advance(4));
    assert.equal((await page.evaluate(() => window.audit.state())).overlay, null, 'hover never opens a menu');
    await gauge.click();
    assert.equal((await page.evaluate(() => window.audit.state())).overlay, 'cockpit', 'deliberate tap opens controls');
    await capture('explicit-car-controls');
    await page.evaluate(() => window.audit.close());
  }
  }
}
try {
  await runAudit();
  assert.deepEqual(report.errors, []);
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
console.log('Cockpit runtime audit saved to', output);
