#!/usr/bin/env node
/** Route/control work counts with the real MainMenu, HeroWorkshop and stores.
 * Run from frontend: node scripts/audit-vehicle-workshop.mjs [--baseline REF] [--output report.json]
 * The 3D scene is excluded and the portrait renderer is stubbed at its boundary.
 * This measures UI/cache requests and save parity, not GPU work or device FPS.
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { createServer, version as viteVersion } from 'vite';
import { act, createElement as h, Fragment, Profiler, version as reactVersion } from 'react';
import { createRoot } from 'react-dom/client';

const frontend = fileURLToPath(new URL('..', import.meta.url));
const repository = resolve(frontend, '..');
const arg = name => {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${name} requires a value`);
  return value;
};
const baseline = arg('--baseline'), output = arg('--output');
const commit = execFileSync('git', ['rev-parse', baseline ?? 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
const sha256 = value => createHash('sha256').update(value).digest('hex');
let sourceRoot = repository, archive;
if (baseline) {
  archive = await mkdtemp(resolve(tmpdir(), 'avensky-vehicle-route-'));
  const tar = execFileSync('git', ['archive', commit, 'frontend/src'], { cwd: repository, maxBuffer: 64 * 1024 * 1024 });
  execFileSync('tar', ['-xf', '-', '-C', archive], { input: tar });
  sourceRoot = archive;
}
const tracked = ['game/menus/MainMenu.tsx', 'game/heroes/HeroWorkshop.tsx', 'game/heroes/HeroSaveQueue.ts',
  'game/alpha/HeroPortrait.tsx', 'game/alpha/heroPortraitCache.ts', 'game/alpha/HeroRoster.tsx',
  'game/heroes/VehicleStudio.tsx', 'vehicles/cosmetics/heroLoadouts.ts'];
const sourceHashes = Object.fromEntries(await Promise.all(tracked.map(async path =>
  [`frontend/src/${path}`, sha256(await readFile(resolve(sourceRoot, 'frontend/src', path)))])));
const dom = new JSDOM('<main id="root"></main>', { url: 'http://localhost/', pretendToBeVisual: true });
const originals = new Map(), timers = new Map(), frames = new Map();
let serial = 0, clock = 0, measured = false, commits = 0, geometryReads = 0, resizeTargets = 0, draftWrites = 0;
const bakes = [], saves = [];
const frame = callback => { const id = ++serial; frames.set(id, callback); return id; };
class Resize {
  constructor(callback) { this.callback = callback; }
  observe() { if (measured) resizeTargets++; this.callback([]); }
  unobserve() {}
  disconnect() {}
}
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLSelectElement: dom.window.HTMLSelectElement,
  Element: dom.window.Element, Node: dom.window.Node, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
  localStorage: dom.window.localStorage, ResizeObserver: Resize, WebGLRenderingContext: function () {},
  requestAnimationFrame: frame, cancelAnimationFrame: id => frames.delete(id), IS_REACT_ACT_ENVIRONMENT: true,
  __vehicleWorkshopAuditBake: async (model, appearance, tone, signal) => {
    signal?.throwIfAborted();
    bakes.push({ model, body: appearance.body, finish: appearance.finish, metallic: appearance.metallic, tone });
    return 'data:image/png;base64,' + Buffer.from(JSON.stringify([model, appearance, tone])).toString('base64');
  },
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
document.hasFocus = () => true;
HTMLElement.prototype.scrollIntoView = () => {};
HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.releasePointerCapture = () => {};
Element.prototype.getBoundingClientRect = function () {
  if (measured) geometryReads++;
  return { x: 0, y: 0, left: 0, top: 0, width: 640, height: 480, right: 640, bottom: 480, toJSON() { return this; } };
};
window.requestAnimationFrame = frame; window.cancelAnimationFrame = id => frames.delete(id);
window.setTimeout = (callback, delay = 0, ...args) => {
  const id = ++serial; timers.set(id, { callback, args, next: clock + Number(delay) }); return id;
};
window.clearTimeout = id => timers.delete(id);
const microtasks = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const advance = async ms => {
  clock += ms;
  for (const [id, timer] of [...timers]) if (timer.next <= clock) {
    timers.delete(id); timer.callback(...timer.args);
  }
  await microtasks();
};

let vite, root, stopDraft;
const report = { provenance: { commit, baseline: Boolean(baseline), node: process.version, react: reactVersion, vite: viteVersion,
  harnessSha256: sha256(await readFile(fileURLToPath(import.meta.url))), sourceSha256: sourceHashes },
  method: 'Warm module route through real MainMenu, HeroWorkshop and stores; individually flushed interactions and logical portrait-delay windows.',
  limits: ['JSDOM with development React and Vite SSR; production React Compiler is not applied.',
    'Baseline mode restores frontend/src from the named revision. Dependencies, Vite configuration and shared catalog files use the current checkout.',
    'No 3D scene, GLB load/decode, renderer, native layout, network-delivery timing, browser paint or physical-device FPS is measured.',
    'The portrait bake function returns synthetic image data immediately. Counts show requested work, not its duration or visual quality.',
    'Window timeouts advance logically; save queue timers use the real clock and Back flushes pending writes. Modules are warmed before measurement.'],
  rows: [], invariants: {} };
try {
  vite = await createServer({ root: frontend, publicDir: resolve(frontend, 'public'), mode: 'staging',
    cacheDir: resolve(frontend, 'node_modules/.vite-vehicle-workshop-audit'), optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error',
    plugins: [{ name: 'vehicle-workshop-audit-boundaries', enforce: 'pre', async transform(source, id) {
      if (id.endsWith('/game/preview/bakeHeroPortrait.ts')) return 'export const bakeHeroPortrait = (...args) => globalThis.__vehicleWorkshopAuditBake(...args);';
      if (!baseline || !id.startsWith(resolve(frontend, 'src') + '/') || !/\.(?:[cm]?[jt]sx?|json|css)$/.test(id)) return;
      const path = resolve(sourceRoot, id.slice(repository.length + 1));
      try { return await readFile(path, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    } }],
  });
  const load = path => vite.ssrLoadModule('/src/' + path);
  const { MainMenu } = await load('game/menus/MainMenu.tsx');
  const { loadGarageWorkshop } = await load('game/heroes/loadGarageWorkshop.ts');
  const { default: HeroWorkshop } = await loadGarageWorkshop();
  // Warm the instrumented renderer module so asynchronous module loading does
  // not change which logical delay window records a request.
  await load('game/preview/bakeHeroPortrait.ts');
  const { HeroLoadoutSync } = await load('game/heroes/HeroLoadoutSync.tsx');
  const { useUIStore: ui } = await load('store/menus/uiStore.ts');
  const { useSocialStore: social } = await load('store/social/socialStore.ts');
  const { useHeroLoadouts: loadouts, FACTORY_APPEARANCE } = await load('vehicles/cosmetics/heroLoadouts.ts');
  const { usePreferencesStore: preferences } = await load('store/preferences/preferencesStore.ts');
  const { DEFAULT_CHARACTER } = await load('game/characters/characterCatalog.ts');
  const { HEROES } = await load('store/alpha/alphaStore.ts');
  const client = await load('net/socialClient.ts');
  client.setSocialConnection({ readyState: 1, send: body => {
    const request = JSON.parse(body); saves.push(request);
    queueMicrotask(() => client.receiveSocialResult({ request_id: request.request_id, ok: true, data: {} }));
  } });
  social.setState({ view: { profile: { id: 'audit-owner', name: 'Audit Driver', active_character_id: 'audit-career',
    progression: { character: DEFAULT_CHARACTER, default_hero: 'brz', hero_loadouts: {}, owned: ['factory'] } }, alpha: { skins: [] } } });
  loadouts.getState().adopt('audit-owner', 'brz');
  preferences.setState({ inputDevice: 'keyboard', characterVoices: false });
  ui.setState({ screen: 'main', overlay: null, isModeLoading: false });
  stopDraft = loadouts.subscribe((state, previous) => { if (measured && state.draft !== previous.draft) draftWrites++; });
  function Route() {
    const screen = ui(s => s.screen), entry = ui(s => s.workshopEntry);
    return h(Fragment, null, h(HeroLoadoutSync), h(Profiler, { id: 'vehicle-route', onRender: () => { if (measured) commits++; } },
      screen === 'main' ? h(MainMenu) : screen === 'heroes' ? h(HeroWorkshop, { key: entry }) : null));
  }
  root = createRoot(document.getElementById('root'));
  await act(async () => root.render(h(Route)));
  const click = selector => {
    const element = document.querySelector(selector); assert(element, selector); element.click();
  };
  const interact = async (selector, delay = 2000) => {
    // Let React commit the new choice and clean up its old effect before the
    // portrait-delay window elapses, just as separate browser tasks would.
    await act(async () => { click(selector); await microtasks(); });
    await act(async () => advance(delay));
  };
  const measure = async (scenario, interactions, work) => {
    commits = 0; geometryReads = 0; resizeTargets = 0; draftWrites = 0;
    const beforeBakes = bakes.length, beforeSaves = saves.length;
    measured = true;
    await work();
    measured = false;
    const row = { scenario, interactions, reactCommits: commits, geometryReads, resizeTargets, draftWrites,
      portraitBakeRequests: bakes.length - beforeBakes, saveRequests: saves.length - beforeSaves };
    report.rows.push(row); console.log(JSON.stringify(row));
  };
  const openVehicle = async () => act(async () => {
    document.querySelector('[aria-label="Vehicle"]').focus();
    click('[aria-label="Vehicle"]'); await microtasks();
  });
  await measure('main-to-vehicle', 1, openVehicle);
  assert.equal(ui.getState().workshopEntry, 'vehicle');
  assert.equal(document.querySelectorAll('.hero-portrait-card').length, HEROES.length);
  assert.equal(bakes.length, 0, 'opening the roster must reuse factory/cached portraits');
  await measure('preview-vehicles', 6, async () => {
    for (const id of ['camaro', 'mini', 'ae86', 'supra', 'camaro', 'brz'])
      await interact(`[data-hero="${id}"]`, 200);
  });
  assert.equal(loadouts.getState().defaultHero, 'brz', 'preview is not a main-vehicle save');
  await measure('open-customization', 1, () => interact('[data-hero="brz"]', 200));
  assert(document.querySelector('.vehicle-studio'));
  await measure('paint-twelve-colors', 12, async () => {
    const labels = ['Crimson red', 'Cobalt blue', 'Hot pink', 'Pearl white', 'Petrol teal', 'Gunmetal',
      'Champagne', 'Emerald green', 'Ice silver', 'Sunset orange', 'Pastel lilac', 'British racing green'];
    for (const label of labels) await interact(`[aria-label="Paint: ${label}"]`);
  });
  await measure('finish-twelve-changes', 12, async () => {
    const finishes = ['matte', 'gloss', 'satin'];
    for (let index = 0; index < 12; index++) await interact(`[data-finish="${finishes[index % finishes.length]}"]`);
  });
  const expectedAppearance = { ...loadouts.getState().draft.appearance };
  assert.notDeepEqual(expectedAppearance, FACTORY_APPEARANCE);
  await measure('open-portrait-tab', 1, () => interact('#vehicle-appearance-tab-studio'));
  const portrait = () => document.querySelector('.vehicle-studio-portrait img')?.getAttribute('src');
  const standardPortrait = portrait();
  assert(standardPortrait?.startsWith('data:image/png'), 'explicit Portrait generates the current style');
  assert.equal(document.querySelector('.hero-workshop-main img')?.getAttribute('src'), standardPortrait,
    'the header subscribes to the same current cached portrait');
  await measure('window-tint-portrait', 4, async () => {
    await interact('#vehicle-appearance-tab-paint');
    await interact('[aria-label="Expand window tint"]');
    await interact('[data-glass="bronze"]');
    await interact('#vehicle-appearance-tab-studio');
  });
  const bronzePortrait = portrait();
  assert.notEqual(bronzePortrait, standardPortrait, 'window tint has a distinct portrait key');
  assert.equal(bakes.at(-1).tone, 'bronze');
  await measure('back-roster-main', 2, async () => {
    await act(async () => { click('[data-header-back]'); await microtasks(); });
    assert.equal(document.querySelector('.vehicle-studio'), null);
    await act(async () => { click('[data-header-back]'); await microtasks(); });
  });
  assert.equal(ui.getState().screen, 'main');
  assert.deepEqual(loadouts.getState().loadouts.brz, expectedAppearance);
  assert.equal(loadouts.getState().defaultHero, 'brz');
  assert(saves.every(request => request.make_default === false), 'paint never changes the main vehicle');
  await measure('reopen-saved-vehicle', 2, async () => {
    await openVehicle();
    await interact('[data-hero="brz"]');
  });
  assert.deepEqual(loadouts.getState().draft.appearance, expectedAppearance);
  assert.equal(loadouts.getState().ownerId, 'audit-owner');
  const beforeReopen = bakes.length;
  await measure('reopen-cached-portrait', 1, () => interact('#vehicle-appearance-tab-studio'));
  assert.equal(portrait(), bronzePortrait);
  assert.equal(bakes.length, beforeReopen, 'reopening the same styled portrait reuses its cached image');
  report.invariants = { selectedMain: loadouts.getState().defaultHero, owner: loadouts.getState().ownerId,
    savedAppearance: expectedAppearance, savedOnBack: true, reopenedAppearanceMatches: true,
    headerReusesReadyPortrait: true, windowTintHasDistinctPortrait: true, reopenedPortraitReused: true,
    mainChanges: saves.filter(request => request.make_default).length, totalPortraitBakeRequests: bakes.length,
    totalSaveRequests: saves.length, noCanvasMounted: document.querySelector('canvas') === null };
} finally {
  measured = false; stopDraft?.(); if (root) await act(async () => root.unmount());
  await vite?.close(); dom.window.close();
  for (const [key, descriptor] of originals) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
  if (archive) await rm(archive, { recursive: true, force: true });
}
if (output) { await mkdir(dirname(resolve(output)), { recursive: true }); await writeFile(resolve(output), JSON.stringify(report, null, 2) + '\n'); }
console.log(JSON.stringify({ invariants: report.invariants, output }));
