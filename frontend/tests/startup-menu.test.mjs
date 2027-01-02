import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, StrictMode } from "react";

test("real App removes the startup cover and opens the latest main menu without video, WebGL or a backend", async () => {
  const dom = new JSDOM(
    '<div id="startup-screen">LOGO</div><div id="root"></div>',
    { url: "http://localhost/", pretendToBeVisual: true },
  );
  class OfflineSocket extends dom.window.EventTarget {
    static OPEN = 1;
    static CONNECTING = 0;
    readyState = 0;
    bufferedAmount = 0;
    send() {}
    close() {
      this.readyState = 3;
      this.onclose?.();
      this.dispatchEvent(new dom.window.Event("close"));
    }
  }
  // Orientation checks mount the real canvas wrapper, but JSDOM has no layout
  // or WebGL. Leave its size at zero; real rendering is checked in the browser.
  class UnmeasuredResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  dom.window.ResizeObserver = UnmeasuredResizeObserver;
  const previous = new Map();
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    screen: dom.window.screen,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage,
    WebSocket: OfflineSocket,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLMediaElement.prototype.play = () =>
    Promise.reject(new Error("Autoplay blocked"));
  dom.window.HTMLMediaElement.prototype.pause = () => {};
  document.hasFocus = () => true;
  navigator.getGamepads = () => [];
  const { createRoot } = await import("react-dom/client");
  const menus = [];
  const server = await createServer({
    plugins: [{
      name: "trace-menu-pages",
      enforce: "pre",
      load(id) {
        const page = /\/game\/menus\/(SettingsMenu|CareerMenu|MissionsMenu)\.tsx$/.exec(id)?.[1];
        if (page) menus.push(page);
      },
    }],
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  let root, transport;
  try {
    const { default: App } = await server.ssrLoadModule("/src/App.tsx");
    const { useUIStore: ui } = await server.ssrLoadModule(
      "/src/store/menus/uiStore.ts",
    );
    transport = await server.ssrLoadModule("/src/net/rustSocket.ts");
    ui.setState({ screen: "main", overlay: null, isModeLoading: false });
    root = createRoot(document.getElementById("root"));
    await act(async () => {
      root.render(h(StrictMode, null, h(App)));
    });
    await act(async () => {
      await server.ssrLoadModule("/src/game/GameUI.tsx");
      await new Promise(resolve => window.requestAnimationFrame(resolve));
    });
    assert.equal(
      document.getElementById("startup-screen"),
      null,
      "startup cover must be removed after React commits",
    );
    assert.ok(document.querySelector(".main-menu"));
    assert.equal(document.querySelector(".main-menu .menu-home-content .menu-panel-frame"), null);
    const main = document.querySelector(".main-menu");
    const rosterBack = main.querySelector('[aria-label="Back to character selection"]');
    assert.ok(rosterBack, "the branded header returns to the character roster");
    assert.ok(rosterBack.textContent.toLowerCase().includes("avensky") || rosterBack.querySelector("img, svg"));
    const shortcuts = main.querySelector('nav[aria-label="Garage shortcuts"]');
    assert.ok(shortcuts, "the garage header exposes its shortcut tabs");
    for (const name of ["Career", "Social", "Settings"]) assert.ok(shortcuts.querySelector(`[aria-label="${name}"]`), name);
    assert.deepEqual(Array.from(main.querySelectorAll("[data-station-anchor]"), station => station.dataset.stationAnchor), [
      "enter_world", "wardrobe", "vehicle", "world_editor",
    ]);
    assert.ok(main.querySelector('[aria-label="Continue"]'));
    assert.equal(
      document.querySelector("canvas"),
      null,
      "main menu must not need WebGL",
    );
    const { useSocialStore: social } = await server.ssrLoadModule("/src/store/social/socialStore.ts");
    const originalSocial = social.getState();
    const choice = { id: "mara-vega", outfit: "dockwear" };
    const slot = { id: "career-2", name: "Vega", style: "original", level: 1, appearance: choice };
    const profileData = { id: "account", name: "Vega", active_character_id: slot.id,
      characters: [slot], progression: { character: choice, tier: "Bronze", prestige: 0,
        level: 1, xp: 0, required_xp: 100, credits: 0 } };
    const view = { profile: profileData, players: [], teammates: [], requests: [], groups: [],
      worlds: [], world_invites: [], maps: [], limits: { max_active_worlds: 1 } };
    await act(async () => {
      social.setState({ view, profileOwner: profileData.id, stagingSignIn: true,
        registeredProfile: true, profileStatus: "ready", available: true });
      ui.getState().setScreen("welcome");
    });
    const garage = globalThis.__avenskyGarage;
    const actor = () => garage.preview?.contents.props.children.find(child => child?.props?.choice);
    assert.equal(actor().props.choice, choice);
    const handoffs = [];
    const observe = () => handoffs.push(actor()?.type);
    garage.listeners.add(observe);
    const actorType = actor().type;
    try {
      await act(async () => {
        // An acknowledgement is a fresh object, even when its clothes are identical.
        social.getState().acknowledgeCharacter(structuredClone(profileData));
        ui.getState().setScreen("main");
      });
      assert.equal(actor().props.mode, "main");
      assert.deepEqual(actor().props.choice, choice);
      await act(async () => {
        ui.getState().setScreen("welcome", "account");
        await server.ssrLoadModule("/src/game/characters/GarageProfilePanel.tsx");
      });
      assert.equal(actor().props.mode, "profile");
      await act(async () => ui.getState().setScreen("main"));
      assert.ok(handoffs.length >= 3);
      assert.ok(handoffs.every(type => type === actorType), "route changes never release ownership of the live actor");
      await act(async () => social.setState({ view: { ...view, profile: { ...profileData, active_character_id: null, characters: [] } } }));
      assert.equal(actor(), undefined, "a player with no careers does not get a draft or a default actor");
      assert.ok(garage.preview, "the empty garage still frames the station props");
    } finally {
      garage.listeners.delete(observe);
      await act(async () => social.setState(originalSocial));
    }
    assert.equal(actor(), undefined, "a main menu without a selected character keeps only the room and stations");
    const settings = document.querySelector('.main-menu [aria-label="Settings"]');
    assert.ok(settings);
    assert.deepEqual(menus, [], "the main garage has not loaded any of the three pages");
    await act(async () => settings.click());
    assert.equal(
      ui.getState().screen,
      "settings",
      "main menu remains interactive with unavailable media/backend",
    );
    await act(async () => ui.setState({ screen: "main", overlay: null }));
    assert.ok(document.querySelector(".main-menu"));

    const portraitQuery = new dom.window.EventTarget();
    portraitQuery.matches = true;
    window.matchMedia = (query) => query === "(orientation: portrait)"
      ? portraitQuery : new dom.window.EventTarget();
    const { usePreferencesStore: prefs } = await server.ssrLoadModule(
      "/src/store/preferences/preferencesStore.ts",
    );
    const { useInputStore: input } = await server.ssrLoadModule("/src/store/input/inputStore.ts");
    await act(async () => {
      prefs.getState().update({ menuHeaderStyle: "classic" });
      ui.setState({ screen: "settings", settingsTab: "display" });
    });
    // Returning to the main screen while the first request is pending must
    // not open a stale page. Reopening Settings shares that same import.
    for (let i = 0; i < 200 && document.querySelector(".menu-loading"); i++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    }
    assert.deepEqual(menus, ["SettingsMenu"]);
    assert(document.querySelector(".tabbed-menu-header"), "desktop can use Classic");
    assert.equal(document.querySelector(".mobile-rotate-screen"), null);

    Object.defineProperty(navigator, "userAgent", { value: "iPhone Mobile Safari", configurable: true });
    await act(async () => root.render(h(StrictMode, null, h(App, { key: "phone" }))));
    assert.match(document.querySelector(".mobile-rotate-screen").textContent, /Rotate to play/i);
    assert(document.querySelector(".game-viewport[inert]"));
    const rotate = (portrait) => act(async () => {
      portraitQuery.matches = portrait;
      portraitQuery.dispatchEvent(new window.Event("change"));
    });
    await rotate(false);
    assert.equal(document.querySelector(".mobile-rotate-screen"), null);
    assert(document.querySelector(".angled-tab-header .angled-header-tabs"));
    assert.equal(document.querySelector(".menu-frame-footer kbd"), null, "mobile defaults to touch");
    const tab = [...document.querySelectorAll('[role="tab"]')].find((button) => button.textContent === "Appearance");
    await act(async () => tab.click());
    assert(document.querySelector('[data-menu-row="menu-header-style"]').disabled);
    await act(async () => input.getState().setAnalogFromSource("gamepad", { throttle: 0.5 }));
    await rotate(true);
    assert(document.querySelector(".game-viewport[inert]"));
    assert.equal(input.getState().input.throttle, 0, "rotation releases held driving input");
    await rotate(false);
    assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, "Appearance");
    await act(async () => document.querySelector(".controller-shortcut-back").click());
    assert.equal(ui.getState().screen, "main");

    await rotate(true);
    assert.equal(document.querySelector(".mobile-rotate-screen"), null);
    assert.ok(document.querySelector(".main-menu .garage-orbit-surface"));

    for (const station of ["wardrobe", "vehicle"]) {
      await act(async () => {
        // The first focus in the room warms the station UI before activation.
        const { loadGarageWorkshop } = await server.ssrLoadModule("/src/game/heroes/loadGarageWorkshop.ts");
        await loadGarageWorkshop();
        ui.getState().setScreen("heroes", station);
      });
      assert.equal(document.querySelector(".mobile-rotate-screen"), null, station + " opens in portrait");
      assert.equal(document.querySelector(".game-viewport[inert]"), null);
      await act(async () => ui.getState().setScreen("main"));
    }

    // The editor has a portrait sheet of its own. The gameplay orientation
    // guard must not make that responsive UI inert in the actual App shell.
    await act(async () => {
      await server.ssrLoadModule("/src/worldBuilder/panels/WorldBuilderPanel.tsx");
      ui.setState({ screen: "world_builder", overlay: null });
    });
    assert.equal(document.querySelector(".mobile-rotate-screen"), null, "standalone world editing opens in portrait");
    assert.equal(document.querySelector(".game-viewport[inert]"), null);
    await act(async () => ui.setState({ screen: "sandbox", overlay: "world_builder" }));
    assert.equal(document.querySelector(".mobile-rotate-screen"), null, "an admitted world editor also opens in portrait");
    assert.equal(document.querySelector(".game-viewport[inert]"), null);
    await act(async () => ui.setState({ overlay: null }));
    assert.ok(document.querySelector(".mobile-rotate-screen"), "leaving the editor retains gameplay's landscape requirement");
    assert.ok(document.querySelector(".game-viewport[inert]"));
    await act(async () => ui.setState({ screen: "main", overlay: null }));

    const { ModeLoadingScreen } = await server.ssrLoadModule(
      "/src/game/ModeLoadingScreen.tsx",
    );
    await act(async () => root.render(h(ModeLoadingScreen)));
    for (const screen of ["sandbox_setup"]) {
      await act(async () =>
        ui.setState({
          screen,
          isModeLoading: true,
          loadingLabel: "PREPARING SELECTION",
        }),
      );
      assert.equal(
        document.getElementById("root").childElementCount,
        0,
        "selection must leave the native grid stage visible instead of a loading card/video",
      );
      assert.equal(
        ui.getState().isModeLoading,
        true,
        "hiding the card must not bypass the readiness gate",
      );
    }
    await act(async () =>
      ui.setState({ screen: "sandbox", loadingLabel: "LOADING SANDBOX" }),
    );
    assert.equal(
      document.querySelector("h1")?.textContent,
      "LOADING SANDBOX",
      "gameplay keeps its loading screen",
    );
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer();
    await server.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
