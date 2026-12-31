import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("Actions owns actual keyboard/controller input through nested menus and back to the world", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), frames = new Map(), sent = [];
  let serial = 0, vite, root, transport, refresh = () => {};
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    send(body) { if (typeof body === "string") sent.push(JSON.parse(body)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement,
    Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: TestSocket,
    IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: callback => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  HTMLElement.prototype.scrollIntoView = () => {};
  const pad = { connected: true, index: 0, id: "context-actions", axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const setButton = (index, pressed, value = Number(pressed)) => { pad.buttons[index] = { pressed, value }; };
  const poll = () => act(async () => {
    refresh();
    const pending = [...frames];
    assert(pending.length > 0, "the actual controller keeps polling");
    for (const [id, callback] of pending) { frames.delete(id); callback(performance.now()); }
  });
  const button = async (index, pressed, value = Number(pressed)) => { setButton(index, pressed, value); await poll(); };
  const tap = async index => { await button(index, true); await button(index, false); };
  const key = async (type, code, extra = {}, target = document.activeElement ?? window) => {
    const event = new window.KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...extra });
    await act(async () => { refresh(); target.dispatchEvent(event); });
    return event;
  };
  const stroke = async (code, extra = {}) => { await key("keydown", code, extra); await key("keyup", code); };
  const focusId = () => document.activeElement?.getAttribute("data-tactical-id");
  const tile = id => document.querySelector(`[data-tactical-id="${id}"]`);
  const interactCount = () => sent.filter(message => message.type === "hub_interact").length;
  try {
    vite = await createServer({ mode: "staging", publicDir: "public", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
      server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { Keyboard } = await load("controls/Keyboard.ts"), { GameController } = await load("controls/GameController.ts");
    const { TacticalWheel, TacticalLifecycle, TacticalLauncher, CommsLauncher } = await load("ui/Tactical/TacticalWheel.tsx");
    const { MissionsMenu } = await load("game/menus/MissionsMenu.tsx"), { SettingsMenu } = await load("game/menus/SettingsMenu.tsx");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts"), { useInputStore: input } = await load("store/input/inputStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { DEFAULT_BINDINGS } = await load("store/preferences/keyBindings.ts");
    const { useHubStore: hub, resetHub } = await load("game/hub/hubStore.ts"), hubControls = await load("game/hub/hubControls.ts");
    const transitions = await load("game/hub/hubTransitionStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts"), { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { usePerformanceOverlayStore: recorder } = await load("performance/performanceOverlayStore.ts");
    const { useTacticalStore: tactical } = await load("ui/Tactical/tacticalStore.ts");
    transport = await load("net/rustSocket.ts");
    transport.connectRustServer();
    refresh = () => network.setState(state => ({ snapshot: { ...state.snapshot, received_at_ms: performance.now() } }));
    function Harness() {
      const overlay = ui(state => state.overlay);
      const panel = overlay === "tactical" ? h(TacticalWheel) : overlay === "missions" ? h(MissionsMenu) : overlay === "settings" ? h(SettingsMenu) : h(Fragment, null, h(TacticalLauncher), h(CommsLauncher));
      return h(Fragment, null, h(Keyboard), h(GameController), h(TacticalLifecycle), panel);
    }
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Harness)));
    const reset = async () => {
      await act(async () => {
        window.dispatchEvent(new window.Event("blur"));
        ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false, settingsParent: null, missionLogParent: null });
        document.activeElement?.blur();
        pad.axes.fill(0); pad.buttons = pad.buttons.map(() => ({ pressed: false, value: 0 }));
        resetHub(); hubControls.resetHubControls();
        hub.setState({ world: 4, actors: {}, walkingVehicles: ["brz"], selected: null, nearby: null, pending: null });
        combat.setState({ enabled: false, scope: false }); recorder.getState().minimize();
        game.setState({ camera: "DEFAULT", editor: false, selectedVehicle: "brz", selectedMap: "harbor_gate", screen: "sandbox" });
        preferences.getState().update({ inputDevice: "browser", bindings: { ...DEFAULT_BINDINGS }, controllerDeadzone: .12, steeringSensitivity: 1, invertSteering: false });
        network.setState({ connected: true, playerId: "me", room_id: 4,
          snapshot: { tick: 1, received_at_ms: performance.now(), entities: [{ id: "me", kind: "car", room_id: 4,
            vehicle_id: "brz", position: [0, 1, 0], rotation: [0, 0, 0, 1], speed: 0 }] } });
        world.setState({ map: { map_id: "harbor_gate", map_revision: "harbor-r1", cell: [360, 360], layout: { kind: "fixed_grid", origin: [0, 0] }, authored_layout: { repeat: false, objects: [] } } });
        tactical.setState({ actionFocus: "context", ping: null, preview: null });
        input.getState().releaseControls();
        window.dispatchEvent(new window.Event("focus"));
      });
      await poll();
    };
    const check = async (name, action) => t.test(name, async () => { await reset(); await action(); });
    const readyTransition = () => act(async () => {
      assert.equal(transitions.useHubTransitionStore.getState().preparing?.actorId, "me");
      transitions.hubTransitionAssetReady("me", "hero");
      transitions.hubTransitionAssetReady("me", "vehicle");
    });
    const openByKeyboard = async () => {
      await stroke("KeyC", { shiftKey: true });
      assert.equal(ui.getState().overlay, "tactical");
      assert(document.querySelector('[role="dialog"][aria-label="Actions"]'));
    };
    const openByController = async () => {
      for (const index of [4, 5, 8]) setButton(index, true);
      await poll();
      assert.equal(ui.getState().overlay, "tactical");
      for (const index of [4, 5, 8]) setButton(index, false);
      await poll();
    };
    const select = async (id, device = "controller") => {
      for (let index = 0; index < 12 && focusId() !== id; index++) {
        if (device === "controller") await tap(15); else await stroke("ArrowRight");
      }
      assert.equal(focusId(), id, `navigation reaches ${id}`);
    };

    await check("Shift+C releases held driving input, repeat cannot activate, and Escape returns without camera or brake leakage", async () => {
      await key("keydown", "KeyW"); await key("keydown", "KeyA"); await key("keydown", "KeyB");
      assert.equal(input.getState().input.throttle, 1);
      assert.equal(input.getState().input.handbrake, 1);
      const count = interactCount();
      await openByKeyboard();
      assert.equal(input.getState().input.throttle, 0); assert.equal(input.getState().input.steer, 0); assert.equal(input.getState().input.handbrake, 0);
      assert.equal(focusId(), "context");
      await key("keydown", "KeyC", { shiftKey: true, repeat: true });
      await stroke("KeyC"); await stroke("F6");
      assert.equal(ui.getState().overlay, "tactical");
      assert.equal(game.getState().camera, "DEFAULT"); assert.equal(interactCount(), count);
      await stroke("Escape");
      assert.equal(ui.getState().overlay, null);
      assert.equal(input.getState().input.throttle, 0); assert.equal(input.getState().input.handbrake, 0);
      await key("keydown", "KeyW", { repeat: true });
      assert.equal(input.getState().input.throttle, 0, "a held pre-menu key does not regain ownership");
      await key("keyup", "KeyW"); await key("keyup", "KeyA"); await key("keyup", "KeyB");
      await key("keydown", "KeyW"); assert.equal(input.getState().input.throttle, 1);
    });
    await check("held confirm on LB+RB+View cannot get out; a fresh A confirms exactly once after neutral", async () => {
      const count = interactCount();
      for (const index of [0, 4, 5, 8]) setButton(index, true);
      await poll();
      assert.equal(ui.getState().overlay, "tactical"); assert.equal(focusId(), "context");
      assert.match(tile("context").textContent, /Get out/);
      assert.equal(game.getState().camera, "DEFAULT"); assert.equal(interactCount(), count);
      for (const index of [4, 5, 8]) setButton(index, false);
      await poll(); await poll();
      assert.equal(interactCount(), count, "holding the opener's A does not activate the new tile");
      await button(0, false); await button(0, true); await poll();
      assert.equal(interactCount(), count, "a fresh confirm starts preparation before sending the request");
      await readyTransition();
      assert.equal(interactCount(), count + 1);
      assert.equal(ui.getState().overlay, null);
      assert.equal(hub.getState().actors.me, undefined, "the client requests, rather than fabricates, the walking transition");
      const request = sent.filter(message => message.type === "hub_interact").at(-1);
      assert.equal(request.target, null); assert.equal(request.world_id, 4);
      assert.equal(input.getState().input.handbrake, 0); assert.equal(game.getState().camera, "DEFAULT");
    });
    await check("the actual keyboard preserves interior native Tab and the dialog still wraps at both boundaries", async () => {
      await openByKeyboard();
      const interior = await key("keydown", "Tab", { key: "Tab" });
      assert.equal(interior.defaultPrevented, false, "native Tab can advance between interior controls");
      const reverseInterior = await key("keydown", "Tab", { key: "Tab", shiftKey: true });
      assert.equal(reverseInterior.defaultPrevented, false, "native Shift+Tab can move back inside the dialog");
      await act(async () => tile("controls").focus());
      const end = await key("keydown", "Tab", { key: "Tab" });
      assert.equal(end.defaultPrevented, true, "the last control wraps rather than leaving the modal");
      assert.equal(document.activeElement.dataset.tacticalHeader, "clear-popups");
      const start = await key("keydown", "Tab", { key: "Tab", shiftKey: true });
      assert.equal(start.defaultPrevented, true);
      assert.equal(focusId(), "controls");
      assert.equal(input.getState().input.throttle, 0);
      assert.equal(input.getState().input.handbrake, 0);
    });
    await check("B steps from a command category to Comms to Actions, and Escape closes only the root", async () => {
      await openByController();
      await select("comms"); await tap(0);
      assert(tile("movement")); assert.equal(focusId(), "movement");
      await tap(0);
      assert(document.querySelector('[data-actions-page="movement"]'), "the category exposes its commands");
      assert(document.querySelector('[data-tactical-header="back"]'));
      await tap(1);
      assert(tile("movement")); assert.equal(focusId(), "movement");
      await tap(1);
      assert(tile("context")); assert.equal(focusId(), "comms");
      assert.equal(document.querySelector('[data-tactical-header="back"]'), null);
      await stroke("Escape");
      assert.equal(ui.getState().overlay, null);
      assert.equal(input.getState().input.handbrake, 0); assert.equal(game.getState().camera, "DEFAULT");
    });
    await check("direct Comms retains held-button rearm and Back returns to its world launcher", async () => {
      await button(7, true); assert.equal(input.getState().input.throttle, 1);
      await button(0, true);
      await act(async () => { refresh(); document.querySelector('[data-comms-launcher]').click(); });
      await poll(); assert(document.querySelector('[data-actions-page="comms"]'));
      assert.equal(focusId(), "movement"); assert.equal(input.getState().input.throttle, 0);
      await poll(); assert(document.querySelector('[data-actions-page="comms"]'), "the held A cannot select a category on entry");
      await button(0, false); await tap(0);
      assert(document.querySelector('[data-actions-page="comms"]'), "a held accelerator still requires full neutral rearm");
      await button(7, false); await tap(0); assert(document.querySelector('[data-actions-page="movement"]'));
      await tap(1); assert(document.querySelector('[data-actions-page="comms"]'));
      await button(7, true);
      await tap(1); assert.equal(ui.getState().overlay, null);
      assert.equal(document.activeElement, document.querySelector('[data-comms-launcher]'));
      assert.equal(input.getState().input.handbrake, 0); assert.equal(input.getState().input.throttle, 0);
      await button(7, false); await button(7, true); assert.equal(input.getState().input.throttle, 1);
      assert.equal(game.getState().camera, "DEFAULT");
    });
    await check("radial aiming uses a whole stick vector and a radial deadzone without repeated cardinal steps", async () => {
      await act(async () => { refresh(); document.querySelector('[data-comms-launcher]').click(); });
      await poll(); await poll();
      const aims = [], actions = [];
      const aim = event => aims.push(event);
      const action = event => actions.push(event.detail);
      window.addEventListener("avensky:tactical-aim", aim);
      window.addEventListener("avensky:tactical-action", action);
      try {
        pad.axes = [.19, .19, 0, 0]; await poll();
        assert.deepEqual(aims.at(-1).detail, { x: 0, y: 0 }, "small diagonal drift remains neutral");
        assert.equal(aims.at(-1).defaultPrevented, true, "the current ring owns even neutral samples");
        pad.axes = [.2, .2, 0, 0]; await poll();
        assert.deepEqual(aims.at(-1).detail, { x: .2, y: .2 }, "diagonal aim uses vector magnitude, not independent axis deadzones");
        pad.axes = [0, -.8, .3, .3]; await poll();
        assert.deepEqual(aims.at(-1).detail, { x: 0, y: -.8 }, "a weaker second stick cannot supply half of the aim direction");
        assert.equal(focusId(), "movement");
        pad.axes = [.2, .2, -.8, -.5]; await poll();
        assert.deepEqual(aims.at(-1).detail, { x: -.8, y: -.5 });
        assert.equal(focusId(), "vehicle", "the stronger right stick can point directly at a category");
        await poll(); await poll();
        assert.equal(focusId(), "vehicle");
        assert.deepEqual(actions, [], "held radial aim does not also step around the menu");
        await tap(15); await tap(5);
        assert.deepEqual(actions, ["right", "next_tab"], "D-pad and bumper presses remain routed while a stick is held");
        await act(async () => preferences.getState().update({ controllerDeadzone: .4 }));
        pad.axes = [.25, .25, 0, 0]; await poll();
        assert.deepEqual(aims.at(-1).detail, { x: 0, y: 0 }, "the player's larger deadzone is honored");
        assert.equal(input.getState().input.throttle, 0); assert.equal(input.getState().input.steer, 0);
      } finally {
        window.removeEventListener("avensky:tactical-aim", aim);
        window.removeEventListener("avensky:tactical-action", action);
      }
    });
    await check("a held radial direction cannot choose the next wheel page until the stick returns to neutral", async () => {
      await act(async () => { refresh(); document.querySelector('[data-comms-launcher]').click(); });
      await poll(); await poll();
      pad.axes = [-.8, -.5, 0, 0]; await poll();
      assert.equal(focusId(), "vehicle");
      await tap(0);
      assert(document.querySelector('[data-actions-page="vehicle"]'));
      const first = document.querySelector('.tactical-segment[data-tactical-id]')?.dataset.tacticalId;
      assert(first);
      assert.equal(focusId(), first);
      await poll(); await poll();
      assert.equal(focusId(), first, "held category aim does not jump the command selection");
      pad.axes.fill(0); await poll();
      assert.equal(focusId(), first, "neutral retains the current command rather than firing it");
      pad.axes = [-.8, -.5, 0, 0]; await poll();
      assert.notEqual(focusId(), first, "a deliberate new tilt can select another command");
      await tap(1);
      assert(document.querySelector('[data-actions-page="comms"]'));
      assert.equal(focusId(), "vehicle");
      await poll(); assert.equal(focusId(), "vehicle");
      await tap(1);
      assert.equal(ui.getState().overlay, null);
      await poll();
      assert.equal(input.getState().input.steer, 0, "held menu aim cannot become vehicle steering after close");
      assert.equal(input.getState().input.handbrake, 0);
    });
    await check("Map, Mission Log and Controls return through their real parents with the originating Actions tile focused", async () => {
      await openByController();
      await select("map"); await tap(0);
      assert(document.querySelector("[data-tactical-map]"));
      await stroke("Escape"); assert.equal(focusId(), "map");
      await select("missions"); await tap(0);
      assert.equal(ui.getState().overlay, "missions");
      assert.match(document.body.textContent, /Mission Log/);
      await tap(1);
      assert.equal(ui.getState().overlay, "tactical"); assert.equal(focusId(), "missions");
      await select("controls"); await tap(0);
      assert.equal(ui.getState().overlay, "settings"); assert.equal(ui.getState().settingsTab, "controller");
      await stroke("Escape");
      assert.equal(ui.getState().overlay, "tactical"); assert.equal(focusId(), "controls");
      assert.equal(game.getState().camera, "DEFAULT"); assert.equal(input.getState().input.handbrake, 0);
    });
    await check("closing with B while the accelerator is held requires neutral rearm and never applies the e-brake", async () => {
      await openByController();
      await button(7, true);
      assert.equal(input.getState().input.throttle, 0);
      await button(1, true);
      assert.equal(ui.getState().overlay, null);
      await poll();
      assert.equal(input.getState().input.throttle, 0); assert.equal(input.getState().input.handbrake, 0);
      await button(1, false); await poll();
      assert.equal(input.getState().input.throttle, 0, "accelerator held through close stays disarmed");
      await button(7, false); await button(7, true);
      assert.equal(input.getState().input.throttle, 1);
      await button(7, false); await button(1, true);
      assert.equal(input.getState().input.handbrake, 1, "a later fresh world B still owns the actual e-brake");
    });
    await check("on-foot Actions keeps the car camera disabled and a fresh confirm requests the actual parked car", async () => {
      await act(async () => hub.setState({ actors: { me: { id: "me", feet: [0, 0, 0], yaw: 0, speed: 0, grounded: true } },
        selected: { id: "me", label: "BRZ", kind: "vehicle", reachable: true } }));
      await openByController();
      assert.match(tile("context").textContent, /Get in BRZ/);
      assert.equal(tile("camera").getAttribute("aria-disabled"), "true");
      const count = interactCount();
      await tap(0);
      assert.equal(interactCount(), count, "entry also waits for both owned rigs");
      await readyTransition();
      assert.equal(interactCount(), count + 1);
      assert.equal(sent.filter(message => message.type === "hub_interact").at(-1).target, "me");
      assert(hub.getState().actors.me, "only the server can remove the public walking actor");
      assert.equal(game.getState().camera, "DEFAULT");
    });
    await check("blur and disconnect retire the active Actions surface without activating its retained context", async () => {
      await openByKeyboard();
      const prior = tile("context"), count = interactCount();
      await act(async () => window.dispatchEvent(new window.Event("blur")));
      assert.equal(ui.getState().overlay, null);
      await act(async () => prior.click());
      assert.equal(interactCount(), count);
      await act(async () => window.dispatchEvent(new window.Event("focus")));
      await openByKeyboard();
      await act(async () => network.setState({ connected: false }));
      assert.equal(ui.getState().overlay, null);
      assert.equal(interactCount(), count);
    });
    await check("map revision and room changes close real child menus instead of restoring actions from the old world", async () => {
      const count = interactCount();
      await openByController(); await select("missions"); await tap(0);
      assert.equal(ui.getState().missionLogParent, "tactical");
      await act(async () => world.setState(state => ({ map: { ...state.map, map_revision: "harbor-r2" } })));
      assert.equal(ui.getState().overlay, null); assert.equal(ui.getState().missionLogParent, null);
      await openByController(); await select("controls"); await tap(0);
      assert.equal(ui.getState().settingsParent, "tactical");
      await act(async () => network.setState(state => ({ room_id: 5, snapshot: { ...state.snapshot,
        entities: state.snapshot.entities.map(entity => ({ ...entity, room_id: 5 })) } })));
      assert.equal(ui.getState().overlay, null); assert.equal(ui.getState().settingsParent, null);
      assert.equal(interactCount(), count);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer();
    await vite?.close(); dom.window.close();
    for (const [key, value] of previous) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
