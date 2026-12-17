import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("Actions project current world authority and preserve the existing menu routes", async t => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map(), sent = [];
  let vite, transport, client;
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    send(body) { if (typeof body === "string") sent.push(JSON.parse(body)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: TestSocket })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  try {
    vite = await createServer({ mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
      server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const model = await load("ui/Tactical/contextActions.ts"), tactical = await load("ui/Tactical/tacticalStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts"), { useInputStore: input } = await load("store/input/inputStore.ts");
    const { useHubStore: hub, resetHub, receiveHubActors } = await load("game/hub/hubStore.ts"), { useSocialStore: social } = await load("store/social/socialStore.ts");
    const transitions = await load("game/hub/hubTransitionStore.ts");
    const { useHubQuestStore: quests } = await load("game/hub/hubQuestStore.ts"), { useUriStore: uris } = await load("game/hub/uriPrologueStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts"), { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts"), { reportMenuDevice } = await load("controls/activeMenuDevice.ts");
    const { usePerformanceOverlayStore: recorder } = await load("performance/performanceOverlayStore.ts");
    transport = await load("net/rustSocket.ts"); client = await load("net/socialClient.ts");
    const socket = transport.connectRustServer();
    const quest = (patch = {}) => ({ id: "borrowed_keys.q04", career_id: "career-a", stage: "available", cash: 1250, reward: 500,
      world_id: 4, revision: "harbor-r1", sequence: 1, server_now: 100,
      npc: { id: "inez", position: [5, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 },
      shipment: { position: [10, 0, 0], generation: 7, available_at: 0, available: true }, ...patch });
    const uri = (patch = {}) => ({ id: "borrowed_keys.uri", career_id: "career-a", stage: "meet", world_id: 4,
      revision: "harbor-r1", sequence: 1, server_now: 100, loan: null, handoff: null,
      npc: { id: "uri", position: [0, 0, 0], yaw: 0, busy: false, owned: false, available_at: 0 }, ...patch });
    const fresh = (patch = {}) => network.setState({ snapshot: { ...network.getState().snapshot, received_at_ms: performance.now(), ...patch } });
    const reset = () => {
      client.setSocialConnection(socket); socket.readyState = WebSocket.OPEN;
      resetHub(); sent.length = 0; recorder.getState().minimize();
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false, settingsParent: null, missionLogParent: null });
      game.setState({ editor: false, camera: "DEFAULT" }); combat.setState({ enabled: false, scope: false });
      network.setState({ connected: true, playerId: "me", room_id: 4, team: "blue", snapshot: { received_at_ms: performance.now(),
        entities: [{ id: "me", kind: "vehicle", vehicle_id: "brz", room_id: 4, speed: 0, position: [0, 1, 0], rotation: [0, 0, 0, 1] }] } });
      world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r1", cell: [360, 360], layout: { kind: "fixed_grid", origin: [0, 0] },
        authored_layout: { objects: [
          { id: "quest-uri", position: [0, 0, 0], yaw: 0 }, { id: "quest-inez", position: [5, 0, 0], yaw: 0 },
          { id: "quest-inez-shipment", position: [10, 0, 0], yaw: 0 },
        ] } } });
      social.setState({ available: true, view: { profile: { id: "account-a", active_character_id: "career-a" } } });
      hub.setState({ world: 4, actors: {}, walkingVehicles: ["brz", "sierra"] });
      quests.setState({ view: quest(), pending: false }); uris.setState({ view: uri(), pending: false });
      preferences.getState().update({ inputDevice: "keyboard" }); reportMenuDevice("keyboard");
      tactical.useTacticalStore.getState().sync(null); input.getState().releaseControls();
      assert.equal(tactical.openTactical(), true);
      return tactical.tacticalSession();
    };
    const item = (session, id = "context") => model.contextualActions(session).find(row => row.id === id);
    const activate = (session, id = "context", identity = item(session, id).identity) => model.activateContextAction(id, session, identity);
    const readyTransition = () => {
      assert.equal(transitions.useHubTransitionStore.getState().preparing?.actorId, "me");
      transitions.hubTransitionAssetReady("me", "hero");
      transitions.hubTransitionAssetReady("me", "vehicle");
    };
    const foot = (target = { id: "me", kind: "vehicle", label: "BRZ", reachable: true }, feet = [0, 0, 1], grounded = true) =>
      hub.setState({ actors: { me: { id: "me", feet, yaw: 0, speed: 0, grounded } }, selected: target, nearby: null, pending: null });
    const reply = async () => {
      const request = sent.findLast(row => row.type === "social_request");
      assert(request);
      client.receiveSocialResult({ request_id: request.request_id, ok: true, data: {} });
      await Promise.resolve(); await Promise.resolve();
    };
    const check = (name, fn) => t.test(name, async () => { const session = reset(); await fn(session); });

    await check("Get out closes Actions before using the existing request and never invents a walker", session => {
      const selected = item(session); assert.equal(selected.label, "Get out"); assert.equal(selected.disabled, false);
      assert.equal(activate(session), true); assert.equal(ui.getState().overlay, null);
      assert.equal(sent.filter(row => row.type === "hub_interact").length, 0, "the request waits for character and car readiness");
      readyTransition();
      assert.equal(sent.at(-1).type, "hub_interact"); assert.equal(sent.at(-1).world_id, 4); assert.equal(sent.at(-1).target, null);
      assert.deepEqual(hub.getState().actors, {}); assert.equal(hub.getState().pending, sent.at(-1).request);
      assert.equal(activate(session, "context", selected.identity), false, "one foreground activation cannot be replayed after closing");
      assert.equal(sent.filter(row => row.type === "hub_interact").length, 1);
    });
    await check("speed, capability, pending and missing transport remain disabled with an explanation", session => {
      const baseline = network.getState().getMe();
      for (const [patch, reason] of [[{ speed: .26 }, /Stop/], [{ speed: 1.01 }, /Stop/], [{ speed: NaN }, /Waiting/], [{ vehicle_id: "tank" }, /vehicle/], [{ vehicle_id: "yacht" }, /vehicle/]]) {
        fresh({ entities: [{ ...baseline, ...patch }] }); assert.equal(item(session).disabled, true); assert.match(item(session).reason, reason);
        assert.equal(activate(session), false); assert.equal(ui.getState().overlay, "tactical");
      }
      fresh({ entities: [baseline] }); hub.setState({ pending: 44 }); assert.equal(activate(session), false);
      hub.setState({ pending: null, world: null }); assert.match(item(session).reason, /world/); assert.equal(activate(session), false);
      hub.setState({ world: 4 }); socket.readyState = WebSocket.CLOSED; assert.equal(activate(session), false);
      assert.deepEqual(sent, []);
    });
    await check("preparation, awaiting and authoritative choreography disable interaction without hiding other Actions", session => {
      transitions.prepareHubTransition({ actorId: "me", vehicle: "brz", kind: "exit" }, () => {});
      assert.equal(item(session).disabled, true); assert.match(item(session).reason, /Loading your character and car/);
      assert.equal(item(session, "camera").disabled, true);
      assert.equal(item(session, "missions").disabled, false); assert.equal(item(session, "controls").disabled, false);
      assert.equal(activate(session), false);
      readyTransition();
      assert.equal(item(session).disabled, true); assert.match(item(session).reason, /request was sent/);
      assert.equal(activate(session), false);
      const transition = { id: 1, kind: "exit", vehicle: "brz", side: 1, start_tick: 10, duration_ticks: 348,
        position: [0, 1, 0], rotation: [0, 0, 0, 1], stance: [1.4, 0, -.65], yaw: .3 };
      const actor = { id: "me", feet: transition.stance, yaw: .3, speed: 0, grounded: true };
      receiveHubActors({ world_id: 4, tick: 10, actors: [{ ...actor, transition }] }, 4);
      hub.setState({ pending: null, selected: { id: "quest-uri", kind: "quest", label: "Uri", reachable: true } });
      assert.equal(item(session).label, "Getting out…"); assert.equal(item(session).disabled, true);
      assert.equal(activate(session), false, "clearing the request does not release the authoritative animation lock");
      assert.equal(item(session, "controls").disabled, false);
      receiveHubActors({ world_id: 4, tick: 359, actors: [actor] }, 4);
      assert.equal(item(session).label, "Talk to Uri"); assert.equal(item(session).disabled, false);
      assert.deepEqual(sent, [], "projecting an in-flight transition cannot send a car or quest request");
    });
    await check("re-entry requires a grounded walker beside their own reachable car", session => {
      foot({ id: "other", kind: "vehicle", label: "Other car", reachable: true }); assert.equal(activate(session), false);
      foot({ id: "me", kind: "vehicle", label: "BRZ", reachable: false }); assert.equal(activate(session), false);
      foot(undefined, [0, 0, 1], false); assert.equal(activate(session), false);
      foot(); assert.equal(item(session).label, "Get in BRZ"); assert.equal(activate(session), true);
      assert.equal(sent.filter(row => row.type === "hub_interact").length, 0);
      readyTransition();
      assert.equal(sent.at(-1).target, "me"); assert(hub.getState().actors.me, "re-entry waits for server actor state");
    });
    await check("nearby Uri and Inez actions reuse their adapters and cannot locally grant keys, cargo or AvenBits", async session => {
      foot({ id: "quest-uri", kind: "quest", label: "Uri", reachable: true });
      assert.equal(item(session).label, "Talk to Uri"); assert.equal(activate(session), true);
      assert.equal(sent.at(-1).action, "uri_talk"); assert.equal(sent.at(-1).revision, "harbor-r1"); await reply();
      assert.equal(uris.getState().view.stage, "meet"); assert.equal(uris.getState().view.loan, null);
      uris.setState({ view: uri({ npc: { ...uri().npc, owned: true, busy: true } }) });
      fresh(); assert(tactical.openTactical()); assert.equal(item(session).label, "Accept job and keys"); assert(activate(session));
      assert.equal(sent.at(-1).action, "uri_accept"); await reply(); assert.equal(uris.getState().view.loan, null);
      uris.setState({ view: uri({ stage: "legacy" }) }); quests.setState({ view: quest({ npc: { ...quest().npc, owned: true, busy: true } }) });
      foot({ id: "quest-inez", kind: "quest", label: "Inez", reachable: true }, [5, 0, 1]);
      fresh(); assert(tactical.openTactical()); assert.equal(item(session).label, "Accept delivery"); assert(activate(session));
      assert.equal(sent.at(-1).action, "quest_accept"); await reply(); assert.equal(quests.getState().view.stage, "available");
      quests.setState({ view: quest({ stage: "collect" }) }); foot({ id: "quest-inez-shipment", kind: "quest", label: "Shipment", reachable: true }, [10, 0, 1]);
      fresh(); assert(tactical.openTactical()); assert(activate(session)); assert.equal(sent.at(-1).action, "quest_collect"); assert.equal(sent.at(-1).generation, 7);
      await reply(); assert.equal(quests.getState().view.stage, "collect"); assert.equal(quests.getState().view.cash, 1250);
      quests.setState({ view: quest({ stage: "deliver", npc: { ...quest().npc, owned: true, busy: true } }) });
      foot({ id: "quest-inez", kind: "quest", label: "Inez", reachable: true }, [5, 0, 1]);
      fresh(); assert(tactical.openTactical()); assert.equal(item(session).label, "Hand over parts"); assert(activate(session));
      assert.equal(sent.at(-1).action, "quest_deliver"); await reply(); assert.equal(quests.getState().view.cash, 1250);
    });
    await check("shared occupancy, real shipment availability and the Uri prerequisite remain meaningful", session => {
      foot({ id: "quest-uri", kind: "quest", label: "Uri", reachable: true });
      uris.setState({ view: uri({ npc: { ...uri().npc, busy: true } }) });
      assert.match(item(session).label, /another driver/); assert.equal(activate(session), false);
      quests.setState({ view: quest({ npc: { ...quest().npc, owned: true, busy: true } }) });
      foot({ id: "quest-inez", kind: "quest", label: "Inez", reachable: true }, [5, 0, 1]);
      assert.equal(item(session).label, "I'll speak to Uri", "the menu cannot skip Uri's introduction");
      quests.setState({ view: quest({ stage: "collect", shipment: { ...quest().shipment, available: false, available_at: 160 } }) });
      foot({ id: "quest-inez-shipment", kind: "quest", label: "Shipment", reachable: true }, [10, 0, 1]);
      assert.equal(item(session).disabled, true); assert.match(item(session).label, /Waiting/); assert.equal(activate(session), false);
      assert.deepEqual(sent, []);
    });
    await check("on-foot quest projection refuses airborne, distant, unbound and unrecognized targets", session => {
      const target = { id: "quest-uri", kind: "quest", label: "Uri", reachable: true };
      foot(target, [0, 0, 1], false); assert.equal(activate(session), false);
      foot(target, [0, 5, 1]); assert.equal(activate(session), false);
      foot(target, [20, 0, 1]); assert.equal(activate(session), false, "stale target.reachable cannot replace range validation");
      foot(target); uris.setState({ view: uri({ career_id: "different-career" }) }); assert.equal(activate(session), false);
      uris.setState({ view: uri({ revision: "old-map" }) }); assert.equal(activate(session), false);
      foot({ ...target, id: "future-npc" }); assert.equal(activate(session), false);
      assert.deepEqual(sent, []);
    });
    await check("a rendered context identity cannot advance to a different mode, target, quest action or generation", session => {
      const exit = item(session); foot(); assert.equal(activate(session, "context", exit.identity), false);
      foot({ id: "quest-uri", kind: "quest", label: "Uri", reachable: true }); const talk = item(session);
      uris.setState({ view: uri({ npc: { ...uri().npc, owned: true, busy: true } }) });
      assert.equal(item(session).label, "Accept job and keys"); assert.equal(activate(session, "context", talk.identity), false);
      quests.setState({ view: quest({ stage: "collect" }) }); foot({ id: "quest-inez-shipment", kind: "quest", label: "Shipment", reachable: true }, [10, 0, 1]);
      const collect = item(session); quests.setState({ view: quest({ stage: "collect", shipment: { ...quest().shipment, generation: 8 } }) });
      assert.equal(item(session).label, collect.label); assert.equal(activate(session, "context", collect.identity), false);
      const beforeCareer = item(session); social.setState({ view: { profile: { id: "account-a", active_character_id: "career-b" } } });
      quests.setState({ view: { ...quests.getState().view, career_id: "career-b" } }); assert.equal(activate(session, "context", beforeCareer.identity), false);
      assert.equal(ui.getState().overlay, "tactical"); assert.deepEqual(sent, []);
    });
    await check("stale snapshots and original-room changes cannot trigger any old menu action", session => {
      const oldActions = model.contextualActions(session);
      fresh({ received_at_ms: performance.now() - 1100 });
      for (const row of oldActions) assert.equal(activate(session, row.id, row.identity), false);
      fresh(); network.setState({ room_id: 5 });
      fresh({ entities: [{ ...network.getState().getMe(), room_id: 5 }] });
      for (const row of oldActions) assert.equal(activate(session, row.id, row.identity), false);
      assert.equal(ui.getState().overlay, "tactical"); assert.deepEqual(sent, []);
    });
    await check("admitted map revisions and career changes invalidate the original session and its saved focus", session => {
      const selected = item(session, "missions");
      tactical.useTacticalStore.setState({ actionFocus: "missions" });
      const map = world.getState().map;
      world.setState({ map: { ...map, map_revision: "harbor-r2" } });
      assert.notEqual(tactical.tacticalSession(), session);
      assert.equal(activate(session, "missions", selected.identity), false);
      world.setState({ map });
      social.setState({ view: { profile: { id: "account-a", active_character_id: "career-b" } } });
      assert.notEqual(tactical.tacticalSession(), session);
      assert.equal(activate(session, "missions", selected.identity), false);
      tactical.useTacticalStore.getState().sync(tactical.tacticalSession());
      assert.equal(tactical.useTacticalStore.getState().actionFocus, "context");
      assert.deepEqual(sent, []);
    });
    await check("closing the overlay cannot authorize a context that changes synchronously during return", session => {
      const unsubscribe = ui.subscribe((state, previous) => {
        if (previous.overlay === "tactical" && state.overlay === null) foot();
      });
      try { assert.equal(activate(session), false); assert.deepEqual(sent, []); }
      finally { unsubscribe(); }
    });
    await check("Camera uses the existing helper after closing and is unavailable on foot or scoped", session => {
      foot(); assert.equal(item(session, "camera").disabled, true); assert.equal(activate(session, "camera"), false);
      hub.setState({ actors: {} }); combat.setState({ scope: true }); assert.equal(activate(session, "camera"), false);
      combat.setState({ scope: false }); input.getState().setAnalogFromSource("keyboard", { throttle: 1, steer: -.5 });
      assert.equal(activate(session, "camera"), true); assert.equal(ui.getState().overlay, null);
      assert.equal(game.getState().camera, "FIRST_PERSON"); assert.equal(input.getState().input.throttle, 1); assert.equal(input.getState().input.steer, -.5);
    });
    await check("Mission Log and Controls return to the exact Actions tile and active input device", session => {
      assert.equal(activate(session, "missions"), true); assert.equal(ui.getState().overlay, "missions"); assert.equal(ui.getState().missionLogParent, "tactical");
      assert.equal(tactical.useTacticalStore.getState().actionFocus, "missions"); ui.getState().backToParentMenu();
      assert.equal(ui.getState().overlay, "tactical"); assert.equal(tactical.useTacticalStore.getState().actionFocus, "missions");
      for (const [preference, activity, tab] of [["keyboard", "controller", "keyboard"], ["controller", "touch", "controller"], ["browser", "touch", "hud"]]) {
        preferences.getState().update({ inputDevice: preference }); reportMenuDevice(activity); fresh();
        assert(activate(session, "controls")); assert.equal(ui.getState().overlay, "settings"); assert.equal(ui.getState().settingsTab, tab);
        assert.equal(ui.getState().settingsParent, "tactical"); ui.getState().backToParentMenu();
        assert.equal(ui.getState().overlay, "tactical"); assert.equal(tactical.useTacticalStore.getState().actionFocus, "controls");
      }
      ui.getState().closeOverlay(); fresh(); assert(tactical.openTactical()); assert.equal(tactical.useTacticalStore.getState().actionFocus, "context");
    });
    await check("existing cockpit, pause and Debugger child return routes remain intact", () => {
      for (const parent of ["cockpit", "pause"]) {
        ui.setState({ overlay: parent }); ui.getState().setOverlay("missions"); ui.getState().backToParentMenu(); assert.equal(ui.getState().overlay, parent);
      }
      for (const parent of ["cockpit", "debug_menu", "pause"]) {
        ui.setState({ overlay: parent }); ui.getState().openSettings("keyboard"); ui.getState().backToParentMenu(); assert.equal(ui.getState().overlay, parent);
      }
      ui.setState({ overlay: "tactical" }); ui.getState().setOverlay("missions"); ui.getState().setScreen("main");
      assert.equal(ui.getState().missionLogParent, null); assert.equal(ui.getState().settingsParent, null);
    });
  } finally {
    client?.setSocialConnection(null); transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
