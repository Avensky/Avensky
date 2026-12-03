import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { act, Component, createElement as h, StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

// Keep the production lazy instance, entry boundary, recovery actions and
// session stores. Only the imported world's code/geometry is controlled here.
test("failed world entry preserves the session and can load a fresh attempt", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "https://staging.avensky.com/", pretendToBeVisual: true });
  const cache = await mkdtemp(join(tmpdir(), "avensky-world-entry-recovery-"));
  let root, vite, reloads = 0, imports = 0, renderError = null, mountError = null, nextImport;
  const reported = [], appErrors = [], uncaught = [];
  const old = new Map();
  const fixture = { load() { imports++; return nextImport; } };
  const location = { reload() { reloads++; } };
  const windowProxy = new Proxy(dom.window, { get(target, property) {
    if (property === "location") return location;
    const value = Reflect.get(target, property, target);
    return ["addEventListener", "removeEventListener", "dispatchEvent", "getComputedStyle"].includes(property)
      ? value.bind(target) : value;
  } });
  for (const [name, value] of Object.entries({ window: windowProxy, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true, __WORLD_ENTRY_IMPORT__: fixture })) {
    old.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  t.after(async () => {
    if (root) await act(async () => root.unmount());
    if (vite) await vite.close();
    await rm(cache, { recursive: true, force: true });
    dom.window.close();
    for (const [name, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
  });
  vite = await createServer({ root: new URL("..", import.meta.url).pathname,
    appType: "custom", logLevel: "silent", cacheDir: cache, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, plugins: [{ name: "controlled-world-import", enforce: "pre",
      transform(code, id) {
        if (!id.endsWith("/game/modes/WorldEntryScene.tsx")) return;
        assert(code.includes('import("./WorldContents")'));
        return code.replace('import("./WorldContents")', "globalThis.__WORLD_ENTRY_IMPORT__.load()");
      },
    }] });
  const load = path => vite.ssrLoadModule(`/src/${path}`);
  const { WorldEntryScene } = await load("game/modes/WorldEntryScene.tsx");
  const { useUIStore: ui } = await load("store/menus/uiStore.ts");
  const { useGarageParking: parking } = await load("game/preview/garageParkingStore.ts");
  const { useSocialStore: social } = await load("store/social/socialStore.ts");
  const { useNetworkStore: network } = await load("store/session/networkStore.ts");
  const { useWorldStore: world } = await load("store/world/worldStore.ts");
  const { useHeroLoadouts: loadouts } = await load("vehicles/cosmetics/heroLoadouts.ts");
  const profile = { id: "saved-account", active_character_id: "saved-career", progression: { cash: 500, credits: 25 } };
  const snapshot = { tick: 27, entities: [{ id: "driver", vehicle_id: "brz", position: [-57.2, .43, -270] }] };
  const map = { map_id: "harbor_gate", revision: "installed-revision" };
  social.setState({ view: { profile } });
  network.setState({ connected: true, playerId: "driver", room_id: 7, worldMap: "harbor_gate", snapshot });
  world.setState({ map });
  loadouts.getState().adopt(profile.id, "brz", {});
  localStorage.setItem("saved-test-identity", "unchanged");
  const targetBase = { worldId: 7, map: "harbor_gate", playerId: "driver", vehicle: "brz",
    ownerId: profile.id, careerId: profile.active_character_id };
  let target = { ...targetBase, mode: "open_world" }, revision = 0, rootGeneration = 0;
  function ImportedWorld() {
    useLayoutEffect(() => { if (mountError) throw mountError; });
    if (renderError) throw renderError;
    return h("span", { "data-loaded-world": true }, "World loaded");
  }
  class AppBoundary extends Component {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error) { appErrors.push(error); }
    render() { return this.state.failed ? h("div", { "data-app-failed": true }) : this.props.children; }
  }
  function EntryMount() {
    const screen = ui(state => state.screen);
    return screen === "sandbox" || screen === "world_builder"
      ? h(WorldEntryScene, { screen, editorOpen: false, target })
      : h("div", { "data-recovery-menu": screen });
  }
  const render = () => root.render(h(StrictMode, null,
    h(AppBoundary, { key: rootGeneration }, h(EntryMount, { revision: ++revision }))));
  root = createRoot(document.getElementById("root"), {
    onCaughtError(error) { reported.push(error); }, onUncaughtError(error) { uncaught.push(error); },
  });
  const begin = async ({ mode = "open_world", handoff = false, screen = "sandbox" } = {}) => {
    target = { ...targetBase, mode };
    await act(async () => {
      ui.getState().setScreen("main");
      parking.setState({ committingDeparture: false, departurePhase: null, departureTarget: null, driving: false });
      render();
    });
    await act(async () => {
      if (handoff) parking.setState({ committingDeparture: true, departureTarget: target });
      ui.getState().startModeLoading(screen, "Entering the world…");
    });
  };
  const preserved = () => {
    assert.equal(social.getState().view.profile, profile);
    assert.equal(network.getState().connected, true);
    assert.equal(network.getState().room_id, 7);
    assert.equal(network.getState().playerId, "driver");
    assert.equal(network.getState().snapshot, snapshot);
    assert.equal(world.getState().map, map);
    assert.equal(loadouts.getState().ownerId, profile.id);
    assert.equal(loadouts.getState().defaultHero, "brz");
    assert.equal(localStorage.getItem("saved-test-identity"), "unchanged");
    assert.deepEqual(uncaught, []);
  };
  const rejectImport = async error => {
    let reject;
    nextImport = new Promise((_, no) => { reject = no; });
    await begin();
    assert.equal(ui.getState().isModeLoading, true);
    await act(async () => reject(error));
  };

  await t.test("a rejected WorldContents chunk returns to the explicit Reload action", async () => {
    const error = new TypeError("Failed to fetch dynamically imported module: /assets/WorldContents-old.js");
    await rejectImport(error);
    assert(reported.includes(error), "the real lazy rejection reached the scoped boundary");
    assert.deepEqual(appErrors, [], "the application and its recovery menu stay mounted");
    assert.equal(ui.getState().screen, "main");
    assert.equal(ui.getState().isModeLoading, false);
    assert.equal(ui.getState().mainWorldReloadRequired, true);
    assert.match(ui.getState().mainWorldError, /Reload the game/);
    assert.equal(reloads, 0, "errors never reload automatically");
    await act(async () => ui.getState().activateActiveMenuSelection());
    assert.equal(reloads, 1, "the existing menu action owns the explicit reload");
    preserved();
  });

  await t.test("ordinary rejection can retry through a fresh lazy instance", async () => {
    const count = imports;
    await rejectImport(Error("The world module was interrupted. Try again."));
    assert.equal(ui.getState().mainWorldReloadRequired, false);
    assert.match(ui.getState().mainWorldError, /interrupted/);
    assert.equal(imports, count + 1);
    nextImport = Promise.resolve({ default: ImportedWorld });
    await begin();
    assert.equal(imports, count + 2, "retry invokes the loader again, instead of replaying React.lazy's rejection");
    assert(document.querySelector("[data-loaded-world]"));
    assert.equal(ui.getState().screen, "sandbox");
    assert.equal(ui.getState().isModeLoading, true, "success still waits for the existing first-frame gate");
    assert.deepEqual(appErrors, []);
    preserved();
  });

  for (const phase of ["render", "mount"]) await t.test(`an initial ${phase} failure releases the garage handoff and permits retry`, async () => {
    const error = Error(`The initial world ${phase} failed.`);
    if (phase === "render") renderError = error; else mountError = error;
    nextImport = Promise.resolve({ default: ImportedWorld });
    await begin({ handoff: true });
    assert.equal(ui.getState().screen, "main");
    assert.equal(ui.getState().isModeLoading, false);
    assert.equal(ui.getState().mainWorldReloadRequired, false);
    assert.equal(parking.getState().committingDeparture, false);
    assert.equal(parking.getState().departureTarget, null);
    assert(reported.includes(error));
    assert.deepEqual(appErrors, []);
    renderError = mountError = null;
    await begin();
    assert(document.querySelector("[data-loaded-world]"));
    preserved();
  });

  await t.test("ordinary match entry failure keeps the existing mode-selection recovery", async () => {
    renderError = Error("The match world could not mount.");
    nextImport = Promise.resolve({ default: ImportedWorld });
    await begin({ mode: "quickplay" });
    assert.equal(ui.getState().screen, "mode_select");
    assert.equal(social.getState().recoveryMessage, renderError.message);
    assert.deepEqual(appErrors, []);
    renderError = null;
    preserved();
  });

  await t.test("errors after entry and in World Builder retain application error handling", async () => {
    for (const screen of ["sandbox", "world_builder"]) {
      rootGeneration++;
      nextImport = Promise.resolve({ default: ImportedWorld });
      await begin({ screen });
      await act(async () => ui.getState().finishModeLoading());
      const error = Error(`${screen} steady-state error`);
      renderError = error;
      await act(async () => render());
      assert.equal(appErrors.at(-1), error);
      assert(document.querySelector("[data-app-failed]"));
      assert.equal(ui.getState().screen, screen, "the entry boundary must not return active gameplay to the garage");
      assert.equal(ui.getState().mainWorldError, "");
      renderError = null;
      preserved();
    }
  });
});
