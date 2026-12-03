import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";

test("Actions presents live capabilities and owns each menu gesture", async t => {
  const dom = new JSDOM('<button id="outside">Outside</button><main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), sent = [];
  let vite, root, transport;
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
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
    const { TacticalWheel, TacticalLauncher, CommsLauncher, TacticalLifecycle } = await load("ui/Tactical/TacticalWheel.tsx");
    const { useTacticalStore: tactical, openTactical } = await load("ui/Tactical/tacticalStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts");
    const transitions = await load("game/hub/hubTransitionStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { useCombatNotices: notices } = await load("combat/combatNoticeStore.ts");
    const { createScreenNotice } = await load("components/menus/ScreenNotice.tsx");
    const { useMissionRadioStore: radio } = await load("store/missions/missionRadioStore.ts");
    transport = await load("net/rustSocket.ts");
    transport.connectRustServer();
    const car = { id: "me", kind: "car", vehicle_id: "brz", room_id: 4, position: [0, 0, 0], rotation: [0, 0, 0, 1], speed: 0, rpm: 800, gear: 1, vehicle_mask: 0, player_mask: 0 };
    const map = { schema_version: 1, map_id: "fixture", map_revision: "r1", coordinate_system: { units: "meters", up_axis: "Y", forward_axis: "-Z" }, cell: [2048, 2048], surface: { road_y: 0 }, layout: { kind: "fixed_grid", origin: [0, 0], size: [1, 1] }, visuals: [], chunks: [] };
    const publish = () => network.setState({ connected: true, playerId: "me", room_id: 4, snapshot: { tick: 1, entities: [{ ...car }], received_at_ms: performance.now() } });
    publish(); world.setState({ map });
    hub.setState({ world: 4, actors: {}, walkingVehicles: ["brz", "supra"], pending: null, selected: null, nearby: null });
    social.setState({ view: { profile: { id: "career", active_character_id: "career" } } });
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    game.setState({ camera: "DEFAULT", editor: false });
    preferences.getState().update({ inputDevice: "keyboard", dialogueSubtitles: true });
    function Fixture() {
      const overlay = ui(state => state.overlay);
      return h("div", null, h(TacticalLifecycle), overlay === "tactical" ? h(TacticalWheel) : overlay === null ? h("div", null, h(TacticalLauncher, { subtitle: "Get out · Comms" }), h(CommsLauncher)) : h("div", { "data-child": overlay }, overlay));
    }
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Fixture)));
    const tile = id => document.querySelector(`[data-tactical-id="${id}"]`);
    const page = () => document.querySelector("[data-actions-page]")?.dataset.actionsPage;
    const dispatch = async action => act(async () => { publish(); window.dispatchEvent(new CustomEvent("avensky:tactical-action", { detail: action })); });
    const click = async element => act(async () => { publish(); element.click(); });
    const enter = async () => act(async () => { publish(); assert.equal(openTactical(), true); });
    const close = async () => act(async () => ui.getState().closeOverlay());
    const pointer = (target, type, extra = {}) => target.dispatchEvent(new dom.window.PointerEvent(type, { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 1, isPrimary: true, button: 0, clientX: 5, clientY: 5, ...extra }));

    await t.test("launcher exposes its shortcut and ignores an unmatched touch release", async () => {
      const launcher = document.querySelector("[data-actions-launcher]");
      assert.equal(launcher.getAttribute("aria-label"), "Open actions");
      assert.match(launcher.textContent, /Actions.*Get out · Comms.*Shift\+C/);
      await act(async () => { pointer(launcher, "pointerup"); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await click(launcher);
      assert.equal(page(), "actions");
    });
    await t.test("six actions distinguish real world operations from nested Comms previews", async () => {
      assert.deepEqual([...document.querySelectorAll(".actions-grid [data-tactical-id]")].map(el => el.dataset.tacticalId), ["context", "camera", "comms", "map", "missions", "controls"]);
      assert.equal(tile("context").getAttribute("aria-label"), "Get out");
      assert.equal(tile("context").getAttribute("aria-disabled"), "false");
      assert.match(tile("context").textContent, /FIn-world shortcut/);
      assert.match(tile("camera").textContent, /CameraChase/);
      assert.equal(tile("missions").getAttribute("aria-label"), "Mission Log");
      assert.doesNotMatch(document.querySelector(".tactical-panel").textContent, /LOCAL PREVIEW|NOT SENT/);
      await act(async () => { car.speed = 2; publish(); });
      assert.equal(tile("context").getAttribute("aria-disabled"), "true");
      assert.match(tile("context").textContent, /Stop to get out/);
      await act(async () => { car.speed = 0; publish(); combat.setState({ scope: true }); });
      assert.equal(tile("camera").getAttribute("aria-disabled"), "true");
      assert.match(tile("camera").textContent, /Leave scope/);
      await act(async () => combat.setState({ scope: false }));
    });
    await t.test("transition-store changes refresh disabled labels while Actions and Comms remain available", async () => {
      await act(async () => transitions.prepareHubTransition({ actorId: "me", vehicle: "brz", kind: "exit" }, () => {}));
      assert.equal(tile("context").getAttribute("aria-disabled"), "true");
      assert.match(tile("context").textContent, /Preparing character.*Loading your character and car/);
      assert.equal(tile("camera").getAttribute("aria-disabled"), "true");
      assert.equal(tile("comms").getAttribute("aria-disabled"), "false");
      assert.equal(tile("map").getAttribute("aria-disabled"), "false");
      await click(tile("comms")); assert.equal(page(), "comms");
      await dispatch("back"); assert.equal(page(), "actions");
      await act(async () => {
        transitions.hubTransitionAssetReady("me", "hero");
        transitions.hubTransitionAssetReady("me", "vehicle");
      });
      assert.match(tile("context").textContent, /Waiting for the world.*request was sent/);
      const transition = { id: 1, kind: "exit", vehicle: "brz", side: 1, start_tick: 10, duration_ticks: 348,
        position: [0, 1, 0], rotation: [0, 0, 0, 1], stance: [1.4, 0, -.65], yaw: .3 };
      await act(async () => {
        transitions.receiveHubTransitions(4, 10, { me: transition });
        transitions.finishHubTransitionPreparation("me");
      });
      assert.match(tile("context").textContent, /Getting out.*Finish getting in or out/);
      assert.equal(tile("context").getAttribute("aria-disabled"), "true");
      await act(async () => transitions.resetHubTransitions());
      assert.equal(tile("context").getAttribute("aria-label"), "Get out");
      assert.equal(tile("context").getAttribute("aria-disabled"), "false");
      assert.equal(tile("camera").getAttribute("aria-disabled"), "false");
    });
    await t.test("two-column navigation and Tab stay within the foreground menu", async () => {
      await act(async () => tile("context").focus());
      await dispatch("down"); assert.equal(document.activeElement, tile("comms"));
      await dispatch("right"); assert.equal(document.activeElement, tile("map"));
      await dispatch("down"); assert.equal(document.activeElement, tile("controls"));
      const tab = new dom.window.KeyboardEvent("keydown", { key: "Tab", code: "Tab", bubbles: true, cancelable: true });
      await act(async () => document.activeElement.dispatchEvent(tab));
      assert.equal(tab.defaultPrevented, true);
      assert.equal(document.activeElement.dataset.tacticalHeader, "clear-popups");
      await act(async () => document.getElementById("outside").focus());
      assert.equal(document.activeElement, tile("context"), "focus cannot move behind the dialog");
    });
    await t.test("Clear popups is controller-reachable and preserves mission history and gameplay state", async () => {
      const source = createScreenNotice();
      const bulletin = { id: "clear-test", title: "First Delivery", message: "Inez paid 500 AVB.", kind: "complete", source: "quest" };
      await act(async () => {
        source.show("Transient hint");
        preferences.getState().update({ drivingHints: true });
        radio.getState().publish(bulletin);
        notices.setState({ lines: [{ id: 1, text: "HIT", tone: "damage", channel: "combat", slot: 0, session: "fixture", created: performance.now(), expires: performance.now() + 1600 }] });
        tile("context").focus();
      });
      await dispatch("up");
      assert.equal(document.activeElement.dataset.tacticalHeader, "close");
      await dispatch("left");
      assert.equal(document.activeElement.dataset.tacticalHeader, "clear-popups");
      const before = sent.length;
      await dispatch("activate");
      assert.equal(document.querySelector(".screen-notices"), null);
      assert.equal(notices.getState().lines.length, 0);
      assert.equal(radio.getState().current, null);
      assert.equal(preferences.getState().drivingHints, false);
      assert.match(document.querySelector(".tactical-notice").textContent, /driving hints cleared.*Restore hints in Controls/);
      assert.equal(radio.getState().history[0].id, bulletin.id);
      await act(async () => radio.getState().publish(bulletin));
      assert.equal(radio.getState().current, null, "a duplicate snapshot does not restore the cleared update");
      assert.equal(sent.length, before, "clearing presentation sends no world or quest command");
      assert.equal(page(), "actions");
    });
    await t.test("drag, scroll, cancel and an opening release never select a new page", async () => {
      const comms = tile("comms");
      await act(async () => { pointer(comms, "pointerdown"); pointer(comms, "pointermove", { clientY: 24 }); pointer(comms, "pointerup", { clientY: 24 }); pointer(comms, "click"); });
      assert.equal(page(), "actions");
      await act(async () => { pointer(comms, "pointerdown"); document.querySelector(".tactical-body").dispatchEvent(new dom.window.Event("scroll")); pointer(comms, "pointerup"); pointer(comms, "click"); });
      assert.equal(page(), "actions");
      await act(async () => { pointer(comms, "pointerdown"); pointer(comms, "pointercancel"); pointer(comms, "pointerup"); pointer(comms, "click"); });
      assert.equal(page(), "actions");
      await act(async () => { publish(); pointer(comms, "pointerdown"); pointer(comms, "pointerup"); });
      assert.equal(page(), "comms");
      await act(async () => { pointer(tile("movement"), "pointerup"); pointer(tile("movement"), "click"); });
      assert.equal(page(), "comms", "the same release cannot select the newly revealed group");
      assert.match(document.querySelector(".tactical-heading").textContent, /LOCAL PREVIEW · NOT SENT/);
    });
    await t.test("nested groups and each Map entry return to their own opener", async () => {
      await click(tile("vehicle"));
      assert.equal(page(), "vehicle");
      await dispatch("back");
      assert.equal(page(), "comms"); assert.equal(document.activeElement, tile("vehicle"));
      await click(tile("map"));
      assert.equal(page(), "map"); assert(document.querySelector("[data-map-cursor]"));
      await dispatch("back");
      assert.equal(page(), "comms"); assert.equal(document.activeElement, tile("map"));
      await dispatch("back");
      assert.equal(page(), "actions"); assert.equal(document.activeElement, tile("comms"));
      await click(tile("map")); await dispatch("back");
      assert.equal(page(), "actions"); assert.equal(document.activeElement, tile("map"));
    });
    await t.test("a held context press cannot become a new car interaction", async () => {
      const interactions = () => sent.filter(message => message.type === "hub_interact");
      const before = interactions().length;
      await act(async () => pointer(tile("context"), "pointerdown"));
      await act(async () => { car.vehicle_id = "supra"; publish(); });
      await act(async () => pointer(tile("context"), "pointerup"));
      assert.equal(interactions().length, before);
      assert.equal(page(), "actions");
      assert.match(document.querySelector("[role=status]").textContent, /action changed/);
      await act(async () => { publish(); pointer(tile("context"), "pointerdown"); pointer(tile("context"), "pointerup"); });
      assert.equal(interactions().length, before + 1);
      assert.equal(ui.getState().overlay, null);
      assert.equal(hub.getState().actors.me, undefined, "the UI never fabricates the server's walking actor");
      assert.equal(document.activeElement, document.querySelector("[data-actions-launcher]"));
      await act(async () => hub.setState({ pending: null }));
    });
    await t.test("controller glyphs and child-return focus remain useful on a phone", async () => {
      Object.defineProperty(navigator, "userAgent", { value: "iPhone Mobile", configurable: true });
      await act(async () => preferences.getState().update({ inputDevice: "controller" }));
      assert.deepEqual([...document.querySelectorAll(".tactical-launcher-shortcut [data-controller-key]")].map(el => el.dataset.controllerKey), ["LB", "RB", "VIEW"]);
      await enter();
      assert(tile("context").querySelector('[data-controller-key="Y"]'));
      assert(document.querySelector('.tactical-footer [data-controller-key="A"]'));
      await click(tile("missions"));
      assert.equal(ui.getState().overlay, "missions"); assert.equal(ui.getState().missionLogParent, "tactical");
      await act(async () => { publish(); ui.getState().backToParentMenu(); });
      assert.equal(page(), "actions"); assert.equal(document.activeElement, tile("missions"));
      await click(tile("controls"));
      assert.equal(ui.getState().settingsTab, "controller");
      await act(async () => { publish(); ui.getState().backToParentMenu(); });
      assert.equal(document.activeElement, tile("controls"));
    });
    await t.test("career changes retire Actions and its child instead of adopting a new identity", async () => {
      await click(tile("missions"));
      await act(async () => social.setState({ view: { profile: { id: "career", active_character_id: "next-career" } } }));
      assert.equal(ui.getState().overlay, null);
      assert.equal(ui.getState().missionLogParent, null);
      await enter();
      await act(async () => world.setState({ map: { ...map, map_revision: "r2" } }));
      assert.equal(ui.getState().overlay, null);
      assert.equal(tactical.getState().ping, null);
    });
    await t.test("closing returns focus without keyup or release reopening Actions", async () => {
      await enter();
      await click(document.querySelector('[data-tactical-header="close"]'));
      const launcher = document.querySelector("[data-actions-launcher]");
      assert.equal(document.activeElement, launcher);
      await act(async () => { launcher.dispatchEvent(new dom.window.KeyboardEvent("keyup", { code: "Enter", key: "Enter", bubbles: true })); pointer(launcher, "pointerup"); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await enter(); await close();
    });
    await t.test("direct Comms owns a fresh launcher tap, rejects swipes, and opens the category page", async () => {
      const launcher = document.querySelector("[data-comms-launcher]");
      assert.equal(launcher.getAttribute("aria-label"), "Open comms");
      assert.equal(launcher.querySelector(".tactical-launcher-shortcut"), null, "Comms does not advertise the Actions shortcut");
      await act(async () => { pointer(launcher, "pointerup"); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await act(async () => { pointer(launcher, "pointerdown"); pointer(launcher, "pointermove", { clientY: 30 }); pointer(launcher, "pointerup", { clientY: 30 }); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await act(async () => { pointer(launcher, "pointerdown"); pointer(launcher, "pointercancel"); pointer(launcher, "pointerup"); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await act(async () => { publish(); pointer(launcher, "pointerdown"); pointer(launcher, "pointerup"); });
      assert.equal(page(), "comms"); assert.equal(tactical.getState().entry, "comms");
      assert.equal(document.querySelector(".actions-grid"), null); assert.equal(document.activeElement, tile("movement"));
      assert.equal(document.querySelectorAll('.choice-wheel [data-choice-id]').length, 7, "six callout categories and the personal map form the choice wheel");
      assert.equal(document.querySelector('.choice-wheel .chamfered-frame'), null, "rounded wheel options are separate from angled action tiles");
      assert.equal(document.querySelector('[data-tactical-header="clear-popups"]'), null, "Comms owns no unrelated popup or quest controls");
      assert.equal(document.querySelector('[data-tactical-header="back"]').getAttribute("aria-label"), "Back to world");
      assert.match(document.querySelector(".tactical-heading").textContent, /LOCAL PREVIEW · NOT SENT/);
      await act(async () => { pointer(tile("movement"), "pointerup"); pointer(tile("movement"), "click"); });
      assert.equal(page(), "comms", "the opening release cannot select its newly revealed category");
    });
    await t.test("direct Comms groups and Map return locally, then Back restores the Comms launcher", async () => {
      await click(tile("vehicle")); assert.equal(page(), "vehicle");
      await dispatch("back"); assert.equal(page(), "comms"); assert.equal(document.activeElement, tile("vehicle"));
      await click(tile("map")); assert.equal(page(), "map");
      assert.equal(document.querySelector('[data-tactical-header="back"]').getAttribute("aria-label"), "Back to Comms");
      await dispatch("back"); assert.equal(page(), "comms"); assert.equal(document.activeElement, tile("map"));
      await dispatch("back"); assert.equal(ui.getState().overlay, null);
      const launcher = document.querySelector("[data-comms-launcher]"); assert.equal(document.activeElement, launcher);
      await act(async () => { launcher.dispatchEvent(new dom.window.KeyboardEvent("keyup", { code: "Enter", key: "Enter", bubbles: true })); pointer(launcher, "pointerup"); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await click(launcher); await click(tile("social"));
      await click(document.querySelector('[aria-label="Close comms"]'));
      assert.equal(ui.getState().overlay, null); assert.equal(document.activeElement, document.querySelector("[data-comms-launcher]"));
      await enter(); assert.equal(page(), "actions"); assert.equal(tactical.getState().entry, "actions", "the existing Actions entry remains the default"); await close();
    });
    await t.test("a stale direct-launch gesture cannot enter a new map session", async () => {
      const launcher = document.querySelector("[data-comms-launcher]");
      await act(async () => { publish(); pointer(launcher, "pointerdown"); });
      await act(async () => world.setState({ map: { ...map, map_revision: "comms-r3" } }));
      await act(async () => { pointer(launcher, "pointerup"); pointer(launcher, "click"); });
      assert.equal(ui.getState().overlay, null);
      await act(async () => network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() - 1100 } })));
      assert.equal(openTactical("comms"), false);
      await click(launcher); assert.equal(page(), "comms");
      await act(async () => world.setState({ map: { ...map, map_revision: "comms-r4" } }));
      assert.equal(ui.getState().overlay, null); assert.equal(tactical.getState().entry, "actions");
      assert.notEqual(document.activeElement, document.querySelector("[data-comms-launcher]"), "a retired session does not restore focus into another world's launcher");
    });
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of previous) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
