import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

const reportedFailure = "Failed to fetch dynamically imported module: https://staging.avensky.com/assets/driveIntoOpenWorld-Dmj2ng2l.js";

async function setup(t, { blocked = false, failure = null } = {}) {
  const dom = new JSDOM('<main id="root"></main>', { url: "https://staging.avensky.com/", pretendToBeVisual: true });
  const cache = await mkdtemp(join(tmpdir(), "avensky-chunk-test-"));
  let resolve, reject, reloads = 0, root;
  const gate = new Promise((yes, no) => { resolve = yes; reject = no; });
  // A rejection is supplied only after the real dynamic import starts waiting.
  const imported = Promise.withResolvers();
  const fixture = { gate, resolve, reject, calls: [], onImport: imported.resolve, admissionError: null };
  if (!blocked && !failure) resolve();
  const old = new Map();
  const location = { reload: () => { reloads++; } };
  const windowProxy = new Proxy(dom.window, { get(target, property) {
    if (property === "location") return location;
    const value = Reflect.get(target, property, target);
    return ["addEventListener", "removeEventListener", "dispatchEvent", "getComputedStyle"].includes(property)
      ? value.bind(target) : value;
  } });
  dom.window.requestIdleCallback = () => 1;
  dom.window.cancelIdleCallback = () => {};
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  for (const [key, value] of Object.entries({ window: windowProxy, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, CustomEvent: dom.window.CustomEvent,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true, __GARAGE_CHUNK_FIXTURE__: fixture })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const vite = await createServer({ root: new URL("..", import.meta.url).pathname,
    appType: "custom", logLevel: "silent", cacheDir: cache, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, plugins: [{ name: "garage-chunk-failure", enforce: "pre",
      transform(code, id) {
        if (id.endsWith("/GarageWorldReveal.tsx")) return code.replace("@react-three/fiber", "virtual:garage-frame");
      },
      resolveId(id) {
        if (id === "virtual:garage-frame") return "\0virtual:garage-frame";
        if (id.endsWith("/driveIntoOpenWorld")) return "\0virtual:garage-entry-chunk"; },
      load(id) {
        if (id === "\0virtual:garage-frame") return "export const useFrame = callback => { globalThis.__GARAGE_CHUNK_FIXTURE__.draw = callback; };";
        if (id === "\0virtual:garage-entry-chunk") return `
        const fixture = globalThis.__GARAGE_CHUNK_FIXTURE__;
        fixture.onImport();
        await fixture.gate;
        export async function driveIntoOpenWorld(hero, current) {
          fixture.calls.push({ hero, current });
          if (fixture.admissionError) throw fixture.admissionError;
          return true;
        }
      `; },
    }] });
  t.after(async () => {
    fixture.resolve();
    if (root) await act(async () => root.unmount());
    await vite.close();
    await rm(cache, { recursive: true, force: true });
    dom.window.close();
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  });
  const load = path => vite.ssrLoadModule(`/src/${path}`);
  const { useGarageParking: parking, readParkingInput, setParkingInput } = await load("game/preview/garageParkingStore.ts");
  const { useUIStore: ui } = await load("store/menus/uiStore.ts");
  const { useSocialStore: social } = await load("store/social/socialStore.ts");
  const { useHeroLoadouts: loadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
  const loading = await load("game/alpha/worldEntryLoading.ts");
  const profile = { id: "saved-account", active_character_id: "saved-career", progression: { cash: 500, credits: 25 } };
  social.setState({ view: { profile } });
  loadouts.getState().adopt(profile.id, "sierra", {});
  ui.setState({ screen: "main", overlay: null, isModeLoading: false, mainWorldJoining: false, mainWorldError: "", mainWorldReloadRequired: false });
  localStorage.setItem("saved-test-identity", "unchanged");
  const started = async () => {
    // Vite can take more than hundreds of event-loop turns to compile a cold
    // import. Wait on the module itself, retaining a bounded failure path.
    let timeout;
    try {
      await Promise.race([imported.promise, new Promise((_, fail) => {
        timeout = setTimeout(() => fail(Error("Entry module never reached the delayed import")), 10000);
      })]);
    } finally { clearTimeout(timeout); }
    if (failure) fixture.reject(new TypeError(failure));
  };
  const mount = async name => {
    const Component = typeof name === "string" ? (await load(`game/menus/${name}.tsx`))[name] : name;
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Component)));
  };
  const preserved = () => {
    assert.equal(social.getState().view.profile, profile);
    assert.equal(loadouts.getState().defaultHero, "sierra");
    assert.equal(loadouts.getState().ownerId, "saved-account");
    assert.equal(localStorage.getItem("saved-test-identity"), "unchanged");
  };
  const mountReveal = async () => {
    const { GarageWorldReveal } = await load("game/preview/GarageWorldReveal.tsx");
    root = createRoot(document.getElementById("root"));
    await act(() => root.render(h(GarageWorldReveal, { surface: { current: null } })));
  };
  return { load, mountReveal, parking, ui, social, loadouts, loading, profile, fixture, started, mount, preserved,
    reloads: () => reloads, readParkingInput, setParkingInput };
}

test("Vehicle Drive Out boards the named car once and restores the main car on rejection", async t => {
  const f = await setup(t, { blocked: true });
  const { driveGarageHero, canDriveGarageHero } = await f.load("game/preview/driveGarageHero.ts");
  const { useGarageParkingVehicle } = await f.load("game/preview/garageParkingVehicle.ts");
  const world = { id: 14, map: "binational_practice", listed: true, locked: false, mode: null };
  const view = { profile: f.profile, main_world_id: world.id, regional_world_id: world.id, worlds: [world] };
  f.social.setState({ view });
  f.ui.getState().setScreen("heroes", "vehicle");
  assert.equal(canDriveGarageHero("brz", view), true);
  assert.equal(canDriveGarageHero("sierra", view), true);
  assert.equal(canDriveGarageHero("sierra", { ...view, main_world_id: 13 }), false);
  for (const id of ["louisiana", "tank", "review-tacoma-baja", "unknown"]) {
    assert.equal(canDriveGarageHero(id, view), false);
    assert.throws(() => driveGarageHero(id), /cannot drive out/);
  }
  assert.equal(canDriveGarageHero("brz", { ...view, main_world_id: 13 }), false);
  assert.equal(canDriveGarageHero("brz", { ...view, worlds: [{ ...world, locked: true }] }), false);
  assert.equal(canDriveGarageHero("sierra", { ...view, regional_world_id: null, worlds: [{ ...world, map: "harbor_gate" }] }), true);
  assert.equal(f.ui.getState().screen, "heroes");
  await f.mount(function ParkedModel() { return h("span", null, useGarageParkingVehicle().model); });
  const model = () => document.getElementById("root").textContent;
  assert.equal(model(), "sierra");
  f.ui.getState().setOverlay("settings");
  driveGarageHero("brz");
  assert.equal(f.parking.getState().departurePhase, null);
  f.ui.getState().setOverlay(null);
  await act(async () => { driveGarageHero("brz"); driveGarageHero("brz"); });
  await f.started();
  assert.equal(f.ui.getState().screen, "main");
  assert.equal(f.ui.getState().mainWorldJoining, true);
  assert.equal(f.parking.getState().departurePhase, "boarding");
  assert.equal(model(), "brz");
  f.preserved();
  f.fixture.admissionError = Error("Driveway occupied");
  await act(async () => {
    f.fixture.resolve();
    for (let i = 0; i < 500 && f.ui.getState().mainWorldJoining; ++i) await nextTurn();
  });
  assert.deepEqual(f.fixture.calls.map(call => call.hero), ["brz"]);
  assert.match(f.ui.getState().mainWorldError, /Driveway occupied/);
  assert.equal(f.parking.getState().departurePhase, null);
  assert.equal(model(), "sierra");
  f.preserved();
});

test("the reported missing chunk leaves manual Drive recoverable and reload is explicit", async t => {
  const f = await setup(t, { failure: reportedFailure });
  f.parking.getState().start();
  f.setParkingInput("keyboard", 1, .5);
  const failed = f.parking.getState().depart("sierra");
  await f.started();
  await failed;
  assert.equal(f.parking.getState().driving, true);
  assert.equal(f.parking.getState().joining, false);
  assert.equal(f.parking.getState().committingDeparture, false);
  assert.equal(f.parking.getState().reloadRequired, true);
  assert.match(f.parking.getState().error, /Reload the game/);
  assert.doesNotMatch(f.parking.getState().error, /https:|update/);
  assert.deepEqual(f.fixture.calls, [], "no admission or spawn function ran");
  assert.deepEqual(f.readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
  assert.equal(f.ui.getState().screen, "main");
  assert.equal(f.reloads(), 0);
  f.preserved();
  await f.mount("GarageDriveOverlay");
  const button = document.querySelector("[data-garage-retry]");
  assert.equal(button.getAttribute("aria-label"), "Reload game");
  await act(async () => button.click());
  assert.equal(f.reloads(), 1);
  await act(async () => window.dispatchEvent(new window.KeyboardEvent("keydown", { code: "Enter", key: "Enter", bubbles: true, cancelable: true })));
  assert.equal(f.reloads(), 1, "repeated activation cannot loop reloads in one page");
  f.preserved();
});

test("Enter World reports a failed chunk at the station and reloads without starting another departure", async t => {
  const f = await setup(t, { failure: reportedFailure });
  f.ui.getState().setActiveMenuIndex(0);
  f.ui.getState().activateActiveMenuSelection();
  await f.started();
  for (let i = 0; i < 500 && f.ui.getState().mainWorldJoining; i++) await nextTurn();
  assert.equal(f.ui.getState().mainWorldJoining, false);
  assert.equal(f.ui.getState().mainWorldReloadRequired, true);
  assert.equal(f.parking.getState().departurePhase, null);
  assert.equal(f.ui.getState().screen, "main");
  assert.equal(f.reloads(), 0);
  f.preserved();
  await f.mount("MainMenu");
  assert.equal(document.querySelector('[data-station-anchor="enter_world"] [role="button"]').getAttribute("aria-label"), "Reload game");
  assert.equal(document.querySelector(".garage-menu-continue").getAttribute("aria-label"), "Continue", "the footer also activates focused header tabs");
  await act(async () => f.ui.getState().activateActiveMenuSelection());
  assert.equal(f.reloads(), 1);
  assert.deepEqual(f.fixture.calls, []);
  assert.equal(f.parking.getState().departurePhase, null);
  f.preserved();
});

test("ordinary admission errors keep Retry and do not become a reload or change the selected car", async t => {
  const f = await setup(t);
  f.fixture.admissionError = Error("The arrival lane is occupied. Try again.");
  f.parking.getState().start();
  await f.parking.getState().depart("sierra");
  assert.equal(f.parking.getState().reloadRequired, false);
  assert.match(f.parking.getState().error, /arrival lane/);
  await f.mount("GarageDriveOverlay");
  assert.equal(document.querySelector("[data-garage-retry]").getAttribute("aria-label"), "Retry");
  f.fixture.admissionError = null;
  await act(async () => document.querySelector("[data-garage-retry]").click());
  assert.equal(f.fixture.calls.length, 2);
  assert(f.fixture.calls.every(call => call.hero === "sierra"));
  assert.equal(f.parking.getState().error, "");
  assert.equal(f.reloads(), 0);
  f.preserved();
});

test("a failed parked-vehicle chunk reports Reload even while departure code is pending", async t => {
  const f = await setup(t, { blocked: true });
  f.ui.getState().setActiveMenuIndex(0);
  f.ui.getState().activateActiveMenuSelection();
  await f.started();
  f.parking.getState().failVehicleLoad(new TypeError(reportedFailure));
  for (let i = 0; i < 500 && f.ui.getState().mainWorldJoining; i++) await nextTurn();
  assert.equal(f.ui.getState().mainWorldJoining, false);
  assert.equal(f.ui.getState().mainWorldReloadRequired, true);
  assert.match(f.ui.getState().mainWorldError, /Reload the game/);
  assert.equal(f.parking.getState().departurePhase, null);
  f.fixture.resolve(); await nextTurn(); await nextTurn();
  assert.deepEqual(f.fixture.calls, [], "a late entry module cannot revive the failed vehicle request");

  f.parking.getState().start();
  f.parking.getState().failVehicleLoad(new TypeError(reportedFailure));
  assert.equal(f.parking.getState().reloadRequired, true);
  f.parking.getState().retryDeparture("sierra");
  assert.equal(f.reloads(), 1, "manual Retry uses explicit Reload for a cached chunk rejection");
  assert.deepEqual(f.fixture.calls, []);
  f.preserved();
});

test("cancel during code loading ends boarding immediately and a late module cannot admit", async t => {
  const f = await setup(t, { blocked: true });
  const entry = f.parking.getState().startDeparture("sierra", () => true);
  await f.started();
  f.parking.getState().cancelDeparture();
  await entry;
  assert.equal(f.parking.getState().departurePhase, null);
  assert.equal(f.parking.getState().departureHeroId, null);
  f.fixture.resolve();
  await nextTurn();
  assert.deepEqual(f.fixture.calls, []);
  assert.equal(f.reloads(), 0);
  f.preserved();
});

test("a code wait timeout permits a new attempt but never resumes the expired one", async t => {
  const f = await setup(t, { blocked: true });
  const originalTimer = globalThis.setTimeout;
  let expire;
  t.mock.method(globalThis, "setTimeout", (callback, ms, ...args) => {
    if (ms === 15000) expire = callback;
    return originalTimer(callback, ms, ...args);
  });
  f.parking.getState().start();
  const entry = f.parking.getState().depart("sierra");
  await f.started();
  assert.equal(typeof expire, "function");
  expire();
  await entry;
  assert.equal(f.parking.getState().joining, false);
  assert.equal(f.parking.getState().reloadRequired, false);
  assert.match(f.parking.getState().error, /taking too long/);
  f.fixture.resolve();
  await nextTurn();
  assert.deepEqual(f.fixture.calls, []);
  await f.parking.getState().depart("sierra");
  assert.equal(f.fixture.calls.length, 1);
  assert.equal(f.reloads(), 0);
  f.preserved();
});

test("a career or selected-car change while code loads invalidates that attempt", async t => {
  for (const change of ["career", "car"]) await t.test(change, async t => {
    const f = await setup(t, { blocked: true });
    f.parking.getState().start();
    const entry = f.parking.getState().depart("sierra");
    await f.started();
    if (change === "career") f.social.setState({ view: { profile: { ...f.profile, active_character_id: "other-career" } } });
    else f.loadouts.getState().adopt(f.profile.id, "brz", {});
    f.fixture.resolve();
    await entry;
    assert.deepEqual(f.fixture.calls, []);
    assert.equal(f.parking.getState().joining, false);
    assert.equal(f.parking.getState().driving, false);
    assert.equal(f.parking.getState().error, "");
    assert.equal(f.ui.getState().screen, "main");
  });
});

test("only module loading failures request reload; other network and content errors remain distinct", async t => {
  const { loading } = await setup(t);
  for (const message of [reportedFailure, "error loading dynamically imported module: /assets/drive.js",
    "Importing a module script failed.", "Unable to preload CSS for /assets/garage.css"])
    assert.equal(loading.worldEntryFailure(new TypeError(message)).reloadRequired, true, message);
  for (const message of ["Failed to fetch", "The Harbor is full.", "Staging asset missing from release: /models/decoration.glb"])
    assert.deepEqual(loading.worldEntryFailure(Error(message)), { error: message, reloadRequired: false });
});

test("the reveal releases manual Drive only after a matching map frame", async t => {
  const f = await setup(t);
  const { useWorldStore } = await f.load("store/world/worldStore.ts");
  const { useWorldCatalog } = await f.load("store/selection/worldCatalog.ts");
  const { usePreferencesStore } = await f.load("store/preferences/preferencesStore.ts");
  usePreferencesStore.setState({ reducedMotion: true });
  f.parking.setState({ driving: true, committingDeparture: true });
  const map = "harbor_gate";
  useWorldCatalog.setState({ maps: [{ id: map }] });
  useWorldStore.getState().setMap({ map_id: "wrong-map" });
  await f.mountReveal();
  f.fixture.draw();
  await new Promise(requestAnimationFrame);
  assert.equal(f.parking.getState().committingDeparture, true);
  await act(() => useWorldStore.getState().setMap({ map_id: map }));
  f.fixture.draw();
  assert.equal(f.parking.getState().committingDeparture, true);
  await new Promise(requestAnimationFrame);
  assert.equal(f.parking.getState().driving, false);
  assert.equal(f.parking.getState().committingDeparture, false);
});
