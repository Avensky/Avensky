import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("world controls remove the Actions toolbar while retaining direct Camera, Comms and guarded interaction", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), sent = [];
  let vite, root, transport, stopRecovery;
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
    const { openTactical } = await load("ui/Tactical/tacticalStore.ts");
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
    const recovery = await load("components/camera/recoveryCamera.ts");
    stopRecovery = recovery.watchRecoveryCamera();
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
    const exitButton = () => document.querySelector(".driving-exit-action");
    const assertNoToolbar = () => assert.equal(document.querySelector("[data-actions-launcher], .driving-essentials, .driving-brake-hints"), null);
    const openActions = async () => act(async () => {
      network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
      openTactical("actions");
    });
    const closeActions = async () => act(async () => document.querySelector('[data-tactical-header="close"]').click());

    await t.test("hidden optional HUD retains direct controls without an Actions toolbar or brake strip", async () => {
      assert.equal(document.querySelector(".driving-hud"), null);
      assert(document.querySelector("[data-driving-controls]"));
      assertNoToolbar();
      assert.match(cameraButton().getAttribute("aria-label"), /Change camera.*Chase/);
      assert(cameraButton().closest(".gameplay-header"), "Camera stays in the corner header when optional widgets are hidden");
      assert.equal(document.querySelector(".hub-driving-stack .driving-camera-action"), null, "the old center toolbar has no interactive controls");
      assert.equal(exitButton().getAttribute("aria-label"), "Get out");
      assert(exitButton().closest(".drive-comms-fallback"), "touch interaction remains directly available without an Actions menu");
      assert.equal(document.querySelectorAll("[data-comms-launcher]").length, 1);
      assert(document.querySelector('.drive-comms-fallback[data-driving-controls] [data-comms-launcher]'), "hidden keyboard HUD retains a direct reachable Comms entry");
      assert.equal(document.querySelector(".driving-help-action"), null);
      assert.equal(document.querySelector(".hub-actions"), null, "the old driving exit chip is not duplicated");
      await act(async () => preferences.getState().update({ bindings: { ...preferences.getState().bindings, brake: "KeyI", handbrake: "KeyG" } }));
      assertNoToolbar();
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
    await t.test("saved hint preferences and closing the shortcut menu cannot restore the removed toolbar", async () => {
      input.getState().setAnalogFromSource("keyboard", { throttle: .6, brake: .4 });
      await act(async () => preferences.getState().update({ drivingHints: false }));
      assertNoToolbar();
      assert(cameraButton()); assert(exitButton());
      assert.equal(input.getState().input.throttle, .6);
      assert.equal(input.getState().input.brake, .4);
      const saved = localStorage.getItem("avenlab-preferences-v1");
      assert.equal(JSON.parse(saved).state.drivingHints, false);
      await openActions(); await closeActions();
      assertNoToolbar();
      await act(async () => {
        preferences.getState().update({ drivingHints: true });
        localStorage.setItem("avenlab-preferences-v1", saved);
        await preferences.persist.rehydrate();
      });
      assertNoToolbar();
      await act(async () => preferences.getState().update({ drivingHints: true }));
      assertNoToolbar();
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
    await t.test("hidden optional HUD keeps a readable recovery banner and a working Orbit recenter action", async () => {
      const previous = game.getState().camera;
      await act(async () => network.setState({ snapshot: snapshot({ health: { defeated: true, hp: 0, max_hp: 100,
        respawn_remaining_s: 10, recovery_window_s: 12, disabled_reason: "combat", last_damage_kind: "impact" } }) }));
      assert(document.querySelector('.vehicle-defeated-banner [role="timer"]'), "recovery remains visible when all optional HUD groups are hidden");
      assert.match(document.querySelector('.vehicle-defeated-banner').textContent, /recover|disabled/i);
      assert.equal(cameraButton().disabled, false); assert.match(cameraButton().textContent, /Orbit/);
      assert.match(cameraButton().getAttribute("aria-label"), /Center recovery camera/);
      const revision = recovery.useRecoveryCameraStore.getState().centerRevision;
      await act(async () => cameraButton().click());
      assert.equal(recovery.useRecoveryCameraStore.getState().centerRevision, revision + 1);
      assert.equal(game.getState().camera, "DEFAULT");
      await act(async () => network.setState({ snapshot: snapshot({ health: { defeated: false, hp: 100, max_hp: 100 } }) }));
      assert.equal(document.querySelector('.vehicle-defeated-banner'), null);
      assert.equal(game.getState().camera, previous);
    });
    await t.test("direct Get out rejects orphan, dragged, cancelled and stale-session touch releases", async () => {
      const pointer = (type, x = 20) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperties(event, { pointerType: { value: "touch" }, pointerId: { value: 1 },
          button: { value: 0 }, clientX: { value: x }, clientY: { value: 20 } });
        exitButton().dispatchEvent(event);
      };
      const count = sent.filter(value => value.type === "hub_interact").length;
      await act(async () => pointer("pointerup"));
      await act(async () => { pointer("pointerdown"); pointer("pointermove", 40); pointer("pointerup", 40); });
      await act(async () => { pointer("pointerdown"); pointer("pointercancel"); pointer("pointerup"); });
      await act(async () => pointer("pointerdown"));
      await act(async () => world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r2" } }));
      await act(async () => pointer("pointerup"));
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count);
      assert.equal(transitions.hubTransitionLocked("me"), false, "invalid gestures must not begin character preparation");
      await act(async () => world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r1" } }));
    });
    await t.test("direct Get out obeys exit limits and requests the server without inventing a walker", async () => {
      await act(async () => network.setState({ snapshot: snapshot({ speed: 1.01 }) }));
      assert.equal(exitButton().getAttribute("aria-disabled"), "true");
      assert.match(exitButton().textContent, /Stop to get out/);
      const count = sent.filter(value => value.type === "hub_interact").length;
      await act(async () => exitButton().click());
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count);
      await act(async () => network.setState({ snapshot: snapshot({ vehicle_id: "tank" }) }));
      assert.equal(exitButton(), null, "unsupported vehicles do not expose a touch exit");
      await act(async () => { hub.setState({ world: null }); network.setState({ snapshot: snapshot() }); });
      assert.equal(exitButton(), null, "worlds without walking support do not expose a touch exit");
      await act(async () => hub.setState({ world: 4 }));
      assert.equal(exitButton().getAttribute("aria-disabled"), "false");
      await act(async () => exitButton().click());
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
      await act(async () => exitButton().click());
      await act(async () => transitions.hubTransitionAssetReady("me", "hero"));
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count, "hero readiness alone does not send the request");
      await act(async () => transitions.hubTransitionAssetReady("me", "vehicle"));
      const request = sent.filter(value => value.type === "hub_interact").at(-1);
      assert.deepEqual({ type: request.type, target: request.target, world_id: request.world_id }, { type: "hub_interact", target: null, world_id: 4 });
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count + 1);
      assert.equal(hub.getState().actors.me, undefined, "only a server actor update can make the player walk");
      assert.equal(ui.getState().overlay, null);
      assert.equal(document.querySelector(".hub-transition-preparation"), null, "a sent request is no longer locally cancellable");
      assert.equal(exitButton().getAttribute("aria-disabled"), "true");
      assert.match(exitButton().textContent, /Waiting/);
      await act(async () => exitButton().click());
      assert.equal(sent.filter(value => value.type === "hub_interact").length, count + 1, "pending confirmation blocks duplicate touch requests");
      await act(async () => receiveHubResult({ world_id: 4, request: request.request, message: "No clear ground beside your car door." }));
      assert.equal(transitions.hubTransitionLocked("me"), false, "a rejected request releases preparation ownership");
      assert.equal(hub.getState().pending, null);
      assert.equal(exitButton().getAttribute("aria-disabled"), "false");
    });
    await t.test("a controller on a phone keeps direct View / Y controls and the optional shortcut menu", async () => {
      Object.defineProperty(navigator, "userAgent", { value: "iPhone Mobile", configurable: true });
      await act(async () => preferences.getState().update({ inputDevice: "controller" }));
      assert(cameraButton().querySelector('[data-controller-key="VIEW"]'));
      assert(exitButton().querySelector('[data-controller-key="Y"]'));
      assertNoToolbar();
      assert.equal(document.querySelector(".driving-hud"), null, "a phone controller does not force the hidden touch HUD back on");
      assert.equal(document.querySelector(".driving-controls-help"), null);
      await openActions();
      assert(document.querySelector('[data-tactical-id="controls"]'));
      assert(document.querySelector('[data-tactical-id="comms"]'));
      assert.equal(document.querySelector('[data-tactical-id="controls"]').getAttribute("aria-disabled"), "false");
      await closeActions();
    });
    await t.test("touch retains physical controls and direct Comms/Get out with optional HUD hidden", async () => {
      await act(async () => preferences.getState().update({ inputDevice: "touch" }));
      assert(document.querySelector(".driving-hud"), "the physical touch controls remain available");
      assert(document.querySelector(".drive-dock .drive-comms-slot .driving-exit-action"));
      assert.equal(document.querySelectorAll("[data-comms-launcher]").length, 1);
      assert(document.querySelector(".drive-dock .drive-comms-slot [data-comms-launcher]"));
      assert.equal(exitButton().querySelector("[data-controller-key], [data-keyboard-key]"), null);
      assertNoToolbar();
      await act(async () => preferences.getState().update({ inputDevice: "controller" }));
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
      assertNoToolbar();
      assert(document.querySelector(".hub-actions .hub-run-action"));
      assert(document.querySelector(".hub-actions .hub-jump-action"));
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
    await act(async () => stopRecovery?.());
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of previous) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
