import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("Inez uses the existing F, controller Y and touch action without replacing BRZ entry", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map(), frames = new Map(), sent = [];
  let serial = 0, vite, root, transport;
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    constructor(url) { this.url = url; }
    send(body) { if (typeof body === "string") sent.push(JSON.parse(body)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: TestSocket, IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: callback => { frames.set(++serial, callback); return serial; }, cancelAnimationFrame: id => frames.delete(id) })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  HTMLElement.prototype.scrollIntoView = () => {};
  const pad = { connected: true, index: 0, id: "quest-pad", axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const poll = () => act(async () => {
    const next = frames.entries().next().value;
    assert(next, "game controller has a live polling frame");
    frames.delete(next[0]); next[1](performance.now());
  });
  const press = async (button, down) => { pad.buttons[button] = { pressed: down, value: Number(down) }; await poll(); };
  const key = (code, extra = {}) => act(async () => window.dispatchEvent(new window.KeyboardEvent("keydown", { code, key: code === "KeyF" ? "f" : "Escape", bubbles: true, cancelable: true, ...extra })));
  const data = (extra = {}) => ({ id: "borrowed_keys.q04", career_id: "career-a", stage: "available", cash: 0, reward: 500, world_id: 4, revision: "harbor-r1", server_now: 100, sequence: 1,
    npc: { id: "inez", position: [0, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 },
    shipment: { position: [4, 0, 0], generation: 7, available_at: 0, available: true }, ...extra });
  try {
    vite = await createServer({ mode: "staging", publicDir: new URL("../public", import.meta.url).pathname, define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") }, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { HubHud } = await load("game/hub/HubHud.tsx"), { Keyboard } = await load("controls/Keyboard.ts"), { GameController } = await load("controls/GameController.ts");
    const { MissionsMenu } = await load("game/menus/MissionsMenu.tsx");
    transport = await load("net/rustSocket.ts");
    const client = await load("net/socialClient.ts"), quest = await load("game/hub/hubQuestStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts"), { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useNetworkStore: network } = await load("store/session/networkStore.ts"), { useSocialStore: social } = await load("store/social/socialStore.ts"), { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const transition = await load("game/hub/hubTransitionStore.ts");
    const socket = transport.connectRustServer();
    client.setSocialConnection(socket);
    network.setState({ connected: true, playerId: "me", room_id: 4, snapshot: { received_at_ms: performance.now(),
      entities: [{ id: "me", kind: "vehicle", room_id: 4, vehicle_id: "brz", position: [0, 1, 0], rotation: [0, 0, 0, 1], speed: 0 }] } });
    world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r1", cell: [360, 360], layout: { kind: "fixed_grid", origin: [0, 0] }, authored_layout: { objects: [
      { id: "quest-inez", position: [0, 0, 0], yaw: 0 }, { id: "quest-inez-shipment", position: [4, 0, 0], yaw: 0 },
    ] } } });
    social.setState({ available: true, view: { profile: { id: "account-a", name: "Harbor Driver", active_character_id: "career-a" } } });
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    preferences.getState().update({ inputDevice: "keyboard" });
    hub.setState({ world: 4, actors: { me: { id: "me", feet: [0, 0, 1], yaw: 0, speed: 0, grounded: true } }, nearby: { id: "quest-inez", label: "Inez", kind: "quest", reachable: true } });
    quest.receiveHubQuest(data(), 4, "career-a");
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Fragment, null, h(Keyboard), h(GameController), h(HubHud, { walking: true, drivingVehicle: false }))));
    await poll();
    const requests = () => sent.filter(row => row.type === "social_request");
    const reply = value => act(async () => client.receiveSocialResult({ request_id: requests().at(-1).request_id, ok: true, data: { quest: value } }));
    await t.test("F talks once and the confirmed turn exposes the delivery offer", async () => {
      await key("KeyF"); await key("KeyF", { repeat: true });
      assert.equal(requests().length, 1);
      assert.equal(requests()[0].action, "quest_talk");
      assert.equal(requests()[0].world_id, 4);
      assert.equal(requests()[0].revision, "harbor-r1");
      assert.equal(document.querySelector(".hub-quest-dialogue"), null, "no invented lease while request is pending");
      await reply(data({ sequence: 2, npc: { ...data().npc, busy: true, owned: true, available_at: 115 } }));
      assert.match(document.querySelector(".hub-quest-dialogue").textContent, /Accept delivery/);
      assert.match(document.querySelector(".hub-quest-dialogue").textContent, /Five hundred AvenBits/);
      assert.equal(document.querySelector(".hub-quest-readout"), null, "the offer does not add a permanent quest card");
      assert.doesNotMatch(document.querySelector(".hub-quest-dialogue").textContent, /\$|\bCash\b/i);
      assert.doesNotMatch(document.querySelector(".mission-summary").textContent, /\$|\bCash\b/i);
      assert.equal(hub.getState().selected.id, "quest-inez", "a second action retains the chosen NPC, even with a car nearby");
    });
    await t.test("touch offer acceptance waits for server progress; controller Y then collects a specific generation", async () => {
      const accept = document.querySelector(".hub-quest-dialogue button");
      await act(async () => accept.click());
      assert.equal(requests().at(-1).action, "quest_accept");
      assert.equal(quest.useHubQuestStore.getState().view.stage, "available");
      await reply(data({ stage: "collect", sequence: 3 }));
      await act(async () => {
        preferences.getState().update({ inputDevice: "controller" });
        hub.setState({ selected: { id: "quest-inez-shipment", label: "Quay shipment", kind: "quest", reachable: true }, actors: { me: { id: "me", feet: [4, 0, 1], yaw: 0, speed: 0, grounded: true } } });
      });
      await press(3, true); await poll();
      assert.equal(requests().at(-1).action, "quest_collect");
      assert.equal(requests().at(-1).generation, 7);
      assert.equal(requests().length, 3, "held Y does not create repeated collection requests");
      await press(3, false);
      await reply(data({ stage: "deliver", sequence: 4, shipment: { ...data().shipment, available: false, available_at: 160 } }));
      assert.match(document.querySelector(".mission-summary").textContent, /Bring the parts crate back/);
    });
    await t.test("busy and taken are shared waiting states; no local timer grants cargo or AvenBits", async () => {
      await act(async () => quest.receiveHubQuest(data({ stage: "collect", sequence: 5, npc: { ...data().npc, busy: true }, shipment: { ...data().shipment, available: false, available_at: 0 } }), 4, "career-a"));
      const count = requests().length;
      await key("KeyF");
      assert.equal(requests().length, count);
      assert.match(document.querySelector(".mission-summary").textContent, /Shipment taken.*next crate/);
      assert.equal(quest.useHubQuestStore.getState().view.cash, 0);
      assert.equal(quest.useHubQuestStore.getState().view.shipment.available, false);
    });
    await t.test("controller B releases Inez; the original BRZ interaction is still sent unchanged", async () => {
      await act(async () => {
        hub.setState({ selected: { id: "quest-inez", label: "Inez", kind: "quest", reachable: true }, actors: { me: { id: "me", feet: [0, 0, 1], yaw: 0, speed: 0, grounded: true } } });
        quest.receiveHubQuest(data({ sequence: 6, npc: { ...data().npc, owned: true, busy: true, available_at: 115 } }), 4, "career-a");
      });
      await press(1, true); await press(1, false);
      assert.equal(requests().at(-1).action, "quest_cancel");
      await reply(data({ sequence: 7 }));
      const previousMap = world.getState().map;
      await act(async () => world.setState({ map: { ...previousMap, map_revision: "harbor-r2" } }));
      assert.equal(document.querySelector(".mission-open").getAttribute("aria-label"), "Open Mission Log · Free drive", "a newly installed bundle hides the old quest objective while retained updates remain history");
      const beforeRefresh = requests().length;
      await key("KeyF");
      assert.equal(requests().length, beforeRefresh, "old map anchors cannot send an interaction while refreshing");
      await act(async () => quest.receiveHubQuest(data({ sequence: 8, revision: "harbor-r2" }), 4, "career-a"));
      assert.match(document.querySelector(".mission-summary").textContent, /First Delivery/);
      await act(async () => quest.receiveHubQuest(data({ sequence: 7 }), 4, "career-a"));
      assert.equal(quest.useHubQuestStore.getState().view.revision, "harbor-r2", "late old response cannot reinstall the previous bundle");
      await act(async () => quest.receiveHubQuest(data({ sequence: 8 }), 4, "career-a"));
      assert.equal(quest.useHubQuestStore.getState().view.revision, "harbor-r2", "equal sequence cannot replace the confirmed content revision");
      assert.match(document.querySelector(".mission-summary").textContent, /First Delivery/);
      await act(async () => hub.setState({ selected: { id: "me", label: "BRZ", kind: "vehicle", reachable: true } }));
      const entries = sent.filter(row => row.type === "hub_interact").length;
      await key("KeyF");
      assert.equal(sent.filter(row => row.type === "hub_interact").length, entries, "prepare the BRZ entry before sending it");
      await act(async () => { transition.hubTransitionAssetReady("me", "hero"); transition.hubTransitionAssetReady("me", "vehicle"); });
      assert.equal(sent.at(-1).type, "hub_interact");
      assert.equal(sent.at(-1).target, "me");
    });
    await t.test("existing cash balances and delivery receipts display AvenBits without changing saved amounts", async () => {
      await act(async () => quest.receiveHubQuest(data({ stage: "complete", cash: 12500, reward: 500, sequence: 9, revision: "harbor-r2" }), 4, "career-a"));
      assert.equal(document.querySelector(".hub-quest-readout"), null);
      await act(async () => { ui.getState().setOverlay("missions"); root.render(h(MissionsMenu)); });
      const readout = document.querySelector('[aria-label="First Delivery details"]');
      assert.match(readout.textContent, /12,500 AVB/);
      assert.match(readout.textContent, /Earned500 AVB/);
      assert.doesNotMatch(readout.textContent, /\$|\bCash\b/i);
      assert.equal(quest.useHubQuestStore.getState().view.cash, 12500, "the existing persisted/network balance is unchanged");
      assert.equal(quest.useHubQuestStore.getState().view.reward, 500);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
