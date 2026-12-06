import assert from 'node:assert/strict';
import { checkGpuStartup, gpuBackendFromArgs, gpuLaunchOptions, inspectGpuBackend, requireRequestedGpuBackend } from './harbor-gpu-backend.mjs';
import { openCadenceSession, measureCadenceWindow, measureRasterControl, measureDrawControl, summarizeCadence, summarizeImpact } from './recovery-frame-cadence.mjs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Local real-asset world-entry audit, separate from ordinary CI. It mounts
// production GameUI and the installed authored world with controlled transport.
// Private GLBs/captures remain at caller-selected paths outside the checkout.
const args = process.argv.slice(2);
const gpuBackend = gpuBackendFromArgs(args);
const linuxDisplay = args.some(arg => arg === '--linux-display' || arg.startsWith('--linux-display='))
  ? await import('./harbor-linux-launch.mjs') : null;
const displayMode = linuxDisplay?.linuxDisplayMode(args);
if (displayMode && (process.platform !== 'linux' || gpuBackend !== 'swiftshader' || !args.includes('--respawn-gl-calls') ||
    !args.includes('--touch-multiprocess') || !args.includes('--no-screenshots') || args.includes('--sync-gpu')))
  throw Error('--linux-display requires a Linux multiprocess SwiftShader respawn driver trace without screenshots or a GPU drain.');
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const deathDiagnostics = args.includes('--death-audit');
const observeDeath = args.includes('--observe-death-orbit');
const reviewCaptures = args.includes('--review-captures');
const coldRecovery = args.includes('--cold-recovery-only');
const glAttribution = args.includes('--gl-attribution');
const rainBeforeImpact = args.includes('--rain-before-impact');
const weatherFirstUse = args.includes('--weather-first-use');
const frameCadence = args.includes('--frame-cadence');
const touchOrbit = args.includes('--touch-orbit');
const inputLatency = args.includes('--input-latency');
const multiprocess = args.includes('--touch-multiprocess');
const routeChallenge = args.includes('--input-route-challenge');
const frameDelivery = args.includes('--frame-delivery');
const framePipelineOnly = args.includes('--frame-pipeline-only');
const originalHudRespawn = args.includes('--original-hud-respawn');
const respawnSwapTrace = args.includes('--respawn-swap-trace');
const respawnGlCalls = args.includes('--respawn-gl-calls');
const verifyPassiveHud = args.includes('--verify-passive-hud');
if (verifyPassiveHud && (!originalHudRespawn || respawnSwapTrace))
  throw Error('--verify-passive-hud requires the separate original HUD recovery replay.');
const verifyForwardBoxes = args.includes('--verify-forward-boxes');
if (verifyForwardBoxes && (!originalHudRespawn || respawnSwapTrace || gpuBackend !== 'swiftshader'))
  throw Error('--verify-forward-boxes requires a separate SwiftShader --original-hud-respawn replay without --respawn-swap-trace.');
if (respawnGlCalls && !respawnSwapTrace) throw Error('--respawn-gl-calls requires --respawn-swap-trace.');
if (respawnSwapTrace && !originalHudRespawn) throw Error('--respawn-swap-trace requires --original-hud-respawn.');
if (originalHudRespawn && (!framePipelineOnly || args.includes('--frame-limit')))
  throw Error('--original-hud-respawn requires the standard --frame-pipeline-only replay.');
const visualStateAudit = args.includes('--visual-state-audit');
const drawSchedulerAudit = args.includes('--draw-scheduler-audit');
if (drawSchedulerAudit && (!visualStateAudit || routeChallenge))
  throw Error('--draw-scheduler-audit requires --visual-state-audit with the standard touch route.');
const wreckTouchOnly = routeChallenge || visualStateAudit;
const frameLimit = option('--frame-limit', null);
if (args.includes('--frame-limit') && (!['plain', 'observe', 'limit'].includes(frameLimit) || !framePipelineOnly))
  throw Error('--frame-limit requires plain, observe, or limit and --frame-pipeline-only.');
const drainFrameBacklog = args.includes('--frame-backlog-drain');
const firstExterior = args.includes('--touch-on-first-exterior');
if (drainFrameBacklog && !frameDelivery) throw Error('--frame-backlog-drain requires --frame-delivery.');
if (frameDelivery && framePipelineOnly) throw Error('Choose one of --frame-delivery and --frame-pipeline-only.');
if (visualStateAudit && (!inputLatency || !multiprocess || frameDelivery || framePipelineOnly))
  throw Error('--visual-state-audit requires --input-latency and --touch-multiprocess in a dedicated replay.');
const traceFramePipeline = frameDelivery || framePipelineOnly;
if (traceFramePipeline && (!inputLatency || !multiprocess || routeChallenge || firstExterior))
  throw Error('Frame delivery tracing requires the fatal-snapshot --input-latency --touch-multiprocess replay with its standard input route.');
if (routeChallenge && (!inputLatency || !multiprocess)) throw Error('--input-route-challenge requires --input-latency --touch-multiprocess.');
if (inputLatency && (!touchOrbit || reviewCaptures)) throw Error('--input-latency needs --touch-orbit without later review captures.');
if (multiprocess && !inputLatency) throw Error('--touch-multiprocess requires --input-latency.');
if (firstExterior && !touchOrbit) throw Error('--touch-on-first-exterior requires --touch-orbit.');
if (touchOrbit && (!deathDiagnostics || !coldRecovery || !args.includes('--road-models') ||
    weatherFirstUse || rainBeforeImpact || frameCadence || glAttribution || args.includes('--sync-gpu')))
  throw Error('--touch-orbit uses a dedicated clear --death-audit --cold-recovery-only --road-models replay without GL or cadence instrumentation.');
const nativeCadence = args.includes('--native-cadence-trace');
if (nativeCadence && !frameCadence) throw Error('--native-cadence-trace requires --frame-cadence.');
if (frameCadence && (!deathDiagnostics || !coldRecovery || weatherFirstUse || rainBeforeImpact))
  throw Error('--frame-cadence requires a clear --death-audit --cold-recovery-only replay.');
const verifyPreparedWeather = args.includes('--verify-prepared-weather');
if (verifyPreparedWeather && (!glAttribution || !(weatherFirstUse || rainBeforeImpact)))
  throw Error('--verify-prepared-weather requires --gl-attribution and one controlled weather scenario.');
if (weatherFirstUse && (!coldRecovery || !deathDiagnostics || !glAttribution || rainBeforeImpact))
  throw Error('--weather-first-use requires --death-audit --cold-recovery-only --gl-attribution and a clear entry.');
if (rainBeforeImpact && (!deathDiagnostics || !coldRecovery)) throw Error('--rain-before-impact requires --death-audit --cold-recovery-only.');
if (glAttribution && (!deathDiagnostics || !coldRecovery)) throw Error('--gl-attribution requires --death-audit --cold-recovery-only.');
if (reviewCaptures && !deathDiagnostics) throw Error('--review-captures requires --death-audit.');
if (coldRecovery && !deathDiagnostics) throw Error('--cold-recovery-only requires --death-audit.');
if (coldRecovery && args.includes('--camera-adjustment')) throw Error('Camera adjustment would warm other views; run it separately from --cold-recovery-only.');
if (args.includes('--pinned-build') && !args.includes('--reuse-build')) throw Error('--pinned-build requires --reuse-build.');
const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const brz = option('--brz'), hero = option('--hero');
if (!brz || !hero) throw Error('Supply --brz <complete GLB> and --hero <Vesper GLB>; use installed private source files.');
const output = resolve(option('--output', '/tmp/avensky-world-entry'));
const checkout = dirname(frontend);
if (output === checkout || output.startsWith(checkout + '/')) throw Error('Keep private audit output outside the checkout.');
await mkdir(output, { recursive: true });
const sha256 = value => createHash('sha256').update(value).digest('hex');
const gitBytes = (...values) => execFileSync('git', values, { cwd: checkout, maxBuffer: 32 * 1024 * 1024 });
const git = (...values) => gitBytes(...values).toString('utf8').trim();
const checkoutHead = git('rev-parse', 'HEAD');
const runnerPath = 'frontend/scripts/audit-world-entry.mjs';
const runnerSha256 = sha256(await readFile(fileURLToPath(import.meta.url)));
const installedDependencies = { frontendLockSha256: sha256(await readFile(join(frontend, 'package-lock.json'))),
  threeVersion: JSON.parse(await readFile(join(frontend, 'node_modules/three/package.json'), 'utf8')).version };
const source = { checkoutHead, runner: { path: runnerPath, sha256: runnerSha256 }, node: process.version, installedDependencies };
if (displayMode) {
  const path = 'frontend/scripts/harbor-linux-launch.mjs';
  source.linuxDisplayObserver = { path, sha256: sha256(await readFile(join(checkout, path))) };
}
const gpuBackendPath = 'frontend/scripts/harbor-gpu-backend.mjs';
source.gpuBackend = { path: gpuBackendPath, sha256: sha256(await readFile(join(checkout, gpuBackendPath))) };
const observerPath = join(frontend, 'previews/world-entry-gl-probe.js');
const observerScript = glAttribution ? await readFile(observerPath, 'utf8') : null;
if (observerScript) source.glObserver = { path: 'frontend/previews/world-entry-gl-probe.js',
  bytes: Buffer.byteLength(observerScript), sha256: createHash('sha256').update(observerScript).digest('hex'),
  installation: 'Playwright addInitScript before game modules; existing Three devtools observe event; not compiled into the pinned runtime.' };
const cadencePath = 'frontend/previews/world-entry-cadence-probe.js';
const cadenceScript = frameCadence ? await readFile(join(checkout, cadencePath), 'utf8') : null;
const touchPath = 'frontend/previews/world-entry-touch-probe.js';
const touchScript = touchOrbit ? await readFile(join(checkout, touchPath), 'utf8') : null;
const limitPath = 'frontend/previews/world-entry-frame-limit.js';
const limitScript = frameLimit ? await readFile(join(checkout, limitPath), 'utf8') : null;
if (frameLimit) {
  source.frameLimitObserver = { path: limitPath, sha256: sha256(limitScript) };
  const path = 'frontend/scripts/frame-limit-motion.mjs';
  source.frameLimitMotion = { path, sha256: sha256(await readFile(join(checkout, path))) };
}
const hudRespawn = originalHudRespawn ? await import('./harbor-original-hud-respawn.mjs') : null;
if (hudRespawn) {
  const path = 'frontend/scripts/harbor-original-hud-respawn.mjs';
  source.originalHudRespawnAnalysis = { path, sha256: sha256(await readFile(join(checkout, path))) };
}
if (respawnSwapTrace) {
  for (const name of ['harbor-respawn-swap-capture', 'harbor-respawn-swap', 'harbor-swap-dependency', 'harbor-present-gl', 'harbor-respawn-first-draw']) {
    const path = 'frontend/scripts/' + name + '.mjs';
    source[name] = { path, sha256: sha256(await readFile(join(checkout, path))) };
  }
}
const frameGpuPath = 'frontend/previews/world-entry-frame-gpu.js';
const frameGpuScript = frameDelivery ? await readFile(join(checkout, frameGpuPath), 'utf8') : null;
if (frameDelivery) source.frameGpuObserver = { path: frameGpuPath, sha256: sha256(frameGpuScript) };
if (traceFramePipeline || visualStateAudit) {
  const path = 'frontend/scripts/changed-frame-pipeline.mjs';
  source.framePipelineAnalysis = { path, sha256: sha256(await readFile(join(checkout, path))) };
}
if (traceFramePipeline) {
  const queuePath = 'frontend/scripts/changed-frame-webgl-queue.mjs';
  source.frameQueueAnalysis = { path: queuePath, sha256: sha256(await readFile(join(checkout, queuePath))) };
}
if (visualStateAudit) {
  for (const name of ['harbor-host-clock', 'harbor-visual-state']) {
    const path = 'frontend/scripts/' + name + '.mjs';
    source[name] = { path, sha256: sha256(await readFile(join(checkout, path))) };
  }
}
if (drawSchedulerAudit) {
  for (const name of ['harbor-draw-scheduler', 'harbor-draw-decisions', 'harbor-draw-ack']) {
    const path = 'frontend/scripts/' + name + '.mjs';
    source[name] = { path, sha256: sha256(await readFile(join(checkout, path))) };
  }
}
if (touchOrbit) {
  for (const [key, path] of Object.entries({ touchObserver: touchPath, touchAnalysis: 'frontend/scripts/touch-orbit.mjs',
    touchPresentation: 'frontend/scripts/orbit-presentation.mjs' }))
    source[key] = { path, sha256: sha256(await readFile(join(checkout, path))) };
}
if (inputLatency) {
  for (const name of ['input-latency-controls', 'input-latency-trace', 'input-workload']) {
    const path = 'frontend/scripts/' + name + '.mjs';
    source[name] = { path, sha256: sha256(await readFile(join(checkout, path))) };
  }
  const path = 'frontend/scripts/chromium-input-route.sh';
  source.inputRouteLauncher = { path, sha256: sha256(await readFile(join(checkout, path))) };
}
if (frameCadence) {
  source.cadenceObserver = { path: cadencePath, bytes: Buffer.byteLength(cadenceScript), sha256: sha256(cadenceScript) };
  const helper = 'frontend/scripts/recovery-frame-cadence.mjs';
  source.cadenceAnalysis = { path: helper, sha256: sha256(await readFile(join(checkout, helper))) };
  if (nativeCadence) {
    const helper = 'frontend/scripts/recovery-native-trace.mjs';
    source.nativeTrace = { path: helper, sha256: sha256(await readFile(join(checkout, helper))) };
    const drawControl = 'frontend/scripts/recovery-draw-control.mjs';
    source.drawControl = { path: drawControl, sha256: sha256(await readFile(join(checkout, drawControl))) };
  }
}
const mapSource = join(checkout, 'avenlab-server/src/assets/blocks/harbor_gate_colliders.json');
const mapBytes = await readFile(mapSource);
source.map = { bytes: mapBytes.length, sha256: createHash('sha256').update(mapBytes).digest('hex') };
// HarborStreet selects the narrow and wide models. Verify the full LOD
// chains before advertising them in the release compiled into the browser.
source.roads = [];
if (args.includes('--road-models')) {
  const catalog = JSON.parse(await readFile(join(checkout, 'avenlab-server/src/assets/roads/road-colliders.json')));
  for (const id of ['road_narrow', 'road_wide']) {
    const road = catalog.assets.find(asset => asset.id === id);
    assert.deepEqual(road?.lods.map(entry => entry.lod), [0, 1, 2], 'Expected all Harbor LODs for ' + id);
    for (const { url, sha256: expected } of road.lods) {
      assert(/^\/models\/roads\/Road_\w+\/Road_\w+_LOD[012]\.glb$/.test(url), 'Unexpected road path ' + url);
      const bytes = await readFile(join(frontend, 'public', url));
      assert.equal(bytes.toString('ascii', 0, 4), 'glTF', 'Materialize the road LFS asset at ' + url);
      const digest = sha256(bytes);
      assert.equal(digest, expected, 'Road model disagrees with the collision catalog at ' + url);
      source.roads.push({ url, sha256: digest, bytes: bytes.length });
    }
  }
}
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
const bundleHashes = async (directory = dist, entries = {}) => {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await bundleHashes(path, entries);
    else if (entry.isFile()) entries[path.slice(dist.length + 1)] = createHash('sha256').update(await readFile(path)).digest('hex');
  }
  return Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b)));
};
const release = { id: 'local-world-entry-audit', paths: {
  '/models/vehicles/land/sports-cars/brz/model.glb': true,
  ...Object.fromEntries(source.roads.map(({ url }) => [url, true])),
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
    // Vite inlines this nested CSS import without giving it a Rollup module ID.
    // The shifter comparison needs the gate's sizing rules alongside its component.
    for (const path of ['frontend/src/ui/Cockpit/styles/mechanical.css', 'frontend/src/ui/drivingHud.css'])
      inputs[path] = sha256(await readFile(join(checkout, path)));
    await writeFile(join(output, 'build-sources.json'), JSON.stringify(inputs, null, 2));
  } }],
  build: { lib: { entry: join(frontend, 'previews/world-entry-audit.tsx'), formats: ['es'],
    fileName: () => 'runtime.js', cssFileName: 'runtime' }, outDir: dist, emptyOutDir: true,
    copyPublicDir: false, minify: false, target: 'esnext' } });
await writeFile(join(output, 'build-output.json'), JSON.stringify(await bundleHashes(), null, 2));
}
const sourceReceipt = await readFile(join(output, 'build-sources.json'));
const outputReceipt = await readFile(join(output, 'build-output.json'));
const inputs = JSON.parse(sourceReceipt);
if (args.includes('--reuse-build')) {
  assert.deepEqual(await bundleHashes(), JSON.parse(outputReceipt), 'The emitted audit bundle must still match its build receipt');
  if (!args.includes('--pinned-build')) for (const [path, hash] of Object.entries(inputs))
    assert.equal(sha256(await readFile(join(checkout, path))), hash, 'Rebuild the audit after changing ' + path);
}
source.build = { kind: args.includes('--pinned-build') ? 'pinned-bundle' : args.includes('--reuse-build') ? 'current-checkout' : 'fresh-build',
  inputs: Object.keys(inputs).length, receiptSha256: sha256(JSON.stringify(inputs)),
  sourceReceiptSha256: sha256(sourceReceipt), bundleReceiptSha256: sha256(outputReceipt) };
const reference = option('--verify-production-ref');
if (reference) {
  const commit = git('rev-parse', '--verify', '--end-of-options', reference + '^{commit}');
  const harnessInputs = [], productionInputs = [];
  for (const [path, compiledSha256] of Object.entries(inputs)) {
    // Compare immutable Git blob bytes, not HEAD identity or a mutable checkout.
    // An audit-only PR may add the observer/workflow without changing runtime.
    const referenceSha256 = sha256(gitBytes('cat-file', 'blob', commit + ':' + path));
    if (path === 'frontend/previews/world-entry-audit.tsx') {
      const currentSha256 = sha256(await readFile(join(checkout, path)));
      harnessInputs.push({ path, compiledSha256, referenceSha256, currentSha256,
        identicalToReference: compiledSha256 === referenceSha256, identicalToCheckout: compiledSha256 === currentSha256 });
    } else {
      assert.equal(compiledSha256, referenceSha256, 'The compiled production input must match the explicit reference: ' + path);
      productionInputs.push(path);
    }
  }
  source.build.productionParity = { commit, verifiedInputs: productionInputs.length, harnessInputs,
    runner: { path: runnerPath, referenceSha256: sha256(gitBytes('cat-file', 'blob', commit + ':' + runnerPath)), currentSha256: runnerSha256 },
    note: 'Every compiled nonharness input is compared with the named immutable Git blobs; build/checkout HEAD may differ by audit-only changes. Observer, runner and served HTML have separate receipts.' };
}
if (!args.includes('--reuse-build')) {
  source.build.provenance = { buildHead: checkoutHead, roads: source.roads, node: process.version, runnerSha256, installedDependencies,
    sourceBase: source.build.productionParity?.commit ?? null, sourceReceiptSha256: source.build.sourceReceiptSha256,
    bundleReceiptSha256: source.build.bundleReceiptSha256, createdAt: new Date().toISOString() };
  await writeFile(join(output, 'build-provenance.json'), JSON.stringify(source.build.provenance, null, 2));
} else {
  const recorded = await readFile(join(output, 'build-provenance.json'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  source.build.provenance = recorded ? JSON.parse(recorded) : null;
  assert.deepEqual(source.build.provenance?.roads ?? [], source.roads, 'Road fixtures differ from the compiled release. Rebuild with matching --road-models settings.');
  if (source.build.provenance) {
    assert.equal(source.build.provenance.sourceReceiptSha256, source.build.sourceReceiptSha256, 'Build provenance must match the compiled source receipt');
    assert.equal(source.build.provenance.bundleReceiptSha256, source.build.bundleReceiptSha256, 'Build provenance must match the emitted bundle receipt');
  }
}
if (args.includes('--build-only')) {
  await writeFile(join(output, 'source-verification.json'), JSON.stringify(source, null, 2));
  process.exit(0);
}
const shell = (await readFile(join(frontend, 'previews/world-entry-audit.html'), 'utf8'))
  .replace('./world-entry-audit.tsx', '/runtime.js').replace('</head>', '<link rel="stylesheet" href="/runtime.css"></head>');
source.servedHtml = { bytes: Buffer.byteLength(shell), sha256: createHash('sha256').update(shell).digest('hex') };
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
const suppliedPlaywright = option('--playwright-module');
const playwrightModule = suppliedPlaywright
  ? (suppliedPlaywright.startsWith('file:') ? suppliedPlaywright : pathToFileURL(resolve(suppliedPlaywright)).href)
  : process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES
    ? pathToFileURL(join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright/index.mjs')).href : 'playwright';
const playwrightUrl = import.meta.resolve(playwrightModule);
const playwrightPackage = JSON.parse(await readFile(join(dirname(fileURLToPath(playwrightUrl)), 'package.json'), 'utf8'));
assert(['playwright', 'playwright-core'].includes(playwrightPackage.name), 'The supplied module must belong to an installed Playwright package');
const { chromium } = await import(playwrightUrl);
const gpuLaunch = gpuLaunchOptions(gpuBackend);
const displayLaunch = linuxDisplay?.linuxDisplayOptions(displayMode);
const launchOptions = { executablePath: option('--chromium', process.env.CHROME_BIN), headless: displayLaunch?.headless ?? true,
  ...(gpuLaunch.ignoreDefaultArgs ? { ignoreDefaultArgs: gpuLaunch.ignoreDefaultArgs } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage', ...(inputLatency ? ['--enable-automation'] : []),
    ...(multiprocess ? [] : ['--single-process', '--no-zygote']), ...gpuLaunch.args, ...(displayLaunch?.args ?? []),
    ...(respawnGlCalls ? ['--enable-gpu-service-tracing'] : [])] };
// BrowserServer exposes the actual child process without private Playwright
// properties, so native process loss is distinguishable from an app exception.
const browserServer = deathDiagnostics ? await chromium.launchServer(launchOptions) : null;
const browser = browserServer ? await chromium.connect(browserServer.wsEndpoint()) : await chromium.launch(launchOptions);
// Single-process Chromium must retain one context between fixture pages.
const context = await browser.newContext({ deviceScaleFactor: 1 });
const report = { source, release, environment: { node: process.version, playwright: playwrightPackage.version,
  playwrightPackage: playwrightPackage.name, chromium: browser.version(), chromiumArguments: launchOptions.args,
  gpu: { requested: gpuBackend, gameplay: null, rendererKind: 'unknown', chromium: null, hardwareVerified: false, appleVirtualMetalVerified: false },
  threeInstalled: installedDependencies.threeVersion, threeAtBuild: source.build.provenance?.installedDependencies?.threeVersion ?? null,
  checkoutHead, buildHead: source.build.provenance?.buildHead ?? null, productionBase: source.build.productionParity?.commit ?? null }, cases: [], errors: [], injectedFailureErrors: [], unavailableAssets: [], console: [], requests: [], crashed: false };
if (deathDiagnostics) report.deathAudit = { observeOnly: observeDeath, deviations: [], gestures: [],
  settings: { dpr: Number(option('--dpr', '1')), synchronousGpu: args.includes('--sync-gpu'),
    assetDelayMs: Number(option('--asset-delay', '0')), screenshots: !args.includes('--no-screenshots'),
    cameraAdjustmentCases: args.includes('--camera-adjustment'), postAuditCaptures: reviewCaptures,
    coldFirstRecoveryOnly: coldRecovery, touchOrbit, firstExterior, inputLatency, multiprocess, routeChallenge, visualStateAudit,
    ...(drawSchedulerAudit ? { drawSchedulerAudit: true } : {}),
    ...(frameLimit ? { frameLimit } : {}),
    ...(originalHudRespawn ? { originalHudRespawn: true } : {}),
    ...(respawnSwapTrace ? { respawnSwapTrace: true, respawnGlCalls } : {}),
    ...(traceFramePipeline ? { frameDelivery, drainFrameBacklog, framePipelineOnly } : {}), frameCadence, nativeCadence, glAttribution, rainBeforeImpact, weatherFirstUse, verifyPreparedWeather },
  environment: 'Controlled transport and motion in Chromium. Graphics details are in environment.gpu. Timing measures this host.' };
let activePage, nativeTrace, touchAudit, orbitPresentation, respawnSwapCapture, inputEnvironment, preSwipeClock;
const hostClock = visualStateAudit ? await import('./harbor-host-clock.mjs') : null;
const motionCaptures = [];
const limitCheckpoints = [];
let closingBrowser = false;
let memoryTimer;
let diagnosticsFrozen = false;
if (browserServer) {
  const process = browserServer.process();
  report.browserProcess = { pid: process.pid, peakRssKiB: 0, samples: [] };
  process.once('exit', (code, signal) => { report.browserProcess.exit = { code, signal, intentional: closingBrowser, at: Date.now() }; });
  memoryTimer = setInterval(async () => {
    const status = await readFile(`/proc/${process.pid}/status`, 'utf8').catch(() => null);
    const rss = status && /VmRSS:\s+(\d+)\s+kB/.exec(status);
    if (!rss) return;
    const value = Number(rss[1]); report.browserProcess.peakRssKiB = Math.max(report.browserProcess.peakRssKiB, value);
    if (report.browserProcess.samples.length === 600) report.browserProcess.samples.shift();
    report.browserProcess.samples.push({ at: Date.now(), rssKiB: value });
  }, 1000);
}
browser.on('disconnected', () => { if (!closingBrowser) report.browserDisconnected = {
  at: Date.now(), operation: report.deathAudit?.operation ?? report.cases.at(-1)?.name ?? 'startup' }; });
const summarizeDiagnostics = trace => {
  const statistics = values => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    const percentile = fraction => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)] : null;
    return { samples: sorted.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), max: sorted.at(-1) ?? null };
  };
  const authored = new Set(report.cases.flatMap(item => item.state.layoutInstances?.map(mesh => mesh.id) ?? []));
  return trace.marks.map((mark, index) => {
    const end = trace.marks[index + 1]?.at ?? Infinity;
    const frames = trace.frames.filter(frame => frame.at >= mark.at && frame.at < end);
    const beats = trace.heartbeats.filter(at => at >= mark.at && at < end);
    const writes = Object.entries(trace.instanceWrites[mark.phase] ?? {}).filter(([id]) => authored.has(id));
    return { phase: mark.phase, frames: frames.length,
      firstRenderDelayMs: frames.length ? frames[0].at - mark.at : null,
      firstCompleteFrameDelayMs: frames.length ? frames[0].finishedAt - mark.at : null,
      frameGapMs: statistics(frames.slice(1).map((frame, i) => frame.at - frames[i].at)),
      renderDurationMs: statistics(frames.map(frame => frame.finishedAt - frame.at)),
      ...(glAttribution ? { submissionDurationMs: statistics(frames.map(frame => frame.submittedAt - frame.at)),
        finishWaitMs: statistics(frames.map(frame => frame.finishedAt - frame.submittedAt)) } : {}),
      heartbeatGapMs: statistics(beats.slice(1).map((at, i) => at - beats[i])),
      longTasks: trace.longTasks.filter(task => task.at >= mark.at && task.at < end),
      sceneIds: [...new Set(frames.map(frame => frame.scene))],
      cameraIds: [...new Set(frames.map(frame => frame.cameraId))],
      rosterIds: [...new Set(frames.map(frame => frame.roster))],
      avatarIds: [...new Set(frames.map(frame => frame.avatar))],
      coveredFrames: frames.filter(frame => frame.covered).length,
      disconnectedFrames: frames.filter(frame => !frame.connected).length,
      authoredInstanceWrites: writes.reduce((sum, [, value]) => ({ matrices: sum.matrices + value.matrices,
        colors: sum.colors + value.colors }), { matrices: 0, colors: 0 }),
      resources: trace.resources.filter(resource => resource.at >= mark.at && resource.at < end) };
  });
};
const checkpointDiagnostics = async () => {
  if (!deathDiagnostics || diagnosticsFrozen || !activePage || activePage.isClosed()) return;
  try {
    const trace = await activePage.evaluate(() => {
      const result = window.audit.diagnostics();
      if (result && window.auditGL) result.glAttribution = window.auditGL.snapshot();
      return result;
    });
    if (trace) {
      // Join the injected observer with the original, unchanged fixture trace.
      // No diagnostics snapshots are taken inside a GL call or draw callback.
      const passes = new Map(trace.glAttribution?.passes.map(pass => [pass.id, pass]) ?? []);
      for (const pass of passes.values()) {
        if (pass.main) {
          const frame = trace.frames.find(frame => frame.cameraId === pass.camera && frame.at >= pass.at && frame.at <= pass.endedAt);
          if (frame) {
            pass.render = frame.render; pass.mode = frame.mode;
            if (Number.isFinite(pass.submittedAt)) frame.submittedAt = pass.submittedAt;
          }
        } else {
          const parent = passes.get(pass.parent); pass.render = parent?.render; pass.mode = parent?.mode ?? pass.mode;
        }
      }
      report.deathAudit.trace = trace; report.deathAudit.summary = summarizeDiagnostics(trace);
    }
  } catch (error) { report.deathAudit.traceError = String(error); }
};

function verifyWeatherReplay(profile) {
  // Join the first use in the full registry to the timed draw. A forecast,
  // visible mesh or a later draw of an already used program cannot satisfy it.
  const targets = rainBeforeImpact ? [
    ['world-rain', 'rain-preparation', false],
    ['world-rain', 'rain-preparation', true],
  ] : [
    ['world-rain', 'defeat-mouse-orbit', true],
    ['world-rain', 'confirmed-recovery-1', false],
    ['storm-lightning', 'weather-strike', true],
  ];
  const receipts = targets.map(([mesh, phase, canvas]) => {
    const uses = Object.entries(profile.draws).filter(([, draw]) => draw.name === mesh)
      .flatMap(([draw, owner]) => Object.values(owner.weatherFirstUses ?? {}).map(use => ({ draw, program: use.program, use })))
      .filter(({ use }) => (use.target === null) === canvas)
      .sort((a, b) => a.use.at - b.use.at);
    const first = uses[0], label = mesh + ' ' + (canvas ? 'canvas' : 'mirror');
    assert.equal(first?.use.phase, phase, label + ' first draws during ' + phase);
    const pass = profile.passes.find(pass => pass.phase === phase && pass.main === canvas &&
      pass.target === first.use.target && pass.camera === first.use.camera &&
      pass.at <= first.use.at && first.use.at <= pass.endedAt &&
      pass.weatherDraws.some(draw => draw.draw === first.draw && draw.program === first.program));
    assert(pass && Number.isInteger(pass.render), label + ' first submission has timed weather calls and a matching world frame');
    if (!canvas) {
      assert.equal(pass.cameraName, 'driver-rear-exterior-camera', 'the BRZ rear-view camera drew the offscreen rain');
      assert(profile.passes.some(parent => parent.id === pass.parent && parent.main &&
        parent.mode === 'FIRST_PERSON'), 'the first offscreen rain draw belongs to a first-person frame');
    }
    const submission = pass.weatherDraws.find(draw => draw.draw === first.draw && draw.program === first.program);
    const program = profile.programs[first.program];
    if (verifyPreparedWeather) {
      assert(submission.nativeDraws > 0, label + ' issues a real native drawing command');
      assert(program?.covered && !program.draw && program.target === null,
        label + ' uses the native handle created on the canvas under the entry cover');
      assert(program.firstInfoLog?.covered && program.firstInfoLog.at + program.firstInfoLog.ms <= submission.at,
        label + ' deferred program initialization completed under the cover before this draw');
      for (const method of ['getProgramInfoLog', 'getShaderInfoLog'])
        assert.equal(submission.calls[method]?.calls ?? 0, 0, label + ' first draw has no ' + method);
    }
    return { mesh, phase, program: first.program, pass: pass.id, render: pass.render, canvas,
      at: submission.at, drawMs: submission.ms, nativeDraws: submission.nativeDraws,
      infoLogs: submission.calls, createdAt: program?.at, coveredInfoLog: program?.firstInfoLog };
  });
  assert(receipts[0].at < receipts[1].at, 'the two first rain draws occur in the requested target order');
  if (verifyPreparedWeather) assert.equal(receipts[0].program, receipts[1].program,
    'both rain views use the same prepared native program');
  return receipts;
}
try {
  // Keep the browser's graphics status even if the fixture never creates its
  // first gameplay context. Only an observed game context can qualify a run.
  if (gpuBackend !== 'swiftshader') {
    report.environment.gpu = await inspectGpuBackend(browser, null, gpuBackend);
    checkGpuStartup(report.environment.gpu);
  }
  const query = new URLSearchParams({ dpr: option('--dpr', '1') });
  if (args.includes('--sync-gpu')) query.set('sync_gpu', '1');
  if (deathDiagnostics) query.set('death_audit', '1');
  if (frameCadence) query.set('frame_cadence', '1');
  if (touchOrbit) query.set('touch_orbit', '1');
  if (originalHudRespawn) query.set('original_hud_respawn', '1');
  if (frameLimit) query.set('frame_limit', frameLimit);
  if (frameCadence || touchOrbit || weatherFirstUse || verifyPreparedWeather) query.set('weather_first_use', '1');
  const address = `http://127.0.0.1:${server.address().port}/?${query}`;
  if (!coldRecovery) {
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
    if (!args.includes('--no-screenshots')) await failedEntry.screenshot({ path: join(output, 'world-chunk-failure.png') });
    await failedEntry.close();
    console.log('world-chunk-failure: returned to Reload game with the admitted body intact');
  }
  const page = await context.newPage();
  activePage = page;
  if (verifyPassiveHud) {
    const path = 'frontend/previews/world-entry-passive-hud.js';
    const script = await readFile(join(checkout, path), 'utf8');
    source.passiveHudObserver = { path, sha256: sha256(script) };
    await page.addInitScript({ content: script });
  }
  if (verifyForwardBoxes) {
    const path = 'frontend/previews/world-entry-forward-boxes.js';
    const script = await readFile(join(checkout, path), 'utf8');
    source.forwardBoxProbe = { path, sha256: sha256(script) };
    await page.addInitScript({ content: script });
  }
  if (limitScript) await page.addInitScript({ content: limitScript });
  if (touchScript) await page.addInitScript({ content: traceFramePipeline
    ? 'window.auditFramePipeline = true;\n' + touchScript : touchScript });
  if (frameDelivery) await page.addInitScript({ content: `window.auditFrameBacklogDrain = ${drainFrameBacklog};\n${frameGpuScript}` });
  if (cadenceScript) await page.addInitScript({ content: cadenceScript });
  const cadenceSession = frameCadence ? await openCadenceSession(context, page) : null;
  if (nativeCadence) {
    const { openRecoveryNativeTrace } = await import('./recovery-native-trace.mjs');
    nativeTrace = await openRecoveryNativeTrace(page);
  }
  const windows = [];
  const cadenceWindow = async (phase, mode, defeated) => {
    windows.push(await measureCadenceWindow(page, cadenceSession, phase, mode, defeated));
  };
  if (observerScript) await page.addInitScript({ content: observerScript });
  await page.setViewportSize(coldRecovery ? { width: 844, height: 390 } : { width: 1024, height: 576 });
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
  if (glAttribution) await page.evaluate(() => {
    if (!window.auditGL) throw Error('The opt-in GL observer did not install before the game modules.');
    window.auditGL.bind(window.audit.diagnostics());
  });
  console.log('Fixture transport initialized');
  const capture = async name => {
    if (deathDiagnostics) report.deathAudit.operation = 'capture:' + name;
    const state = await page.evaluate(() => window.audit.state());
    report.cases.push({ name, state });
    await checkpointDiagnostics();
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
    console.log(name, JSON.stringify({ renders: state.renders, cameraMode: state.cameraMode,
      camera: state.camera, body: state.body, eye: state.eye, loading: state.loading,
      cockpit: state.cockpit.active, fatal: state.fatal, renderer: state.renderer }));
    if (!args.includes('--no-screenshots')) await page.screenshot({ path: join(output, name + '.png'), timeout: 60000 });
    return state;
  };
  await page.waitForFunction(() => window.audit.state().renders >= 3 || window.audit.state().fatal, null, { timeout: 180000 });
  await capture('entry-first-frames');
  await page.waitForFunction(() => { const state = window.audit.state(); return state.eye && state.cockpit.console && !state.loading && state.reveals.length || state.fatal; }, null, { timeout: 180000 });
  const ready = await capture('entry-ready');
  if (displayMode)
    report.environment.linuxDisplay = await linuxDisplay.inspectLinuxDisplay(displayMode, browser, page, browserServer.process().pid);
  const observedGpu = await inspectGpuBackend(browser, page, gpuBackend);
  // Preserve the earlier browser evidence if the page or GPU process was lost.
  if (gpuBackend !== 'swiftshader') observedGpu.atLaunch = report.environment.gpu;
  report.environment.gpu = observedGpu;
  assert(!ready.fatal, 'production world must not enter the application error fallback');
  requireRequestedGpuBackend(report.environment.gpu);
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
  const settle = async (frames = 4) => {
    if (frameCadence || touchOrbit) { await page.evaluate(count => window.audit.waitForRenders(count), frames); return; }
    const rendered = (await page.evaluate(() => window.audit.state())).renders;
    await page.waitForFunction(({ count, frames }) => window.audit.state().renders >= count + frames,
      { count: rendered, frames }, { timeout: 120000 });
  };
  if (!coldRecovery) {
    if (deathDiagnostics) await page.evaluate(() => window.audit.mark('steady-world'));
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
  }
  if (args.includes('--camera-adjustment')) {
    if (deathDiagnostics) await page.evaluate(() => window.audit.mark('camera-adjustment'));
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
    assert.deepEqual(cancelled.projection.view, original.projection.view, 'Cancel restores the original driver framing');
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
  if (rainBeforeImpact) {
    if (verifyPreparedWeather) {
      // The reveal can flush consecutive queued frames inside the 50 ms
      // mirror interval. Let the clear cockpit settle before seeking rain.
      // Keep the real capture gate and verify both first submissions below.
      await settle();
      const clear = await page.evaluate(() => window.audit.state());
      assert(clear.cameraMode === 'FIRST_PERSON' && clear.mirror && !clear.weather.visible && !ready.weather.visible,
        'the controlled cockpit stays clear through the first settled mirror frames');
      const rainSeek = await page.evaluate(() => window.audit.weatherFirstUse('rain', 'rain-preparation'));
      report.deathAudit.weatherReplay = { clearRender: clear.renders, rainSeek };
    } else await page.evaluate(() => { window.audit.mark('rain-preparation'); window.audit.rain(); });
    await settle();
    const wet = await page.evaluate(() => window.audit.state());
    assert.equal(wet.cameraMode, 'FIRST_PERSON', 'explicit rain preparation keeps the seated view');
    assert(wet.weather.rain > .5 && wet.weather.visible, 'explicit rain preparation draws sustained production rain');
    report.deathAudit.rainPreparation = { render: wet.renders, mode: wet.cameraMode, weather: wet.weather };
  }
  if (deathDiagnostics) await page.evaluate(() => window.audit.mark('alive-before-impact'));
  await page.evaluate(() => window.audit.fullSpeed());
  await settle(deathDiagnostics ? 12 : 4); const fast = await capture('full-speed-first-person');
  const drivingHud = originalHudRespawn ? await page.evaluate(() => window.audit.originalHudState()) : null;
  let measuredRespawn;
  if (nativeTrace) await nativeTrace.start();
  if (frameCadence) await cadenceWindow('cadence-driving', 'FIRST_PERSON', false);
  assert(fast.canDrive && !fast.health.defeated, 'the driving scene is live before the impact');
  if (weatherFirstUse) assert(!fast.weather.visible, 'the controlled drive stays clear before rain onset');
  if (rainBeforeImpact) {
    assert.equal(fast.cameraMode, 'FIRST_PERSON', 'the rainy impact starts in the seated view');
    assert(fast.weather.rain > .5 && fast.weather.visible, 'the full-speed state is actually raining');
  }
  const assertLiveCockpit = (state, label) => {
    assert(!state.fatal && state.screen === 'sandbox' && !state.loading, label + ': the production world remains mounted');
    if (state.health?.defeated && state.cameraMode === 'DEFAULT') {
      assert(state.camera.every(Number.isFinite) && state.cameraDistance > 3 && state.cameraDistance < 35,
        label + ': recovery orbit remains attached to the actual wreck');
      assert(state.eye && state.avatar?.visible, label + ': recovery retains the actual driver');
      assert.equal(state.windshieldCount, 1, label + ': recovery keeps one windshield owner');
      assert.equal(state.legacyWheels, 0, label + ': recovery cannot expose legacy driving controls');
      return;
    }
    assert.equal(state.cameraMode, 'FIRST_PERSON', label + ': first-person mode is preserved');
    assert(state.camera.every(Number.isFinite) && state.cameraDistance < 3, label + ': camera stays at the actual body');
    assert(state.eye && state.avatar?.visible && state.cockpit.active && state.cockpit.instruments,
      label + ': the real hero and integrated instruments retain ownership');
    assert.equal(state.windshieldCount, 1, label + ': no duplicate windshield');
    assert.equal(state.legacyWheels, 0, label + ': no old wheel reappears');
  };
  const expectation = (condition, message) => {
    if (!condition) report.deathAudit.deviations.push(message);
  };
  const orbitState = (state, label) => {
    assert(state.connected, label + ': defeat is not a transport disconnect');
    expectation(state.cameraMode === 'DEFAULT' && state.cameraDistance > 3,
      label + ': temporary exterior orbit is available');
    expectation(state.cameraActionDisabled === false, label + ': recovery camera action remains usable');
    assert.equal(state.identities.scene, fast.identities.scene, label + ': scene stays mounted');
    assert.equal(state.identities.roster, fast.identities.roster, label + ': vehicle roster stays mounted');
    assert.equal(state.identities.avatar, fast.identities.avatar, label + ': driver stays mounted');
  };
  const dragDuringRecovery = async kind => {
    report.deathAudit.operation = kind + '-recovery-drag';
    const rainSeek = await page.evaluate(async ({ kind, seekRain }) => {
      const phase = 'defeat-' + kind + '-orbit';
      const receipt = seekRain ? await window.audit.weatherFirstUse('rain', phase) : null;
      if (!seekRain) window.audit.mark(phase);
      window.audit.drift(1);
      return receipt;
    }, { kind, seekRain: weatherFirstUse && kind === 'mouse' });
    if (rainSeek) report.deathAudit.weatherReplay = { rainSeek };
    const point = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      for (const y of [60, 100, 140, 180]) for (const x of [160, 280, 400, 520])
        if ([0, 55, 110].every(dx => document.elementFromPoint(x + dx, y + dx / 5.5) === canvas)) return { x, y };
      return null;
    });
    assert(point, kind + ': recovery leaves a real bare-canvas drag region');
    const before = await page.evaluate(() => window.audit.state());
    await checkpointDiagnostics();
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
    let touch;
    if (kind === 'mouse') {
      await page.mouse.move(point.x, point.y); await page.mouse.down();
      await page.mouse.move(point.x + 110, point.y + 20, { steps: 6 });
    } else {
      touch = await context.newCDPSession(page);
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      const contact = (x, y) => [{ x, y, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: contact(point.x, point.y) });
      for (let step = 1; step <= 6; step++) await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: contact(point.x + 110 * step / 6, point.y + 20 * step / 6) });
    }
    await settle(8);
    const held = await page.evaluate(() => window.audit.state());
    if (kind === 'mouse') await page.mouse.up();
    else {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await touch.detach();
    }
    const relative = state => state.camera.map((value, index) => value - state.body[index]);
    const beforeOffset = relative(before), afterOffset = relative(held);
    const orbitDistance = Math.hypot(...afterOffset.map((value, index) => value - beforeOffset[index]));
    const lookDistance = Math.hypot(...held.look.map((value, index) => value - before.look[index]));
    const motion = Math.hypot(...held.body.map((value, index) => value - before.body[index]));
    report.deathAudit.gestures.push({ kind, point, orbitDistance, lookDistance, motion,
      before: { tick: before.tick, camera: before.camera, body: before.body, mode: before.cameraMode },
      held: { tick: held.tick, camera: held.camera, body: held.body, mode: held.cameraMode } });
    orbitState(held, kind + ' drag');
    expectation(held.cameraMode === 'DEFAULT' && orbitDistance > .1 && lookDistance > .01,
      kind + ': a real browser drag orbits the wreck');
    assert(held.tick > before.tick && held.renders > before.renders && motion > .05,
      kind + ': confirmed moving world and rendered frames continue while defeated');
    assert.equal(held.input.throttle, 0, kind + ': recovery gestures cannot drive');
    assert.equal(held.input.steer, 0, kind + ': recovery gestures cannot steer');
    await capture('defeat-' + kind + '-orbit');
    await page.evaluate(() => window.audit.drift(0));
  };
  if (touchOrbit) {
    const { openTouchOrbit } = await import('./touch-orbit.mjs');
    const { startOrbitPresentation } = await import('./orbit-presentation.mjs');
    touchAudit = await openTouchOrbit(context, page, firstExterior, inputLatency, visualStateAudit);
    if (respawnSwapTrace) {
      const { openRespawnSwapCapture } = await import('./harbor-respawn-swap-capture.mjs');
      respawnSwapCapture = openRespawnSwapCapture(output);
    }
    orbitPresentation = await startOrbitPresentation(page, { inputLatency, frameDelivery: traceFramePipeline, frameGpuObserved: frameDelivery, visualStateAudit, drawSchedulerAudit, respawnSwapCapture });
    if (hostClock) preSwipeClock = await hostClock.sampleHarborHostClock(page);
  }
  async function captureMotion(view) {
    if (!frameLimit) return;
    const status = await page.evaluate(() => {
      const { mode, counters, submitted, skipped, failures } = window.auditFrameLimit.snapshot();
      return { mode, counters, submitted, skipped, failures };
    });
    limitCheckpoints.push({ beforeMotion: view, ...status });
    const { captureFrameLimitMotion } = await import('./frame-limit-motion.mjs');
    motionCaptures.push(await captureFrameLimitMotion(context, page, touchAudit.snapshot().point, view));
  }
  const finishTouchAudit = async () => {
    const data = touchAudit.report(wreckTouchOnly);
    const postSwipeClock = hostClock ? await hostClock.sampleHarborHostClock(page) : null;
    if (frameLimit) {
      data.frameLimit = await page.evaluate(() => window.auditFrameLimit.snapshot());
      data.frameLimitCheckpoints = limitCheckpoints;
      data.frameLimitMotionCapture = motionCaptures;
    }
    if (frameDelivery) {
      const { summarizeFrameGpu } = await import('./touch-orbit.mjs');
      data.frameGpu = { drainRequested: drainFrameBacklog, trials: data.trials.map((trial, i) =>
        summarizeFrameGpu(trial, data.captures[i], drainFrameBacklog)) };
    }
    let reference;
    // The trace-only baselines also measure the empty canvas. End the WebGL
    // trials in their original document while its compositor still exists.
    if (inputLatency && !wreckTouchOnly && !frameDelivery && !frameLimit) {
      // The game, connection, road and render checks have finished. Preserve
      // the final world diagnostics before replacing its document.
      diagnosticsFrozen = true;
      const { measureEmptyCanvas } = await import('./input-latency-controls.mjs');
      reference = await measureEmptyCanvas(page, data.point, data.dx, inputEnvironment.canvas);
    }
    const trials = reference ? [...data.trials, reference.trial] : data.trials;
    const captures = reference ? [...data.captures, reference.capture] : data.captures;
    const marks = measuredRespawn ? hudRespawn.respawnFrameMarks(measuredRespawn.capture.frames) : [];
    const presentation = await orbitPresentation.finish(trials, captures, frameLimit ? motionCaptures : null, marks, measuredRespawn?.capture.previousWreck);
    if (measuredRespawn) {
      const native = presentation.originalHudRespawn;
      report.deathAudit.originalHudRespawn = hudRespawn.summarizeOriginalHudRespawn(measuredRespawn, native?.cases, native?.pipelines, native?.previousWreck);
      if (respawnSwapCapture) {
        const { analyzeRespawnSwapTrace } = await import('./harbor-respawn-swap.mjs');
        const capture = respawnSwapCapture.receipt();
        const { analyzeHarborFirstDraw } = await import('./harbor-respawn-first-draw.mjs');
        const recovery = report.deathAudit.originalHudRespawn;
        const tracePath = join(output, capture.path);
        const control = displayMode && reference ? {
          trial: reference.trial,
          presentation: presentation.cases.find(row => row.label === reference.trial.label),
          pipeline: presentation.changedFramePipeline.cases.find(row => row.label === reference.trial.label),
        } : undefined;
        const analysis = await analyzeRespawnSwapTrace(tracePath, recovery, control);
        if (capture.complete && capture.dataLossOccurred === false)
          analysis.firstDraw = await analyzeHarborFirstDraw(tracePath, recovery, analysis);
        report.deathAudit.respawnSwapTrace = { capture, analysis };
      }
    }
    if (hostClock) presentation.hostClock = hostClock.summarizeHarborHostClock(
      preSwipeClock, postSwipeClock, data.trials, data.captures, presentation.cases);
    const routes = presentation.inputLatency?.routes;
    const routeVerified = inputEnvironment?.syntheticPointerActionsEnabled === true &&
      routes?.syntheticGestureRuns > 0 && routes?.syntheticPlatformDispatches > 0;
    report.deathAudit.touchOrbitTrials = data.trials;
    await writeFile(join(output, 'touch-orbit.json'), JSON.stringify({ source, environment: report.environment,
      settings: report.deathAudit.settings, ...data, ...(inputLatency ? { inputControls: { ...inputEnvironment, reference,
        ...(routeChallenge ? { routeVerified } : {}) } } : {}),
      presentation }, null, 2));
    if (routeChallenge) assert(routeVerified, 'Route challenge requires an explicitly enabled and traced synthetic gesture path');
  };
  const compareHudLayout=async(label)=>{
    const c=await context.newCDPSession(page),rows=[];
    try{
      await page.evaluate(()=>window.hudLayoutProof.freeze());
      for(const [i,mode] of ['active','old','old','active'].entries()){
        const state=await page.evaluate(mode=>window.hudLayoutProof.choose(mode),mode);
        await new Promise(resolve=>setTimeout(resolve,180));
        const {root}=await c.send('DOM.getDocument'),node=await c.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.hud-top-left .instrument-hud'});
        const ax=await c.send('Accessibility.getPartialAXTree',{nodeId:node.nodeId,fetchRelatives:false});
        const screen=await c.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
        await writeFile(join(output,label+'-'+i+'-'+mode+'.png'),Buffer.from(screen.data,'base64'));
        rows.push({mode,state,ax:ax.nodes.map(n=>({ignored:n.ignored,role:n.role?.value,name:n.name?.value,reasons:n.ignoredReasons?.map(x=>x.name)}))});
      }
      await writeFile(join(output,label+'.json'),JSON.stringify(rows));
    }finally{await page.evaluate(()=>window.hudLayoutProof.resume());await c.detach();}
  };
  const cycles = coldRecovery ? 1 : 3;
  let restored;
  for (let cycle = 1; cycle <= cycles; cycle++) {
    if (touchAudit) await touchAudit.cold();
    else await page.evaluate(({ phase, destroy }) => {
      if (phase) window.audit.mark(phase);
      window.audit.impact(destroy);
    }, { phase: deathDiagnostics ? cycle === 1 ? 'fatal-impact-destruction' : 'repeat-defeat-' + cycle : null,
      destroy: deathDiagnostics && cycle === 1 });
    await settle(deathDiagnostics ? 12 : 4);
    const defeated = cycle === 1 ? await capture('fatal-impact-first-person') : await page.evaluate(() => window.audit.state());
    if (rainBeforeImpact) assert(defeated.weather.rain > .5 && defeated.weather.visible,
      'the fatal-impact state is actually raining');
    assertLiveCockpit(defeated, 'defeat ' + cycle);
    if (verifyPassiveHud && cycle === 1) await compareHudLayout('hud-wreck');
    assert(defeated.health.defeated && defeated.health.hp === 0 && !defeated.canDrive);
    assert.equal(defeated.health.deaths, cycle, 'one confirmed defeat per replay');
    assert.equal(defeated.health.last_damage_kind, 'impact');
    assert.equal(defeated.recoveryLabel, 'Mechanic recovery window 12 seconds');
    if (deathDiagnostics && cycle === 1) {
      orbitState(defeated, 'fatal impact');
      assert.equal(defeated.assetHealth['harbor-38'], 0, 'the lethal snapshot also destroys the actual authored rail');
      report.deathAudit.destruction = { before: fast.layoutInstances, after: defeated.layoutInstances };
      expectation(fast.layoutInstances.length === defeated.layoutInstances.length && fast.layoutInstances.every(before =>
        defeated.layoutInstances.some(after => after.id === before.id && after.count === before.count && after.geometry === before.geometry)),
      'one destroyed rail preserves unrelated authored mesh identities, geometry and slots');
      if (frameCadence) windows.push(...await measureRasterControl(page, cadenceSession));
      // Keep the native submission control independent of per-call GL instrumentation.
      if (nativeTrace && !glAttribution) windows.push(...await measureDrawControl(page, cadenceSession));
      if (touchAudit) {
        await touchAudit.wreck();
        await captureMotion('wreck');
      }
      if (inputLatency) {
        const { readInputEnvironment } = await import('./input-latency-controls.mjs');
        inputEnvironment = await readInputEnvironment(page, multiprocess);
      }
      if (wreckTouchOnly) {
        // Both input routes finish on the same recentered wreck.
        await finishTouchAudit();
      } else {
        await dragDuringRecovery('mouse'); await dragDuringRecovery('touch');
      }
    }
    if (deathDiagnostics) await page.evaluate(phase => window.audit.mark(phase), 'waiting-for-safe-spawn-' + cycle);
    await page.evaluate(() => window.audit.recovery(0));
    await settle();
    const waiting = cycle === 1 ? await capture('impact-waiting-for-safe-spawn') : await page.evaluate(() => window.audit.state());
    assertLiveCockpit(waiting, 'waiting ' + cycle);
    assert(waiting.health.defeated && !waiting.canDrive, 'a zero timer cannot locally heal the vehicle');
    assert.equal(waiting.recoveryLabel, 'Waiting for safe spawn');
    if (deathDiagnostics) orbitState(waiting, 'zero recovery timer ' + cycle);
    if (deathDiagnostics) await page.evaluate(phase => window.audit.mark(phase), 'confirmed-recovery-' + cycle);
    const captured = originalHudRespawn ? await page.evaluate(() => window.audit.captureOriginalHudRespawn()) : null;
    if (verifyForwardBoxes) {
      const receipt = await page.evaluate(() => window.auditForwardBoxPixels());
      await writeFile(join(output, 'forward-box-pixels.json'), JSON.stringify(receipt, null, 2));
      const { assertForwardBoxPixels } = await import('./harbor-forward-pixels.mjs');
      assertForwardBoxPixels(receipt);
    }
    if (!originalHudRespawn) await page.evaluate(() => window.audit.respawn());
    await settle();
    const revived = cycle === 1 ? await capture('impact-recovered-first-person') : await page.evaluate(() => window.audit.state());
    assertLiveCockpit(revived, 'recovery ' + cycle);
    if (verifyPassiveHud && cycle === 1) await compareHudLayout('hud-restored');
    assert(!revived.health.defeated && revived.canDrive && revived.recovery === null);
    assert.equal(revived.health.stats.respawns, cycle);
    assert.deepEqual(revived.body, [-57.2, .43, -270], 'recovery uses the confirmed safe pose');
    assert(revived.renders > defeated.renders, 'the actual renderer continues across defeat and recovery');
    restored = revived;
    if (captured) measuredRespawn = { capture: captured, before: hudRespawn.respawnBoundary(waiting),
      after: hudRespawn.respawnBoundary(revived), seated: hudRespawn.respawnBoundary(fast), drivingHud,
      restoredHud: await page.evaluate(() => window.audit.originalHudState()) };
    if (touchAudit && !wreckTouchOnly) {
      await touchAudit.healthy();
      await captureMotion('healthy');
      await page.evaluate(() => window.audit.view('FIRST_PERSON'));
      await settle(4);
      restored = await page.evaluate(() => window.audit.state());
      assertLiveCockpit(restored, 'after healthy touch comparison');
    }
    if (frameCadence) {
      await cadenceWindow('cadence-restored', 'FIRST_PERSON', false);
      await page.evaluate(() => { window.audit.cadenceWreckPose(); window.audit.view('DEFAULT'); });
      await settle(6);
      await cadenceWindow('cadence-alive-exterior', 'DEFAULT', false);
      const wreck = windows.find(item => item.phase === 'cadence-wreck').state;
      const alive = windows.at(-1).state;
      assert.deepEqual(alive.body, wreck.body, 'Living exterior at the original fatal body pose');
      assert.deepEqual(alive.identities, wreck.identities, 'Same world, vehicle and camera for the living exterior');
      await page.evaluate(() => window.audit.view('FIRST_PERSON'));
      await settle(4);
      restored = await page.evaluate(() => window.audit.state());
      assertLiveCockpit(restored, 'after alive exterior comparison');
    }
    if (weatherFirstUse) {
      report.deathAudit.weatherReplay.strikeSeek = await page.evaluate(() =>
        window.audit.weatherFirstUse('lightning', 'weather-strike'));
      await settle(4);
      const strike = await capture('weather-strike');
      assertLiveCockpit(strike, 'weather strike');
      assert(strike.connected && strike.canDrive && !strike.health.defeated, 'the restored car remains drivable during the strike');
      assert(strike.weatherReplay?.boltVisible && strike.weatherReplay.boltLevel > 0, 'the production strike has a visible pulse');
    }
    if (cycle < cycles) { await page.evaluate(() => window.audit.fullSpeed()); await settle(); }
  }
  if (deathDiagnostics && !coldRecovery) {
    await page.evaluate(() => { window.audit.mark('defeat-before-transport-loss'); window.audit.impact(); });
    await settle();
    const beforeLoss = await capture('defeat-before-transport-loss');
    assert(beforeLoss.connected && beforeLoss.health.defeated && !beforeLoss.loading,
      'normal recovery is a connected live world before explicit transport loss');
    await page.evaluate(() => { window.audit.mark('true-transport-disconnect'); window.audit.disconnect(); });
    await page.waitForFunction(() => !window.audit.state().connected, null, { timeout: 10000 });
    const disconnected = await capture('true-transport-disconnect');
    assert.equal(disconnected.connected, false);
    assert.equal(disconnected.socketState, 3);
    assert.equal(disconnected.input.throttle, 0, 'actual transport loss releases throttle');
    assert.equal(disconnected.input.steer, 0, 'actual transport loss releases steering');
    await page.evaluate(() => { window.audit.mark('transport-recovery'); window.audit.respawn(); });
  }
  if (!coldRecovery) {
    await page.evaluate(() => window.audit.reconnect());
    await settle(); await capture('same-tab-recovery');
    await page.evaluate(() => window.audit.remount());
    await page.waitForFunction(() => { const state = window.audit.state(); return state.screen === 'sandbox' && state.eye && state.cockpit.console; }, null, { timeout: 180000 });
    await settle(); restored = await capture('fresh-world-remount');
  }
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
  if (deathDiagnostics && !observeDeath) assert.deepEqual(report.deathAudit.deviations, [], 'recovery orbit contract');
  if (coldRecovery) {
    await checkpointDiagnostics();
    const trace = report.deathAudit.trace;
    if (frameCadence) {
      const measurements = summarizeCadence(trace, windows);
      const native = nativeTrace ? await nativeTrace.stop(windows.map(({ phase }) => ({
        name: phase, start: phase + '-start', end: phase + '-end' }))) : undefined;
      const cadenceReport = { source, native, environment: report.environment, settings: report.deathAudit.settings,
        coldImpact: summarizeImpact(trace), supportsLongFrames: trace.cadence.supportsLongFrames, dropped: trace.cadence.dropped, windows: measurements };
      report.deathAudit.cadenceWindows = windows;
      await writeFile(join(output, 'cadence.json'), JSON.stringify(cadenceReport, null, 2));
      await cadenceSession.detach();
    }
    const impact = trace.marks.find(mark => mark.phase === 'fatal-impact-destruction');
    const priorFrames = trace.frames.filter(frame => frame.at < impact.at);
    const recoveryFrames = trace.frames.filter(frame => frame.at >= impact.at);
    assert(priorFrames.length && priorFrames.every(frame => frame.mode === 'FIRST_PERSON'),
      'the first fatal impact precedes every rendered exterior, overhead or inspection view');
    assert(recoveryFrames.length && recoveryFrames.every(frame => frame.connected && !frame.covered && !frame.loading),
      'cold first recovery keeps the connected world visible on every observed frame');
    for (const field of ['scene', 'roster', 'drivers', 'avatar'])
      assert(recoveryFrames.every(frame => frame[field] === fast.identities[field]),
        'cold first recovery preserves every observed ' + field + ' identity');
    report.deathAudit.coldFirstRecovery = { verified: true,
      priorRenderedModes: [...new Set(priorFrames.map(frame => frame.mode))],
      priorFrames: priorFrames.length, recoveryFrames: recoveryFrames.length,
      returnedMode: restored.cameraMode, resourceRequestsAfterImpact: trace.resources.filter(resource => resource.at >= impact.at).length,
      skippedWarmups: ['injected chunk-failure page', 'turn diagnostics', ...(rainBeforeImpact || weatherFirstUse ? [] : ['rain diagnostics']),
        'chase/overhead views', 'camera adjustment'],
      explicitPreparations: weatherFirstUse ? ['rain onset during recovery orbit', 'lightning after cockpit return'] :
        rainBeforeImpact ? ['rain in first person'] : [],
      environment: 'Fresh Chromium process and page; detailed driver/cockpit entry completes before impact. First exterior recovery view is cold in this run; browser/OS disk and graphics-driver caches are not purged.' };
    if (glAttribution) {
      const profile = trace.glAttribution;
      assert(profile?.observedRenderers.length, 'The observer saw an actual Three renderer');
      const exterior = profile.passes.filter(pass => pass.main && pass.phase === 'fatal-impact-destruction');
      assert(exterior.length && exterior.every(pass => Number.isInteger(pass.render)), 'Captured exterior passes join the original rendered-frame trace');
      if (args.includes('--sync-gpu')) assert(exterior.every(pass => pass.calls.finish?.calls === 1 && Number.isFinite(pass.submittedAt)),
        'Each captured exterior frame splits the single pre-existing GPU finish call');
      if (source.roads.length) {
        // Initial loading and LOD changes can legitimately use a fallback.
        // Require a real main-view road draw in the settled exterior scene.
        const settled = exterior.at(-1).roadDraws;
        assert(settled.visual > 0 && settled.fallback === 0, 'Expected loaded roads in the settled exterior view');
        report.deathAudit.verifiedRoadDraws = settled;
      }
      if (weatherFirstUse || verifyPreparedWeather) report.deathAudit.weatherReplay.verifiedFirstDraws = verifyWeatherReplay(profile);
    }
    if (touchAudit && !wreckTouchOnly) await finishTouchAudit();
  }
  report.auditComplete = true;
  if (reviewCaptures) {
    // Keep readback and optional review images outside the comparable audit
    // phases. The same browser/decoded assets avoid another cold world load.
    await checkpointDiagnostics();
    diagnosticsFrozen = true;
    report.browserProcess.auditPeakRssKiB = report.browserProcess.peakRssKiB;
    report.visualReview = { excludedFromTiming: true, cases: [] };
    await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
    await page.evaluate(() => window.audit.mark('visual-review'));
    await page.setViewportSize({ width: 844, height: 390 });
    const reviewCapture = async name => {
      report.deathAudit.operation = 'review:' + name;
      const state = await page.evaluate(() => window.audit.state());
      assertLiveCockpit(state, name);
      const review = { name, state, captured: false };
      report.visualReview.cases.push(review);
      await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
      await page.screenshot({ path: join(output, name + '.png'), timeout: 60000 });
      review.captured = true;
      console.log('review:' + name, JSON.stringify({ cameraMode: state.cameraMode,
        connected: state.connected, defeated: state.health?.defeated, renders: state.renders }));
    };
    // This fixture mounts GameUI, not App's GameController input-device tracker.
    // Emulate a mobile browser before mounting the banner so its existing
    // Browser/Mobile fallback is exercised, then send an actual trusted tap.
    const reviewTouch = await context.newCDPSession(page);
    const userAgent = await page.evaluate(() => navigator.userAgent);
    await reviewTouch.send('Emulation.setUserAgentOverride', { userAgent: userAgent + ' Mobile' });
    await reviewTouch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    report.visualReview.mobileBrowserEmulated = true;
    await page.evaluate(() => window.audit.impact());
    await settle(8);
    const cameraAction = await page.locator('.driving-camera-action').boundingBox();
    assert(cameraAction, 'phone review retains a reachable recovery camera action');
    await reviewTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{
      x: cameraAction.x + cameraAction.width / 2, y: cameraAction.y + cameraAction.height / 2,
      id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
    await reviewTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(2);
    assert.match(await page.locator('.vehicle-defeated-banner small').innerText(), /Pinch to zoom/,
      'trusted touch selects the actual phone recovery hint');
    report.visualReview.trustedTouchRecenter = true;
    await reviewCapture('review-phone-recovery-orbit');
    await page.evaluate(() => window.audit.respawn());
    await settle(4);
    await reviewCapture('review-phone-restored-cockpit');
    await reviewTouch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await reviewTouch.detach();
    assert.equal(report.errors.length, 0, 'no uncaught errors during visual review');
    assert.equal(report.crashed, false);
  }
} catch (error) {
  report.failure = error.stack ?? String(error);
  if (touchAudit) await writeFile(join(output, 'touch-orbit-partial.json'), JSON.stringify({
    source, environment: report.environment, settings: report.deathAudit.settings,
    ...touchAudit.snapshot(), ...(frameLimit ? { frameLimitMotionCapture: motionCaptures, frameLimitCheckpoints: limitCheckpoints,
      frameLimit: report.crashed ? null : await activePage?.evaluate(() => window.auditFrameLimit?.snapshot()).catch(() => null) } : {}),
    failure: report.failure }, null, 2));
  throw error;
} finally {
  clearInterval(memoryTimer);
  const failedInAudit = Boolean(report.failure);
  const saveReport = () => writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  if (failedInAudit) await saveReport();
  let cleanupFailure;
  async function clean(operation, action) {
    try { await action(); }
    catch (error) {
      cleanupFailure ??= error;
      (report.cleanupErrors ??= []).push({ operation, error: String(error) });
    }
  }
  // Closing the browser releases sessions on lost targets. Sending CDP
  // commands there can hang or obscure the original audit failure.
  const pageAvailable = () => !report.crashed && browser.isConnected() && !activePage?.isClosed();
  if (pageAvailable() && orbitPresentation) await clean('end-orbit-trace', () => orbitPresentation.close());
  if (respawnSwapCapture && !report.deathAudit.respawnSwapTrace) {
    report.deathAudit.respawnSwapTrace = { capture: respawnSwapCapture.receipt(), analysis: null };
  }
  if (pageAvailable() && touchAudit) await clean('close-touch-session', () => touchAudit.close());
  if (pageAvailable() && nativeTrace) await clean('end-cadence-trace', () => nativeTrace.close());
  if (pageAvailable()) await checkpointDiagnostics();
  closingBrowser = true;
  await clean('close-browser', () => browser.close());
  if (browserServer) await clean('close-browser-server', () => browserServer.close());
  await clean('close-fixture-server', () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  if (report.crashed && !cleanupFailure) cleanupFailure = Error('Browser page crashed');
  if (cleanupFailure && !failedInAudit) report.failure = cleanupFailure.stack ?? String(cleanupFailure);
  await saveReport();
  if (cleanupFailure && !failedInAudit) throw cleanupFailure;
}
