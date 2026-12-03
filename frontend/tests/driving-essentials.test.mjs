import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("live essentials retain Camera and route contextual interactions through Actions", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), sent = [];
  let vite, root, transport;
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    constructor(url) { this.url = url; }
    send(value) { if (typeof value === "string") sent.push(JSON.parse(value)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: TestSocket, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  HTMLElement.prototype.scrollIntoView = () => {};
  try {
    vite = await createServer({ mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") }, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { DrivingOverlay } = await load("ui/DrivingHUD.tsx");
    const { bottomCenterControlPlacement } = await load("ui/worldCommsLayout.ts");
    const { TacticalWheel, TacticalLifecycle } = await load("ui/Tactical/TacticalWheel.tsx");
    const { tacticalInputAllowed, tacticalSession } = await load("ui/Tactical/tacticalStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts");
    const transitions = await load("game/hub/hubTransitionStore.ts");
    const { receiveHubResult } = await load("game/hub/hubControls.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useInputStore: input } = await load("store/input/inputStore.ts");
    const { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    transport = await load("net/rustSocket.ts");
    transport.connectRustServer();
    const car = { id: "me", kind: "car", vehicle_id: "brz", room_id: 4, position: [0, 0, 0], rotation: [0, 0, 0, 1], speed: 0, rpm: 800, gear: 1, vehicle_mask: 0, player_mask: 0 };
    const snapshot = extra => ({ tick: 1, entities: [{ ...car, ...extra }], received_at_ms: performance.now() });
    network.setState({ connected: true, playerId: "me", room_id: 4, snapshot: snapshot() });
    world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r1" } });
    hub.setState({ world: 4, actors: {}, walkingVehicles: ["brz"], pending: null });
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    game.setState({ camera: "DEFAULT", editor: false });
    preferences.getState().update({ inputDevice: "keyboard", hudGroups: Object.fromEntries(Object.keys(preferences.getState().hudGroups).map(id => [id, false])) });
    function Harness() {
      const overlay = ui(state => state.overlay);
      return h(Fragment, null, h(TacticalLifecycle), overlay === "tactical" ? h(TacticalWheel) : h(DrivingOverlay, { hud: false }));
    }
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Harness)));
    const cameraButton = () => document.querySelector(".driving-camera-action");
    const launcher = () => document.querySelector("[data-actions-launcher]");
    const contextAction = () => document.querySelector('[data-tactical-id="context"]');
    const openActions = async () => act(async () => {
      network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
      assert(tacticalInputAllowed(), JSON.stringify({ session: tacticalSession(), connected: network.getState().connected, overlay: ui.getState().overlay, room: network.getState().room_id, hidden: document.hidden }));
      launcher().click();
      assert.equal(ui.getState().overlay, "tactical", "the separate Actions launcher opens its guarded route");
    });
    const closeActions = async () => act(async () => document.querySelector('[data-tactical-header="close"]').click());

    await t.test("hidden HUD keeps a corner header, separate Actions and one center Comms entry", async () => {
      assert.equal(document.querySelector(".driving-hud"), null);
      assert(document.querySelector("[data-driving-controls]"));
      assert.match(document.querySelector(".driving-brake-hints").textContent, /SpaceService brake.*BE-brake · hold/);
      assert.match(cameraButton().getAttribute("aria-label"), /Change camera.*Chase/);
      assert(cameraButton().closest(".gameplay-header.angled-tab-header .garage-entry-actions"));
      assert(document.querySelector('.gameplay-header .joined-header-action[aria-label="Pause menu"]'));
      assert.equal(document.querySelector(".driving-essential-actions"), null, "the old top-center toolbar is absent");
      assert.equal(launcher().getAttribute("aria-label"), "Open actions");
      assert.equal(document.querySelectorAll("[data-actions-launcher]").length, 1);
      assert.equal(document.querySelectorAll("[data-comms-launcher]").length, 1);
      assert(document.querySelector('.world-comms-dock[data-driving-controls] [data-comms-launcher]'), "the single Comms dock survives optional HUD visibility");
      assert(document.querySelector('.drive-actions-fallback [data-actions-launcher]'), "general Actions has a separate fallback");
      assert.equal(document.querySelector(".driving-exit-action"), null);
      assert.equal(document.querySelector(".driving-help-action"), null);
      assert.equal(document.querySelector(".hub-actions"), null, "the old driving exit chip is not duplicated");
      await act(async () => preferences.getState().update({ bindings: { ...preferences.getState().bindings, brake: "KeyI", handbrake: "KeyG" } }));
      const hints = document.querySelector(".driving-brake-hints");
      assert.deepEqual([...hints.querySelectorAll("[data-keyboard-key]")].map(element => element.dataset.keyboardKey), ["I", "G"]);
    });
    await t.test("the center Comms hit area clears instruments and transparent physical controls without moving their anchors", () => {
      const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
      for (const [width, height, obstacles] of [
        [844, 390, [box(280, 310, 300, 72), box(640, 180, 194, 202)]],
        [390, 844, [box(12, 754, 366, 78), box(200, 562, 180, 184), box(20, 590, 115, 150)]],
      ]) {
        const original = structuredClone(obstacles), size = { width: 104, height: 44 };
        const placement = bottomCenterControlPlacement(width, height, size, 12, obstacles);
        const control = box(placement.left, height - placement.bottom - size.height, size.width, size.height);
        assert.equal(control.left + control.width / 2, width / 2, "the horizontal center anchor is retained");
        assert(control.top >= 0 && control.bottom <= height - 12);
        for (const other of obstacles) assert(control.right <= other.left || control.left >= other.right || control.bottom <= other.top || control.top >= other.bottom, "no physical hit area is covered");
        assert.deepEqual(obstacles, original, "the layout does not relocate instruments or driving controls");
        assert.deepEqual(bottomCenterControlPlacement(width, height, size, 12, obstacles), placement, "repeated layout passes remain stable");
      }
    });
    await t.test("a chosen command restores caption clearance above the lifted Comms dock on a short phone", async () => {
      const oldRect = HTMLElement.prototype.getBoundingClientRect;
      const viewport = new Map(["innerWidth", "innerHeight"].map(key => [key, Object.getOwnPropertyDescriptor(window, key)]));
      const instrument = document.createElement("div"), map = document.createElement("div");
      instrument.className = "center-combat-dock"; map.className = "hud-utilities";
      let expandedMap = false;
      const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() { return this; } });
      try {
        await act(async () => root.render(null));
        Object.defineProperty(window, "innerWidth", { value: 667, configurable: true });
        Object.defineProperty(window, "innerHeight", { value: 375, configurable: true });
        HTMLElement.prototype.getBoundingClientRect = function () {
          if (this === instrument) return rect(200, 316, 267, 47);
          if (this === map) return rect(200, 52, expandedMap ? 400 : 44, expandedMap ? 260 : 44);
          if (this.matches(".world-comms-dock")) return rect(281.5, 375 - (parseFloat(this.style.bottom) || 12) - 44, 104, 44);
          return oldRect.call(this);
        };
        document.body.append(instrument, map);
        await act(async () => {
          network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
          root.render(h(Harness));
        });
        const clearance = () => document.documentElement.style.getPropertyValue("--world-comms-clearance");
        assert.equal(document.querySelector(".world-comms-dock").style.bottom, "67px");
        assert.equal(clearance(), "119px", "caption clearance is shared on the document ancestor, above the real dock");
        await act(async () => {
          network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
          document.querySelector("[data-comms-launcher]").click();
        });
        assert.equal(ui.getState().overlay, "tactical");
        assert.equal(clearance(), "", "retiring the gameplay dock cleans up its shared reservation");
        await act(async () => document.querySelector('[data-choice-id="movement"]').click());
        expandedMap = true;
        await act(async () => {
          network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
          document.querySelector('.choice-wheel-option:not(.choice-wheel-center):not([aria-disabled="true"])').click();
        });
        assert.equal(ui.getState().overlay, null);
        assert.ok(document.querySelector(".tactical-preview-caption"), "the actual local command caption is visible after choosing");
        assert.equal(clearance(), "119px", "the remounted dock restores shared clearance before the caption paints");
        assert.equal(document.querySelector(".hub-controls").style.getPropertyValue("--hub-comms-clearance"), "119px");
        assert.equal(document.querySelector(".world-comms-dock").style.bottom, "67px", "expanding the map does not move Comms");
        assert.equal(375 - parseFloat(clearance()), document.querySelector(".world-comms-dock").getBoundingClientRect().top - 8,
          "the caption's reserved bottom edge is eight pixels above the launcher");
        await act(async () => root.render(null));
        assert.equal(clearance(), "", "leaving gameplay removes the shared caption inset");
      } finally {
        await act(async () => root.render(null));
        instrument.remove(); map.remove();
        HTMLElement.prototype.getBoundingClientRect = oldRect;
        for (const [key, descriptor] of viewport) {
          if (descriptor) Object.defineProperty(window, key, descriptor);
          else delete window[key];
        }
        await act(async () => {
          network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
          ui.setState({ overlay: null }); root.render(h(Harness));
        });
      }
    });
    await t.test("clicking camera advances the actual view without releasing held throttle", async () => {
      input.getState().setAnalogFromSource("keyboard", { throttle: 1 });
      await act(async () => cameraButton().click());
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.match(cameraButton().getAttribute("aria-label"), /Driver/);
      assert.equal(input.getState().input.throttle, 1);
      await act(async () => cameraButton().click());
      assert.equal(game.getState().camera, "BIRDS_EYE");
      input.getState().releaseControls();
    });
    await t.test("driving hint dismissal persists through menus and reload hydration without changing inputs", async () => {
      input.getState().setAnalogFromSource("keyboard", { throttle: .6, brake: .4 });
      await act(async () => document.querySelector('[aria-label="Clear driving hints"]').click());
      assert.equal(document.querySelector(".driving-brake-hints"), null);
      assert(cameraButton()); assert(launcher());
      assert.equal(input.getState().input.throttle, .6);
      assert.equal(input.getState().input.brake, .4);
      const saved = localStorage.getItem("avenlab-preferences-v1");
      assert.equal(JSON.parse(saved).state.drivingHints, false);
      await openActions(); await closeActions();
      assert.equal(document.querySelector(".driving-brake-hints"), null, "closing Actions must not restore dismissed help");
      await act(async () => {
        preferences.getState().update({ drivingHints: true });
        localStorage.setItem("avenlab-preferences-v1", saved);
        await preferences.persist.rehydrate();
      });
      assert.equal(document.querySelector(".driving-brake-hints"), null, "device preference survives hydration");
      await act(async () => preferences.getState().update({ drivingHints: true }));
      assert.match(document.querySelector(".driving-brake-hints").textContent, /IService brake.*GE-brake · hold/);
      input.getState().releaseControls();
    });
    await t.test("scope immediately disables the camera button without changing the active view", async () => {
      await act(async () => combat.setState({ scope: true }));
      assert.equal(cameraButton().disabled, true);
      await act(async () => cameraButton().click());
      assert.equal(game.getState().camera, "BIRDS_EYE");
      await act(async () => combat.setState({ scope: false }));
      assert.equal(cameraButton().disabled, false);
    });
    await t.test("Actions explains exit limits and requests the server without inventing a walker", async () => {
      await act(async () => network.setState({ snapshot: snapshot({ speed: 1.01 }) }));
      await openActions();
      assert.equal(contextAction().getAttribute("aria-disabled"), "true");
      assert.match(contextAction().textContent, /Stop to get out/);
      const count = sent.filter(value => value.type === "hub_interact").length;
      await act(async () => contextAction().click());
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count);
      await act(async () => network.setState({ snapshot: snapshot({ vehicle_id: "tank" }) }));
      assert.match(contextAction().textContent, /unavailable for this vehicle/);
      await act(async () => { hub.setState({ world: null }); network.setState({ snapshot: snapshot() }); });
      assert.match(contextAction().textContent, /unavailable in this world/);
      await act(async () => hub.setState({ world: 4 }));
      assert.equal(contextAction().getAttribute("aria-disabled"), "false");
      await act(async () => contextAction().click());
      assert.equal(ui.getState().overlay, null);
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count, "opening the door waits for both prepared rigs");
      assert.equal(transitions.useHubTransitionStore.getState().preparing?.actorId, "me");
      const cancel = document.querySelector(".hub-transition-preparation button");
      assert(cancel, "cold preparation exposes a cancellable action in the persistent HUD");
      await act(async () => cancel.click());
      assert.equal(transitions.hubTransitionLocked("me"), false);
      assert.equal(hub.getState().pending, null);
      await act(async () => {
        transitions.hubTransitionAssetReady("me", "hero");
        transitions.hubTransitionAssetReady("me", "vehicle");
      });
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count, "late readiness cannot revive cancelled preparation");
      await openActions();
      await act(async () => contextAction().click());
      await act(async () => transitions.hubTransitionAssetReady("me", "hero"));
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count, "hero readiness alone does not send the request");
      await act(async () => transitions.hubTransitionAssetReady("me", "vehicle"));
      const request = sent.filter(value => value.type === "hub_interact").at(-1);
      assert.deepEqual({ type: request.type, target: request.target, world_id: request.world_id }, { type: "hub_interact", target: null, world_id: 4 });
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count + 1);
      assert.equal(hub.getState().actors.me, undefined, "only a server actor update can make the player walk");
      assert.equal(ui.getState().overlay, null);
      assert.equal(document.querySelector(".hub-transition-preparation"), null, "a sent request is no longer locally cancellable");
      await openActions();
      assert.equal(contextAction().getAttribute("aria-disabled"), "true");
      assert.match(contextAction().textContent, /Waiting for confirmation/);
      await act(async () => receiveHubResult({ world_id: 4, request: request.request, message: "No clear ground beside your car door." }));
      assert.equal(transitions.hubTransitionLocked("me"), false, "a rejected request releases preparation ownership");
      assert.equal(hub.getState().pending, null);
      await closeActions();
    });
    await t.test("a controller on a phone keeps View / LT / B hints and discovers Controls inside Actions", async () => {
      Object.defineProperty(navigator, "userAgent", { value: "iPhone Mobile", configurable: true });
      await act(async () => preferences.getState().update({ inputDevice: "controller" }));
      assert(cameraButton().querySelector('[data-controller-key="VIEW"]'));
      assert.match(launcher().getAttribute("title"), /LB \+ RB \+ View/);
      assert(document.querySelector('.driving-brake-hints [data-controller-key="LT"]'));
      assert(document.querySelector('.driving-brake-hints [data-controller-key="B"]'));
      assert.equal(document.querySelector(".driving-hud"), null, "a phone controller does not force the hidden touch HUD back on");
      assert.equal(document.querySelector(".driving-controls-help"), null);
      await openActions();
      assert(document.querySelector('[data-tactical-id="controls"]'));
      assert(document.querySelector('[data-tactical-id="comms"]'));
      assert.equal(document.querySelector('[data-tactical-id="controls"]').getAttribute("aria-disabled"), "false");
      await closeActions();
    });
    await t.test("walking removes car-camera controls and retains a clickable controller interaction", async () => {
      await act(async () => hub.setState({ actors: { me: { id: "me", feet: [0, 0, 0], yaw: 0, speed: 0, grounded: true } }, selected: { id: "me", label: "BRZ", kind: "vehicle", reachable: true } }));
      assert.equal(document.querySelector(".driving-essentials"), null);
      const action = document.querySelector(".hub-actions .hub-interact-action");
      assert(action.querySelector('[data-controller-key="Y"]'));
      assert.match(action.textContent, /Get in BRZ/);
      assert.equal(document.querySelector(".hub-move-stick"), null);
      assert(document.querySelector(".hub-actions [data-actions-launcher]"), "walking exposes the same Actions entry point");
      assert.equal(document.querySelectorAll("[data-comms-launcher]").length, 1);
      assert(document.querySelector(".world-comms-dock [data-comms-launcher]"), "walking retains the same center Comms owner");
      assert.equal(cameraButton(), null, "the car camera does not override the walking camera");
      assert(document.querySelector('.gameplay-header [aria-label="Pause menu"]'));
      const count = sent.filter(value => value.type === "hub_interact").length;
      await act(async () => action.click());
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count, "re-entry also waits for the actual assets");
      assert.equal(transitions.useHubTransitionStore.getState().preparing?.kind, "enter");
      await act(async () => {
        transitions.hubTransitionAssetReady("me", "hero");
        transitions.hubTransitionAssetReady("me", "vehicle");
      });
      const request = sent.filter(value => value.type === "hub_interact").at(-1);
      assert.equal(request.target, "me");
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count + 1);
      assert(hub.getState().actors.me, "the request cannot remove the authoritative walking actor");
      await act(async () => receiveHubResult({ world_id: 4, request: request.request, message: "Stand beside your car door." }));
      assert.equal(hub.getState().pending, null);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of previous) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
