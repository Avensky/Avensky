#!/usr/bin/env node
/** Deterministic React work counts, not a time/FPS benchmark.
 * Run from frontend: node scripts/audit-hud-work.mjs [--output report.json]
 * Vite's SSR loader deliberately avoids assets/WorldContents. This is the
 * development React path without the client React Compiler; see report limits.
 */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { createServer, version as viteVersion } from 'vite';
import { act, createElement as h, Profiler, Fragment, version as reactVersion } from 'react';
import { createRoot } from 'react-dom/client';

const frontend = fileURLToPath(new URL('..', import.meta.url));
const outputIndex = process.argv.indexOf('--output');
const outputArg = outputIndex < 0 ? null : process.argv[outputIndex + 1];
if (outputIndex >= 0 && (!outputArg || outputArg.startsWith('--'))) throw new Error('--output requires a file path');
const output = outputArg ? resolve(outputArg) : null;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const sourceFiles = ['ui/DrivingHUD.tsx', 'ui/DrivingExitControl.tsx', 'ui/ControlsPanel.tsx',
  'ui/Tactical/TacticalWheel.tsx', 'ui/hud/UtilityDock.tsx', 'ui/hud/observeHudLayout.ts',
  'game/hub/HubHud.tsx', 'store/session/networkViews.ts', 'store/telemetry/vehicleTelemetryStore.ts'];
const sourceHashes = Object.fromEntries(await Promise.all(sourceFiles.map(async path =>
  [`frontend/src/${path}`, sha256(await readFile(resolve(frontend, 'src', path)))])));
const provenance = {
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: frontend, encoding: 'utf8' }).trim(),
  node: process.version, react: reactVersion, vite: viteVersion,
  jsdom: JSON.parse(await readFile(new URL(import.meta.resolve('jsdom/package.json')), 'utf8')).version,
  harnessSha256: sha256(await readFile(fileURLToPath(import.meta.url))), sourceSha256: sourceHashes,
};
const dom = new JSDOM('<main id="root"></main>', { url: 'http://localhost/', pretendToBeVisual: true });
const originals = new Map(), frames = new Map(), timers = new Map();
let serial = 0, elapsed = 0, measured = false, geometryReads = 0, observersAdded = 0, layoutCallbacks = 0, commits = 0;
class Resize {
  constructor(callback) { this.callback = callback; }
  observe() { if (measured) observersAdded++; this.callback([]); }
  unobserve() {}
  disconnect() {}
}
const frame = callback => { const id = ++serial; frames.set(id, callback); return id; };
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, Element: dom.window.Element,
  Node: dom.window.Node, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage,
  ResizeObserver: Resize, requestAnimationFrame: frame, cancelAnimationFrame: id => frames.delete(id), IS_REACT_ACT_ENVIRONMENT: true })) {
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
  const stick = this.classList.contains('hub-move-stick');
  const x = stick ? 24 : 0, y = stick ? 300 : 0, width = stick ? 100 : 0, height = stick ? 100 : 0;
  return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height, toJSON() { return this; } };
};
window.requestAnimationFrame = frame; window.cancelAnimationFrame = id => frames.delete(id);
window.setInterval = (callback, delay = 0, ...args) => {
  const id = ++serial, interval = Math.max(1, Number(delay) || 1);
  timers.set(id, { callback, args, interval, next: elapsed + interval }); return id;
};
window.clearInterval = id => timers.delete(id);
const advance = ms => {
  elapsed += ms;
  for (const [id, timer] of [...timers]) {
    while (timers.has(id) && timer.next <= elapsed + 1e-6) {
      timer.next += timer.interval; timer.callback(...timer.args);
    }
  }
};
const settle = async () => {
  for (let pass = 0; pass < 12; pass++) {
    await Promise.resolve();
    if (!frames.size) { await Promise.resolve(); if (!frames.size) return; }
    const work = [...frames.values()]; frames.clear();
    for (const callback of work) { if (measured) layoutCallbacks++; callback(performance.now()); }
  }
  throw new Error('HUD frame queue did not settle');
};

let vite, root;
const report = { provenance, method: '120 individually flushed store snapshots per scenario; virtual display intervals at 30/60 Hz packet cadence',
  limits: ['JSDOM, development React via Vite SSR loader; client React Compiler is not applied.',
    'Mock ResizeObserver and geometry count application read requests, not native layout cost or browser paint.',
    'Only window intervals advance logically; performance.now freshness and timeouts use the real clock. Logical seconds are not measured network delivery time.',
    'Virtual intervals exercise sampler quotas; no CPU-duration, GPU, FPS, network-delivery or physical-device claim.'],
  rows: [], invariants: {} };
try {
  vite = await createServer({ root: frontend, publicDir: resolve(frontend, 'public'), mode: 'staging',
    cacheDir: resolve(frontend, 'node_modules/.vite-hud-work-audit'), optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const load = path => vite.ssrLoadModule('/src/' + path);
  const { DrivingOverlay } = await load('ui/DrivingHUD.tsx');
  const { TacticalLifecycle, TacticalWheel } = await load('ui/Tactical/TacticalWheel.tsx');
  const { openTactical, useTacticalStore: tactical } = await load('ui/Tactical/tacticalStore.ts');
  const { useNetworkStore: network } = await load('store/session/networkStore.ts');
  const { useHubStore: hub, resetHub } = await load('game/hub/hubStore.ts');
  const { useUIStore: ui } = await load('store/menus/uiStore.ts');
  const { usePreferencesStore: preferences, DEFAULT_PREFERENCES } = await load('store/preferences/preferencesStore.ts');
  const { useGameStore: game } = await load('store/presentation/gameStore.ts');
  const { useWorldStore: world } = await load('store/world/worldStore.ts');
  const { useSocialStore: social } = await load('store/social/socialStore.ts');
  const { useHubQuestStore: quests, receiveHubQuest } = await load('game/hub/hubQuestStore.ts');
  const { useUriStore: uris, receiveUri } = await load('game/hub/uriPrologueStore.ts');
  const { useHudPanelsStore: panels } = await load('store/hud/hudPanelsStore.ts');
  const { useVehicleTelemetryStore: telemetry, HUD_UPDATE_HZ } = await load('store/telemetry/vehicleTelemetryStore.ts');
  const { useInputStore: input } = await load('store/input/inputStore.ts');
  const { resetHubTransitions } = await load('game/hub/hubTransitionStore.ts');
  let telemetryWrites = 0; const stopTelemetry = telemetry.subscribe(() => { if (measured) telemetryWrites++; });
  let tick = 0;
  const health = { hp: 400, max_hp: 500, defeated: false, respawn_remaining_s: 0, spawn_protection_s: 0, damage_seq: 0,
    last_attacker: null, last_damage: 0, last_damage_kind: '', kills: 0, deaths: 0, stats: { damage_dealt: 0, healing_done: 0, self_healing: 0, gas_burned_liters: 0, gas_gained_liters: 0, assists: 0, resurrections: 0, respawns: 0 } };
  const base = { id: 'me', kind: 'car', vehicle_id: 'brz', room_id: 4, team: 'blue', position: [0, 1, 0], rotation: [0, 0, 0, 1],
    speed: 12, rpm: 3000, gear: 2, fuel: 20, temp: 85, vehicle_mask: 1, player_mask: 0, resource_mask: 0, health };
  const send = (i, changingTelemetry = false, count = 6) => {
    const entities = Array.from({ length: count }, (_, index) => ({ ...structuredClone(base), id: index ? 'ally-' + index : 'me',
      position: [i / 10 + index, 1, -i / 10], speed: changingTelemetry ? 12 + i / 10 : 12, rpm: changingTelemetry ? 3000 + i * 25 : 3000 }));
    network.getState().setSnapshot({ tick: ++tick, entities }, performance.now());
  };
  const map = { schema_version: 1, map_id: 'harbor_gate', map_revision: 'audit-r1', cell: [360, 360],
    coordinate_system: { units: 'meters', up_axis: 'Y', forward_axis: '-Z' }, layout: { kind: 'fixed_grid', origin: [0, 0] },
    visuals: [], chunks: [], combat_allowed: false, combat_world_id: 4,
    authored_layout: { objects: [{ id: 'quest-uri', position: [0, 0, 0], yaw: 0 }, { id: 'quest-inez', position: [3, 0, 0], yaw: 0 }, { id: 'quest-inez-shipment', position: [60, 0, 40], yaw: 0 }] } };
  function Harness({ hidden }) {
    const overlay = ui(state => state.overlay);
    return h(Fragment, null, h(TacticalLifecycle), h(Profiler, { id: 'active-surface', onRender: () => { if (measured) commits++; } },
      overlay === 'tactical' ? h(TacticalWheel) : h('div', { className: 'game-wrapper' }, h(DrivingOverlay, { hud: !hidden }))));
  }
  root = createRoot(document.getElementById('root'));
  const reset = async ({ hidden, walking, entry, touch }) => {
    measured = false;
    await act(async () => { root.render(null); await settle(); });
    resetHub(); resetHubTransitions(); network.getState().resetSession();
    network.setState({ connected: true, playerId: 'me', room_id: 4, team: 'blue' }); world.setState({ map });
    social.setState({ available: true, view: { profile: { id: 'career', name: 'Audit Driver', active_character_id: 'career' }, worlds: [] } });
    ui.setState({ screen: 'sandbox', overlay: null, isModeLoading: false });
    game.setState({ screen: 'sandbox', selectedVehicle: 'brz', selectedMap: 'harbor_gate', camera: 'DEFAULT', editor: false });
    preferences.setState(DEFAULT_PREFERENCES); preferences.getState().update({ inputDevice: touch ? 'touch' : 'keyboard', characterVoices: false });
    panels.setState({ map: true, radio: true, climate: true, displayTab: 'missions' });
    hub.setState({ world: 4, walkingVehicles: ['brz'], actors: walking ? { me: { id: 'me', feet: [30, 0, 0], yaw: 0, speed: 0, grounded: true } } : {}, nearby: null, selected: null });
    quests.setState({ view: null, pending: false, message: null }); uris.setState({ view: null, pending: false, message: null, line: null, toss: null });
    receiveHubQuest({ id: 'borrowed_keys.q04', career_id: 'career', stage: 'collect', cash: 0, reward: 500, world_id: 4, revision: 'audit-r1', sequence: 1, server_now: 100,
      npc: { id: 'inez', position: [3, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 }, shipment: { position: [60, 0, 40], generation: 1, available: true, available_at: 0 } }, 4, 'career');
    receiveUri({ id: 'borrowed_keys.uri', career_id: 'career', stage: 'legacy', world_id: 4, revision: 'audit-r1', sequence: 1, server_now: 100, loan: null, handoff: null,
      npc: { id: 'uri', position: [0, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 } }, 4, 'career');
    input.getState().releaseControls(); send(0);
    await act(async () => { root.render(h(Harness, { hidden })); await settle(); });
    if (entry) await act(async () => { send(0); assert(openTactical(entry)); await settle(); });
    await act(async () => { advance(100); await settle(); });
    commits = 0; geometryReads = 0; observersAdded = 0; layoutCallbacks = 0; telemetryWrites = 0;
    measured = true;
  };
  const scenarios = [
    { name: 'driving-pose', hidden: false }, { name: 'driving-telemetry', telemetry: true },
    { name: 'hidden-pose', hidden: true }, { name: 'walking-pose', walking: true },
    { name: 'actions-pose', entry: 'actions' }, { name: 'comms-pose', entry: 'comms' },
  ];
  for (const hz of [30, 60]) for (const scenario of scenarios) {
    await reset(scenario);
    const initialText = document.querySelector('.tactical-panel')?.textContent ?? null;
    if (scenario.entry) {
      assert(initialText?.trim(), 'the expected menu must actually be mounted');
      assert.equal(document.querySelector('.tactical-overlay')?.dataset.actionsPage, scenario.entry);
    }
    for (let i = 1; i <= 120; i++) await act(async () => {
      send(i, scenario.telemetry);
      if (scenario.walking) hub.setState({ actors: { me: { id: 'me', feet: [30 + i / 10, 0, 0], yaw: 0, speed: 2, grounded: true } } });
      advance(1000 / hz); await settle();
    });
    measured = false;
    assert.equal(network.getState().snapshot.tick, tick);
    assert.equal(quests.getState().view.stage, 'collect'); assert.equal(quests.getState().view.cash, 0); assert.equal(uris.getState().view.loan, null);
    const finalText = document.querySelector('.tactical-panel')?.textContent ?? null;
    if (scenario.entry) {
      assert.equal(document.querySelector('.tactical-overlay')?.dataset.actionsPage, scenario.entry);
      assert.equal(finalText, initialText, 'pose-only menu workload changes no visible menu action');
    }
    assert(telemetryWrites <= Math.ceil(120 / hz * HUD_UPDATE_HZ), 'the display sampler must stay within its source quota');
    if (scenario.entry || scenario.hidden || scenario.walking) assert.equal(telemetryWrites, 0, 'surfaces without the driving HUD must not keep its sampler alive');
    const row = { scenario: scenario.name, packetHz: hz, packets: 120, logicalSeconds: 120 / hz, reactCommits: commits,
      telemetryWrites, geometryReads, resizeTargetsAdded: observersAdded, scheduledFrameCallbacks: layoutCallbacks,
      intervalOwners: [...timers.values()].map(timer => timer.interval).sort((a, b) => a - b), unchangedMenuText: scenario.entry ? finalText === initialText : null };
    report.rows.push(row); console.log(JSON.stringify(row));
  }
  await reset({ walking: true, touch: true });
  const stick = document.querySelector('.hub-move-stick'); assert(stick);
  const pointer = (type, x, y) => stick.dispatchEvent(new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1, button: 0, clientX: x, clientY: y }));
  await act(async () => pointer('pointerdown', 74, 350));
  measured = false; commits = 0; geometryReads = 0; layoutCallbacks = 0; measured = true;
  for (let i = 0; i < 120; i++) await act(async () => { pointer('pointermove', 74 + i % 20, 330); await settle(); });
  measured = false; report.touchMove = { pointerMoves: 120, reactCommits: commits, geometryReads, scheduledFrameCallbacks: layoutCallbacks };
  await act(async () => pointer('pointerup', 74, 350));
  report.invariants = { questStage: quests.getState().view.stage, avenBits: quests.getState().view.cash, loan: uris.getState().view.loan,
    sourceSnapshotsObserved: tick, noWorldCanvas: document.querySelector('canvas') === null };
  stopTelemetry();
} finally {
  measured = false; if (root) await act(async () => root.unmount()); await vite?.close(); dom.window.close();
  for (const [key, value] of originals) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
}
if (output) { await mkdir(dirname(output), { recursive: true }); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); }
console.log(JSON.stringify({ touchMove: report.touchMove, invariants: report.invariants, output }));
