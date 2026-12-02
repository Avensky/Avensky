import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("Uri's actual HUD takes keys only after confirmation and works without browser audio", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true }), old = new Map(), sent = [];
  let root, vite, transport;
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    constructor(url) { this.url = url; }
    send(body) { if (typeof body === "string") sent.push(JSON.parse(body)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: TestSocket, IS_REACT_ACT_ENVIRONMENT: true })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  const key = code => act(async () => window.dispatchEvent(new window.KeyboardEvent("keydown", { code, key: code === "KeyF" ? "f" : "Escape", bubbles: true, cancelable: true })));
  const uri = (extra = {}) => ({ id: "borrowed_keys.uri", career_id: "career-a", world_id: 4, revision: "harbor-r1", sequence: 1, server_now: 100, stage: "meet",
    npc: { id: "uri", position: [0, 0, 0], yaw: 90, busy: false, owned: false, available_at: 0 }, loan: null, handoff: null, ...extra });
  try {
    vite = await createServer({ mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") }, server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = p => vite.ssrLoadModule(`/src/${p}`);
    const { HubHud } = await load("game/hub/HubHud.tsx"), { Keyboard } = await load("controls/Keyboard.ts");
    const uriStore = await load("game/hub/uriPrologueStore.ts"), questStore = await load("game/hub/hubQuestStore.ts"), client = await load("net/socialClient.ts");
    const { useHubStore: hub, receiveWalkingVehicles } = await load("game/hub/hubStore.ts"), { hubMode } = await load("game/hub/hubControls.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useSocialStore: social } = await load("store/social/socialStore.ts"), { useNetworkStore: network } = await load("store/session/networkStore.ts"), { useWorldStore: world } = await load("store/world/worldStore.ts"), { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
    transport = await load("net/rustSocket.ts");
    client.setSocialConnection(transport.connectRustServer());
    const vehicle = id => ({ id: "me", vehicle_id: id, kind: "vehicle", team: "blue", room_id: 4, position: [3, .4, 0], rotation: [0, 0, 0, 1], speed: 0 });
    network.setState({ connected: true, playerId: "me", room_id: 4, snapshot: { tick: 1, entities: [vehicle("camaro")] } });
    social.setState({ view: { profile: { id: "account-a", active_character_id: "career-a" } }, available: true });
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    prefs.getState().update({ inputDevice: "keyboard", characterVoices: true });
    world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r1", cell: [360, 360], layout: { kind: "fixed_grid", origin: [0, 0] }, authored_layout: { objects: [
      { id: "quest-uri", position: [0, 0, 0], yaw: 90 }, { id: "quest-inez", position: [50, 0, 0], yaw: 0 }, { id: "quest-inez-shipment", position: [60, 0, 0], yaw: 0 },
    ] } } });
    hub.setState({ world: 4, actors: {} });
    receiveWalkingVehicles(["brz", "camaro"]);
    assert.equal(hubMode(), "vehicle", "the selected advertised road car supports Get out");
    receiveWalkingVehicles(undefined);
    assert.equal(hubMode(), null, "an older server still supports only its BRZ pilot");
    receiveWalkingVehicles(["brz", "camaro"]);
    hub.setState({ actors: { me: { id: "me", feet: [2, 0, 0], yaw: -Math.PI / 2, speed: 0, grounded: true } }, nearby: { id: "quest-uri", label: "Uri", kind: "quest", reachable: true } });
    questStore.receiveHubQuest({ id: "borrowed_keys.q04", career_id: "career-a", world_id: 4, revision: "harbor-r1", sequence: 1, server_now: 100, stage: "available", cash: 0, reward: 500,
      npc: { id: "inez", position: [50, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 }, shipment: { position: [60, 0, 0], generation: 1, available: true, available_at: 0 } }, 4, "career-a");
    uriStore.receiveUri(uri(), 4, "career-a");
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Fragment, null, h(Keyboard), h(HubHud, { walking: true, drivingVehicle: false }))));
    const requests = () => sent.filter(frame => frame.type === "social_request");
    const reply = state => act(async () => client.receiveSocialResult({ request_id: requests().at(-1).request_id, ok: true, data: { uri: state } }));
    const button = label => [...document.querySelectorAll("button")].find(element => element.textContent.includes(label));
    await t.test("F opens only the confirmed shared turn, and the offer has subtitles without AudioContext", async () => {
      assert.equal(document.querySelectorAll(".hub-quest-readout").length, 0, "permanent quest cards no longer cover the shared world");
      assert.match(document.querySelector(".mission-summary").textContent, /A Place to Start/);
      await key("KeyF");
      assert.equal(requests().at(-1).action, "uri_talk");
      assert.equal(document.querySelector(".hub-uri-dialogue"), null);
      await reply(uri({ sequence: 2, npc: { ...uri().npc, busy: true, owned: true, available_at: 115 } }));
      assert.match(document.querySelector(".hub-uri-dialogue").textContent, /Hey, I'm Uri/);
      assert(button("Accept job and keys"));
      assert.equal(document.querySelectorAll(".hub-quest-readout").length, 0, "the offer replaces its redundant objective card on small screens");
      await act(async () => button("Skip voice").click());
      assert.match(document.querySelector(".hub-uri-dialogue").textContent, /delivery that needs a driver/);
      assert.equal(requests().length, 1, "skipping speech never accepts the job");
    });
    await t.test("acceptance sends no claimed car or grant; the server receipt identifies the actual loan", async () => {
      await act(async () => button("Accept job and keys").click());
      const request = requests().at(-1);
      assert.equal(request.action, "uri_accept");
      assert.equal(request.world_id, 4); assert.equal(request.revision, "harbor-r1");
      assert.equal(request.vehicle_id, undefined); assert.equal(request.loan, undefined);
      assert.equal(uriStore.useUriStore.getState().view.loan, null);
      const loan = { id: "loan-a", vehicle_id: "camaro", lender: "uri", issued_at: 100, active: true, provenance: "shop_demonstrator" };
      await reply(uri({ sequence: 3, stage: "loaned", loan, handoff: { id: "loan-a", player_id: "me", started_at: 100, expires_at: 102, from: [0, 1.25, 0], to: [2, 1.1, 0] } }));
      assert.match(document.querySelector(".hub-uri-dialogue").textContent, /Keys received.*CAMARO/);
      assert.equal(document.querySelector(".hub-quest-readout"), null);
      assert.equal(document.querySelector(".mission-open").getAttribute("aria-label"), "Open Mission Log · First Delivery");
      assert(uriStore.useUriStore.getState().toss);
      const count = requests().length;
      await key("Escape");
      assert.equal(uriStore.useUriStore.getState().toss, null);
      assert.equal(uriStore.useUriStore.getState().view.loan.id, "loan-a");
      assert.equal(requests().length, count, "continuing the key toss is not another server grant");
    });
    await t.test("a different selected car gives an explicit recovery objective", async () => {
      await act(async () => network.setState({ snapshot: { tick: 2, entities: [vehicle("brz")] } }));
      assert.match(document.querySelector(".mission-summary").textContent, /Return to Uri's CAMARO to continue/);
      assert.equal(questStore.useHubQuestStore.getState().view.stage, "available");
      assert.equal(questStore.useHubQuestStore.getState().view.cash, 0);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer(); await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
