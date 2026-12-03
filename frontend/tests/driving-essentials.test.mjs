import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("world controls retain corner Camera and route contextual interactions through lower Actions", async t => {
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
    const { TacticalWheel, TacticalLifecycle } = await load("ui/Tactical/TacticalWheel.tsx");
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
      launcher().click();
    });
    const closeActions = async () => act(async () => document.querySelector('[data-tactical-header="close"]').click());

    await t.test("hidden optional HUD retains corner Camera, remap-aware brakes and one lower Actions launcher", async () => {
      assert.equal(document.querySelector(".driving-hud"), null);
      assert(document.querySelector("[data-driving-controls]"));
      assert.match(document.querySelector(".driving-brake-hints").textContent, /SpaceService brake.*BE-brake · hold/);
      assert.match(cameraButton().getAttribute("aria-label"), /Change camera.*Chase/);
      assert(cameraButton().closest(".gameplay-header"), "Camera stays in the corner header when optional widgets are hidden");
      assert.equal(document.querySelector(".hub-driving-stack [data-actions-launcher], .hub-driving-stack .driving-camera-action"), null, "the old center toolbar has no interactive controls");
      assert.equal(launcher().getAttribute("aria-label"), "Open actions");
      assert.equal(document.querySelectorAll("[data-actions-launcher]").length, 1);
      assert(launcher().closest(".drive-comms-fallback"), "Actions remains reachable beside the lower Comms fallback");
      assert.equal(document.querySelectorAll("[data-comms-launcher]").length, 1);
      assert(document.querySelector('.drive-comms-fallback[data-driving-controls] [data-comms-launcher]'), "hidden keyboard HUD retains a direct reachable Comms entry");
      assert.equal(document.querySelector(".driving-exit-action"), null);
      assert.equal(document.querySelector(".driving-help-action"), null);
      assert.equal(document.querySelector(".hub-actions"), null, "the old driving exit chip is not duplicated");
      await act(async () => preferences.getState().update({ bindings: { ...preferences.getState().bindings, brake: "KeyI", handbrake: "KeyG" } }));
      const hints = document.querySelector(".driving-brake-hints");
      assert.deepEqual([...hints.querySelectorAll("[data-keyboard-key]")].map(element => element.dataset.keyboardKey), ["I", "G"]);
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
    await t.test("scope and vehicle inspection disable Camera while Pause remains reachable", async () => {
      await act(async () => combat.setState({ scope: true }));
      assert.equal(cameraButton().disabled, true);
      await act(async () => cameraButton().click());
      assert.equal(game.getState().camera, "BIRDS_EYE");
      await act(async () => combat.setState({ scope: false }));
      assert.equal(cameraButton().disabled, false);
      await act(async () => game.setState({ editor: true }));
      assert.equal(cameraButton().disabled, true, "vehicle inspection owns the camera");
      const pause = document.querySelector('.gameplay-header [aria-label="Pause menu"]');
      assert.equal(pause.disabled, false, "hidden optional HUD still offers Pause during vehicle inspection");
      await act(async () => pause.click());
      assert.equal(ui.getState().overlay, "pause", "the corner action opens the real Pause menu during inspection");
      await act(async () => { game.setState({ editor: false }); ui.getState().closeOverlay(); });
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
      assert.equal(cameraButton(), null);
      assert(document.querySelector('.gameplay-header [aria-label="Pause menu"]'), "walking retains the corner menu action");
      const action = document.querySelector(".hub-actions .hub-interact-action");
      assert(action.querySelector('[data-controller-key="Y"]'));
      assert.match(action.textContent, /Get in BRZ/);
      assert.equal(document.querySelector(".hub-move-stick"), null);
      assert(document.querySelector(".hub-actions [data-actions-launcher]"), "walking exposes the same Actions entry point");
      assert.equal(document.querySelectorAll("[data-comms-launcher]").length, 1);
      assert(document.querySelector(".hub-actions .hub-comms-slot [data-comms-launcher]"), "walking keeps Comms beside the interaction controls");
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
