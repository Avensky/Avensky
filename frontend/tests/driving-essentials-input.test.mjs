import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("live driving essentials use the actual keyboard and controller routes", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map(), frames = new Map(), sent = [];
  let serial = 0, vite, root, transport, stopRecovery;
  class TestSocket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    send(body) { if (typeof body === "string") sent.push(JSON.parse(body)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: TestSocket,
    IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: callback => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  HTMLElement.prototype.scrollIntoView = () => {};
  const pad = { connected: true, index: 0, id: "driving-essentials", axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const poll = () => act(async () => {
    const next = frames.entries().next().value;
    assert(next, "controller keeps one live input poll");
    frames.delete(next[0]); next[1](performance.now());
  });
  const button = async (index, pressed, value = Number(pressed)) => {
    pad.buttons[index] = { pressed, value }; await poll();
  };
  const tap = async index => { await button(index, true); await button(index, false); };
  const key = async (type, code, target = window, extra = {}) => {
    const event = new window.KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...extra });
    await act(async () => target.dispatchEvent(event)); return event;
  };
  const stroke = async (code, extra = {}) => { await key("keydown", code, window, extra); await key("keyup", code); };
  try {
    vite = await createServer({ mode: "staging", publicDir: "public", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
      server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { Keyboard } = await load("controls/Keyboard.ts"), { GameController } = await load("controls/GameController.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts"), { useInputStore: input } = await load("store/input/inputStore.ts");
    const { usePreferencesStore: preferences } = await load("store/preferences/preferencesStore.ts");
    const { DEFAULT_BINDINGS, DRIVING_ACTIONS, sanitizeBindings, isBindingKey } = await load("store/preferences/keyBindings.ts");
    const { useHubStore: hub, resetHub } = await load("game/hub/hubStore.ts"), hubControls = await load("game/hub/hubControls.ts");
    const transition = await load("game/hub/hubTransitionStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts"), { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { useRenderSettingsStore: rendering } = await load("store/presentation/renderSettingsStore.ts");
    const { usePerformanceOverlayStore: recorder } = await load("performance/performanceOverlayStore.ts");
    const { activeMenuDevice, reportMenuDevice } = await load("controls/activeMenuDevice.ts");
    const camera = await load("controls/drivingCamera.ts");
    const recovery = await load("components/camera/recoveryCamera.ts");
    stopRecovery = recovery.watchRecoveryCamera();
    transport = await load("net/rustSocket.ts");
    const socket = transport.connectRustServer();
    const reset = async () => {
      await act(async () => {
        window.dispatchEvent(new window.Event("blur"));
        network.setState({ connected: false });
        document.activeElement?.blur();
        pad.axes.fill(0); pad.buttons = pad.buttons.map(() => ({ pressed: false, value: 0 }));
        resetHub(); hubControls.resetHubControls();
        combat.setState({ enabled: false, scope: false }); recorder.getState().minimize();
        rendering.getState().update({ overlay: false });
        game.setState({ camera: "DEFAULT", editor: false });
        preferences.getState().update({ inputDevice: "browser", bindings: { ...DEFAULT_BINDINGS }, controllerDeadzone: .12, steeringSensitivity: 1, invertSteering: false });
        network.setState({ connected: true, playerId: "me", room_id: 4,
          snapshot: { received_at_ms: performance.now(), entities: [{ id: "me", kind: "vehicle", room_id: 4,
            vehicle_id: "brz", position: [0, 1, 0], rotation: [0, 0, 0, 1], speed: 0, health: { defeated: false, hp: 100 } }] } });
        world.setState({ map: { map_id: "harbor_gate" } });
        ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
        input.getState().releaseControls();
        window.dispatchEvent(new window.Event("focus"));
      });
      await poll();
    };
    let clicks = 0;
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Fragment, null, h(Keyboard), h(GameController),
      h("div", { className: "driving-hud", onKeyUp: event => event.stopPropagation() },
        h("button", { id: "hud-button", onClick: () => clicks++ }, "HUD control")),
      h("section", { "data-driving-controls": true }, h("button", { id: "camera-button", onClick: () => { clicks++; camera.cycleDrivingCamera(); } }, "Camera")),
      h("div", { className: "hub-actions" }, h("button", { id: "foot-button", onClick: () => clicks++ }, "Interact")))));
    const check = async (name, action) => t.test(name, async () => { await reset(); await action(); });

    await check("Z/X and D-pad turns switch sides, cancel on a second tap and preserve hazards", async () => {
      const { VehicleFlags: F } = await load("store/input/protocol/inputMasks.ts");
      const mask = () => input.getState().input.vehicleMask;
      const initial = mask();
      await stroke("KeyZ"); assert.equal(mask(), initial | F.BLINKER_LEFT);
      await stroke("KeyX"); assert.equal(mask(), initial | F.BLINKER_RIGHT);
      await stroke("KeyX"); assert.equal(mask(), initial);
      await tap(15); assert.equal(mask(), initial | F.BLINKER_RIGHT);
      await stroke("KeyH", { shiftKey: true });
      assert.equal(mask(), initial | F.HAZARDS | F.BLINKER_RIGHT);
      await tap(14); assert.equal(mask(), initial | F.HAZARDS | F.BLINKER_LEFT);
      await stroke("KeyH", { shiftKey: true });
      assert.equal(mask(), initial | F.BLINKER_LEFT);
      await tap(14); assert.equal(mask(), initial);
    });
    await check("C, F6 and the shared camera action preserve held keyboard throttle and steering", async () => {
      await key("keydown", "KeyW"); await key("keydown", "KeyA");
      await stroke("KeyC");
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(input.getState().input.throttle, 1); assert.equal(input.getState().input.steer, -1);
      await key("keydown", "KeyC", window, { repeat: true });
      assert.equal(game.getState().camera, "FIRST_PERSON", "held camera key does not repeat");
      await stroke("F6"); assert.equal(game.getState().camera, "BIRDS_EYE");
      await act(async () => document.getElementById("camera-button").click());
      assert.equal(game.getState().camera, "DEFAULT");
      assert.equal(input.getState().input.throttle, 1); assert.equal(input.getState().input.steer, -1);
      assert.deepEqual(["DEFAULT", "FIRST_PERSON", "BIRDS_EYE"].map(camera.drivingCameraLabel), ["Chase", "Driver", "Overhead"]);
    });
    await check("bare View cycles once with held controller pedals/steering and never opens diagnostics", async () => {
      pad.axes[0] = .7; await button(7, true, .8);
      const throttle = input.getState().input.throttle, steer = input.getState().input.steer;
      assert.equal(throttle, .8); assert.equal(steer, .7);
      await button(8, true); await poll();
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(recorder.getState().focused, false); assert.equal(rendering.getState().overlay, false);
      assert.equal(input.getState().input.throttle, throttle); assert.equal(input.getState().input.steer, steer);
      await button(8, false); await stroke("KeyC");
      assert.equal(input.getState().input.throttle, throttle, "keyboard camera also preserves the gamepad owner");
      await poll(); assert.equal(input.getState().input.steer, steer);
      await act(async () => game.getState().setRotatingCamera(1)); await poll();
      assert.equal(input.getState().input.throttle, throttle, "presentation changes do not disarm pedals");
    });
    await check("death keeps keyboard/View recenter and independent controller orbit while pedals remain neutral until rearmed", async () => {
      await act(async () => game.setState({ camera: "FIRST_PERSON" }));
      const health = async value => act(async () => network.setState(state => ({ snapshot: { ...state.snapshot,
        entities: state.snapshot.entities.map(entity => ({ ...entity, health: value })), received_at_ms: performance.now() } })));
      await button(7, true); assert.equal(input.getState().input.throttle, 1);
      pad.axes[2] = .7; pad.buttons[5] = { pressed: true, value: 1 };
      await health({ defeated: true, hp: 0, respawn_remaining_s: 12 }); await poll();
      assert.equal(game.getState().camera, "DEFAULT"); assert.equal(input.getState().input.throttle, 0);
      assert.deepEqual(recovery.recoveryOrbitIntent, { yaw: 0, pitch: 0, zoom: 0 }, "held aim/fire must return neutral before becoming orbit/zoom");
      pad.axes[2] = 0; pad.buttons[5] = { pressed: false, value: 0 }; await poll();
      pad.axes[2] = .8; pad.axes[3] = -.3; await button(5, true);
      assert.deepEqual(recovery.recoveryOrbitIntent, { yaw: .8, pitch: -.3, zoom: 1 });
      assert.equal(input.getState().input.throttle, 0, "held RT cannot drive a recovering car");
      await button(5, false);
      const revision = recovery.useRecoveryCameraStore.getState().centerRevision;
      await stroke("KeyC"); await stroke("F6"); await tap(8);
      assert.equal(recovery.useRecoveryCameraStore.getState().centerRevision, revision + 3);
      assert.equal(game.getState().camera, "DEFAULT", "recenter does not cycle the temporary recovery view");
      await health({ defeated: true, hp: 0, respawn_remaining_s: 0 }); await poll();
      assert(recovery.useRecoveryCameraStore.getState().session, "timer zero is still recovery");
      await act(async () => ui.setState({ overlay: "pause" })); await poll();
      assert.deepEqual(recovery.recoveryOrbitIntent, { yaw: 0, pitch: 0, zoom: 0 });
      await act(async () => ui.setState({ overlay: null })); await poll();
      assert.deepEqual(recovery.recoveryOrbitIntent, { yaw: 0, pitch: 0, zoom: 0 }, "closing a menu requires fresh camera-stick intent");
      pad.axes[2] = pad.axes[3] = 0; await poll();
      await health({ defeated: false, hp: 100 }); await poll();
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(input.getState().input.throttle, 0, "RT held through recovery stays disarmed");
      await button(7, false); await button(7, true); assert.equal(input.getState().input.throttle, 1);
    });
    await check("missing recovery health or entity packets cannot cycle the view or rearm driving input", async () => {
      await act(async () => game.setState({ camera: "FIRST_PERSON" }));
      const wreck = { ...network.getState().getMe(), health: { defeated: true, hp: 0, respawn_remaining_s: 8 } };
      const publish = async entities => {
        await act(async () => network.setState(state => ({ snapshot: { ...state.snapshot, entities, received_at_ms: performance.now() } })));
        await poll();
      };
      await button(7, true);
      await publish([wreck]);
      const session = recovery.useRecoveryCameraStore.getState().session;
      const revision = recovery.useRecoveryCameraStore.getState().centerRevision;
      for (const entities of [[{ ...wreck, health: undefined }], []]) {
        await publish(entities);
        assert.equal(camera.canCycleDrivingCamera(), false);
        await stroke("KeyC"); await stroke("F6"); await tap(8);
        await key("keydown", "KeyW"); await key("keydown", "KeyA");
        await button(7, false); await button(7, true);
        assert.equal(game.getState().camera, "DEFAULT", "incomplete recovery data cannot fall through to ordinary camera cycling");
        assert.equal(recovery.useRecoveryCameraStore.getState().session, session);
        assert.equal(recovery.useRecoveryCameraStore.getState().centerRevision, revision);
        assert.equal(input.getState().input.throttle, 0, "even a fresh pedal press stays neutral during the gap");
        assert.equal(input.getState().input.steer, 0, "keyboard driving remains neutral during the gap");
        await key("keyup", "KeyW"); await key("keyup", "KeyA");
      }
      await publish([wreck]);
      assert.equal(recovery.useRecoveryCameraStore.getState().session, session);
      await publish([{ ...wreck, health: { defeated: false, hp: 100 } }]);
      assert.equal(game.getState().camera, "FIRST_PERSON", "the saved driver view survives rejected camera actions");
      assert.equal(input.getState().input.throttle, 0, "held pedals stay neutral after confirmed recovery");
      await button(7, false); await button(7, true); assert.equal(input.getState().input.throttle, 1);
    });
    await check("physical keyup reaches its owner before a focused HUD swallows bubbling releases", async () => {
      const target = document.getElementById("hud-button");
      await key("keydown", "KeyW"); await key("keydown", "KeyA"); await key("keydown", "KeyB");
      assert.equal(input.getState().input.handbrake, 1);
      await act(async () => target.focus());
      await key("keyup", "KeyB", target); await key("keyup", "KeyW", target); await key("keyup", "KeyA", target);
      assert.equal(input.getState().input.handbrake, 0); assert.equal(input.getState().input.throttle, 0); assert.equal(input.getState().input.steer, 0);
      await key("keydown", "Space", target); assert.equal(input.getState().input.brake, 1);
      await key("keyup", "Space", target); assert.equal(input.getState().input.brake, 0);
    });
    await check("Space owns service brake on focused HUD and essentials buttons; B is a separate held e-brake", async () => {
      for (const id of ["hud-button", "camera-button"]) {
        const target = document.getElementById(id), before = clicks;
        await act(async () => target.focus());
        assert.equal((await key("keydown", "Space", target)).defaultPrevented, true);
        assert.equal(input.getState().input.brake, 1); assert.equal(input.getState().input.handbrake, 0);
        await key("keydown", "KeyB"); assert.equal(input.getState().input.handbrake, 1);
        await key("keyup", "KeyB", target); assert.equal(input.getState().input.brake, 1); assert.equal(input.getState().input.handbrake, 0);
        assert.equal((await key("keyup", "Space", target)).defaultPrevented, true);
        assert.equal(input.getState().input.brake, 0); assert.equal(clicks, before);
      }
      await button(1, true); assert.equal(input.getState().input.handbrake, 1); assert.equal(input.getState().input.brake, 0);
      await button(1, false); assert.equal(input.getState().input.handbrake, 0);
      await button(6, true); assert.equal(input.getState().input.throttle, -1); assert.equal(input.getState().input.handbrake, 0);
      await button(7, true); assert.equal(input.getState().input.brake, 1, "LT retains the normal brake-to-reverse path");
    });
    await check("camera shortcuts stay out of walking, inspection, pause, loading, disconnected and scoped contexts", async () => {
      const blocked = [
        [() => hub.setState({ world: 4, actors: { me: { id: "me", feet: [0, 0, 0], yaw: 0, speed: 0, grounded: true } } }), () => resetHub()],
        [() => game.setState({ editor: true }), () => game.setState({ editor: false })],
        [() => ui.setState({ overlay: "pause" }), () => ui.setState({ overlay: null })],
        [() => ui.setState({ isModeLoading: true }), () => ui.setState({ isModeLoading: false })],
        [() => network.setState({ connected: false }), () => network.setState({ connected: true })],
        [() => combat.setState({ scope: true }), () => combat.setState({ scope: false })],
      ];
      for (const [enter, leave] of blocked) {
        await act(async () => enter());
        assert.equal(camera.canCycleDrivingCamera(), false);
        await stroke("KeyC"); await stroke("F6"); await tap(8);
        assert.equal(game.getState().camera, "DEFAULT");
        await act(async () => leave()); await poll();
      }
      const field = document.createElement("input"); document.body.append(field); await act(async () => field.focus());
      await key("keydown", "KeyC", field); await tap(8);
      assert.equal(game.getState().camera, "DEFAULT", "typing cannot change camera"); field.remove();
    });
    await check("View chords retain cockpit, chat and tactical routing; Start still pauses with neutral rearm", async () => {
      let chats = 0; const onChat = () => chats++;
      window.addEventListener("avenlab:chat-toggle", onChat);
      try {
        await button(4, true); await tap(8); assert.equal(ui.getState().overlay, "cockpit"); assert.equal(game.getState().camera, "DEFAULT");
        await button(4, false); await act(async () => ui.setState({ overlay: null })); await poll();
        await button(5, true); await tap(8); assert.equal(chats, 1); assert.equal(game.getState().camera, "DEFAULT");
        await button(5, false); await poll();
        await act(async () => network.setState({ snapshot: { ...network.getState().snapshot, received_at_ms: performance.now() } }));
        await button(4, true); await button(5, true); await tap(8);
        assert.equal(ui.getState().overlay, "tactical"); assert.equal(chats, 1); assert.equal(game.getState().camera, "DEFAULT");
        await button(4, false); await button(5, false); await tap(9); assert.equal(ui.getState().overlay, null);
        await poll(); await button(7, true); await tap(9); assert.equal(ui.getState().overlay, "pause");
        await tap(9); assert.equal(ui.getState().overlay, null); await poll();
        assert.equal(input.getState().input.throttle, 0, "held accelerator must rearm after pause");
        await button(7, false); await button(7, true); assert.equal(input.getState().input.throttle, 1);
      } finally { window.removeEventListener("avenlab:chat-toggle", onChat); }
    });
    await check("focused recorder owns View; Shift+F3 still opens diagnostics without changing camera", async () => {
      await stroke("F3", { shiftKey: true });
      assert.equal(recorder.getState().focused, true); assert.equal(rendering.getState().overlay, true);
      await tap(8); assert.equal(recorder.getState().focused, false); assert.equal(recorder.getState().expanded, false);
      assert.equal(game.getState().camera, "DEFAULT");
      await tap(8); assert.equal(game.getState().camera, "FIRST_PERSON", "passive diagnostics do not own driving View");
    });
    await check("fresh live pedal/stick/button activity changes automatic hints without drift or held-input theft", async () => {
      reportMenuDevice("touch"); pad.axes[0] = .1; await poll(); assert.equal(activeMenuDevice.getState(), "touch");
      pad.axes[0] = .7; await poll(); assert.equal(activeMenuDevice.getState(), "controller");
      reportMenuDevice("keyboard"); await poll(); assert.equal(activeMenuDevice.getState(), "keyboard");
      pad.axes[0] = 0; await poll(); await button(7, false, .2);
      assert.equal(activeMenuDevice.getState(), "controller", "a partial analog trigger counts before pressed=true");
      reportMenuDevice("touch"); await poll(); assert.equal(activeMenuDevice.getState(), "touch");
      await button(7, false, 0); await act(async () => hub.setState({ world: 4, actors: { me: { id: "me", feet: [0, 0, 0], yaw: 0, speed: 0, grounded: true } } }));
      pad.axes[1] = -.8; await poll(); assert.equal(activeMenuDevice.getState(), "controller", "walking stick is live device activity");
      reportMenuDevice("touch"); await tap(0); assert.equal(activeMenuDevice.getState(), "controller", "walking jump also counts");
    });
    await check("on-foot Space jumps instead of activating the focused interaction button", async () => {
      await act(async () => hub.setState({ world: 4, actors: { me: { id: "me", feet: [0, 0, 0], yaw: 0, speed: 0, grounded: true } } }));
      const target = document.getElementById("foot-button"), before = clicks;
      await act(async () => target.focus());
      assert.equal((await key("keydown", "Space", target)).defaultPrevented, true);
      assert.equal((await key("keyup", "Space", target)).defaultPrevented, true);
      hubControls.sendHubMotion(socket, performance.now(), false);
      assert.equal(sent.at(-1).type, "hub_motion"); assert.equal(sent.at(-1).jump, 1);
      assert.equal(input.getState().input.brake, 0); assert.equal(clicks, before);
    });
    await check("legacy F driving collisions are repaired individually while unrelated custom keys survive", async () => {
      const saved = { ...DEFAULT_BINDINGS, forward: "KeyF", reverse: "KeyW", left: "Digit1", fire: "KeyU", revive: "Digit3" };
      const migrated = sanitizeBindings(saved);
      for (const action of Object.keys(DEFAULT_BINDINGS).filter(action => action !== "forward")) assert.equal(migrated[action], saved[action], action);
      assert.notEqual(migrated.forward, "KeyF"); assert.notEqual(migrated.forward, "KeyW");
      assert.equal(new Set(Object.values(migrated)).size, Object.keys(DEFAULT_BINDINGS).length);
      for (const action of DRIVING_ACTIONS) assert.equal(isBindingKey(action, "KeyF"), false);
      assert.equal(isBindingKey("fire", "KeyF"), true, "legacy combat fire keeps its contextual default");
      await act(async () => { preferences.getState().update({ bindings: saved }); hub.setState({ world: 4, actors: {}, pending: null }); });
      const count = () => sent.filter(row => row.type === "hub_interact").length, before = count();
      const ready = () => act(async () => { transition.hubTransitionAssetReady("me", "hero"); transition.hubTransitionAssetReady("me", "vehicle"); });
      await stroke("KeyF"); assert.equal(count(), before, "BRZ request waits for the visible hero and car assets");
      await stroke("Escape"); await ready();
      assert.equal(count(), before, "cancelling before assets are ready sends no late entry request");
      await stroke("KeyF"); await ready();
      assert.equal(sent.at(-1).type, "hub_interact"); assert.equal(input.getState().input.throttle, 0);
      await act(async () => hubControls.receiveHubResult({ world_id: 4, request: sent.at(-1).request, walking: false, message: "Fixture cancelled" }));
      await tap(3); await ready();
      assert.equal(sent.at(-1).type, "hub_interact", "controller Y uses the same entry request");
      assert.equal(count(), before + 2, "F and Y each send exactly one prepared request");
    });
    await check("vehicle, map, inspection and screen transfers release held pad input until neutral", async () => {
      const { useSelectionStore: selection } = await load("store/selection/selectionStore.ts");
      const { useWorldCatalog: catalog } = await load("store/selection/worldCatalog.ts");
      const originalCatalog = catalog.getState(), originalSelection = selection.getState();
      const maps = [{ id: "harbor_gate", name: "Harbor", desc: "" }, { id: "other", name: "Other", desc: "" }];
      try {
        await act(async () => {
          catalog.setState({ maps });
          selection.setState({ mapIndex: 0, mapChosen: true });
        });
        await poll();
        await button(7, true);
        await act(async () => catalog.setState({ maps: [...maps].reverse() }));
        assert.equal(selection.getState().getSelectedMap().id, "harbor_gate");
        assert.equal(input.getState().input.throttle, 1, "catalog reordering keeps the selected world");
        await button(7, false);
        for (const transfer of [
          () => selection.getState().nextVehicle(),
          () => selection.getState().nextMap(),
          () => game.getState().setEditor(true),
          () => ui.setState({ screen: "sandbox_setup" }),
        ]) {
          await button(7, true);
          assert.equal(input.getState().input.throttle, 1);
          await act(async () => transfer());
          assert.equal(input.getState().input.throttle, 0);
          await act(async () => {
            if (game.getState().editor) game.getState().setEditor(false);
            if (ui.getState().screen !== "sandbox") ui.setState({ screen: "sandbox" });
          });
          await poll();
          assert.equal(input.getState().input.throttle, 0);
          await button(7, false);
        }
        await button(7, true);
        assert.equal(input.getState().input.throttle, 1, "fresh press resumes driving");
        await button(7, false);
      } finally {
        await act(async () => {
          catalog.setState(originalCatalog);
          selection.setState(originalSelection);
        });
      }
    });
    await check("Free Drive parking uses the server bay for reservation, deck-aware GPS, return and release", async () => {
      const { PauseMenu } = await load("game/menus/PauseMenu.tsx");
      const { ParkingMenu } = await load("game/menus/ParkingMenu.tsx");
      const { useNavigationStore: gps } = await load("store/world/navigationStore.ts");
      const { useSocialStore: social } = await load("store/social/socialStore.ts");
      function Panels() {
        const overlay = ui(s => s.overlay);
        return overlay === "pause" ? h(PauseMenu) : overlay === "parking" ? h(ParkingMenu) : null;
      }
      const row = id => document.querySelector(`[data-menu-row="${id}"]`);
      const pauseAction = id => document.querySelector(`[data-pause-action="${id}"]`);
      const click = elem => act(async () => elem.click());
      const receive = payload => act(async () => socket.onmessage({ data: JSON.stringify(payload) }));
      const map = { map_id: "pass", map_revision: "v1", visuals: [], chunks: [],
        authored_layout: { repeat: false, objects: [{ piece: "parking-bay", solid: false, size: [2.74, .02, 5.48] }] } };
      const bay = { id: "garage-1-E-3", name: "Level 2 · E3", position: [6, 4, -30], yaw: 90 };
      const reply = async (action, saved, message, revision = "v1", homes, selected, extra = {}) => {
        const { request_id, ...request } = sent.shift();
        assert.deepEqual(request, { type: "social_request", action, world_id: 4,
          ...(action === "parking_get" ? {} : { revision: "v1" }), ...(selected ? { residence_id: selected } : {}) });
        await receive({ type: "social_result", request_id, ok: !message, message,
          data: { parking: { world_id: 4, revision, available: true, bay: saved, residences: homes, residence_id: selected, ...extra } } });
      };
      // Earlier controller scenarios can leave their simulated connection closed.
      // Admit this parking session on a fresh transport before dispatching its first request.
      transport.disconnectRustServer();
      const socket = transport.connectRustServer();
      sent.length = 0;
      await act(async () => {
        socket.onopen();
        network.setState({ room_id: 4, connected: true, snapshot: null });
        social.setState({ view: { profile: { id: "driver" }, current_world_id: 4,
          worlds: [{ id: 4, mode: null, map: "pass" }] } });
        root.render(h(Fragment, null, h(Keyboard), h(GameController), h(Panels)));
      });
      await tap(9);
      await receive({ type: "map_snapshot", world_id: 4, data: {
        ...map, authored_layout: { ...map.authored_layout, repeat: true } } });
      assert.equal(pauseAction("parking"), null);
      await receive({ type: "map_snapshot", world_id: 4, data: map });
      const setMode = mode => act(async () => social.setState(({ view }) => ({
        view: { ...view, worlds: [{ ...view.worlds[0], mode }] },
      })));
      await setMode("ctf");
      assert.equal(pauseAction("parking"), null);
      await setMode(null);
      await stroke("KeyQ");
      await stroke("ArrowDown");
      await stroke("ArrowDown");
      assert.equal(document.activeElement, pauseAction("parking"));
      await stroke("Enter");
      await reply("parking_get", bay, null, "stale");
      assert.equal(row("route"), null);
      assert.match(document.querySelector('[role="alert"]').textContent, /layout changed/);
      await click(row("refresh"));
      await reply("parking_get", null);
      assert.equal(document.activeElement, row("reserve"));
      await tap(0);
      assert.equal(row("reserve").disabled, true);
      await reply("parking_reserve", bay);
      assert.match(row("route").textContent, /Level 2 · E3/);
      await click(row("route"));
      assert.deepEqual(gps.getState().destination, { x: 6, y: 4, z: -30, parkingBayId: bay.id });
      assert.equal(ui.getState().overlay, null);

      await tap(9);
      await click(pauseAction("parking"));
      await reply("parking_get", bay);
      await click(row("return"));
      await reply("parking_return", null, "The parking space is blocked.");
      assert.match(document.querySelector('[role="alert"]').textContent, /blocked/);
      await click(row("return"));
      await reply("parking_return", bay);
      assert.equal(ui.getState().overlay, null);

      await tap(9);
      await click(pauseAction("parking"));
      await reply("parking_get", bay);
      await click(row("release"));
      assert.equal(document.activeElement, row("keep"));
      await stroke("Escape");
      assert.equal(sent.length, 0);
      await click(row("release"));
      await click(row("confirm-release"));
      await reply("parking_release", null);
      assert.equal(row("route"), null);
      assert.equal(gps.getState().destination, null);
      await tap(1);
      await click(pauseAction("parking"));
      const homes = [
        { id: "logan_home", label: "Logan home", reserved: true, installed: true },
        { id: "imperial_beach", label: "Imperial Beach home", reserved: false, installed: true },
      ];
      const logan = { ...bay, id: "residence-logan-home-bay", name: "Logan fixture" };
      await reply("parking_get", null, null, "v1", homes, undefined, { regular_available: false, active_residence_id: null });
      assert.equal(row("reserve"), null);
      await click(row("logan_home"));
      await reply("parking_get", logan, null, "v1", homes, "logan_home", { active_residence_id: null });
      const relocate = async (id, message) => {
        await click(row(id ? "move-in" : "move-out"));
        const { request_id, ...request } = sent.shift();
        assert.deepEqual(request, { type: "social_request", action: "residence_move", career_id: "driver", residence_id: id });
        await receive({ type: "social_result", request_id, ok: !message, message,
          data: { housing: { career_id: "driver", residence_id: id, owned: homes.map(home => home.id) } } });
      };
      await relocate("logan_home", "This character no longer owns the home.");
      assert.equal(row("move-out"), null);
      await relocate("logan_home");
      assert.match(document.body.textContent, /Garage now overlooks/);
      await relocate(null);
      assert.ok(row("move-in"));
      assert.match(document.body.textContent, /back at the family garage/);
      assert.match(row("route").textContent, /Logan fixture/);
      gps.getState().setDestination({ x: 6, y: 4, z: -30, parkingBayId: logan.id });
      await click(row("imperial_beach"));
      await reply("parking_get", null, null, "v1", homes, "imperial_beach");
      assert.equal(row("return"), null);
      assert.equal(gps.getState().destination.parkingBayId, logan.id);
      await click(row("reserve"));
      await reply("parking_reserve", { ...bay, id: "residence-imperial-beach-bay" }, null, "v1", homes, "imperial_beach");
      assert.equal(gps.getState().destination.parkingBayId, logan.id);
      await click(row("ordinary-bay"));
      await reply("parking_get", bay, null, "v1", homes);
      assert.match(row("route").textContent, /Level 2/);
      await tap(1);
      assert.equal(ui.getState().overlay, "pause");
      gps.getState().setDestination({ x: 6, y: 4, z: -30, parkingBayId: bay.id });
      await receive({ type: "map_snapshot", world_id: 4, data: map });
      assert.equal(gps.getState().destination.parkingBayId, bay.id);
      await receive({ type: "map_snapshot", world_id: 4, data: { ...map, map_revision: "v2" } });
      assert.equal(gps.getState().destination, null);
      await act(async () => network.setState({ room_id: 8 }));
      assert.equal(pauseAction("parking"), null);
      assert.equal(document.activeElement, pauseAction("resume"));
    });
    await t.test("the Garage follows the selected career, discards late replies and clears on sign-out", async () => {
      const { useSocialStore: social } = await load("store/social/socialStore.ts");
      await act(async () => root.render(null));
      const { setSocialConnection, receiveSocialResult } = await load("net/socialClient.ts");
      const { useGarageResidence } = await load("game/preview/useGarageResidence.ts");
      const { runtime } = await load("game/preview/liveGarageRuntime.ts");
      function Scene({ preview }) { useGarageResidence(true, preview); return null; }
      await act(async () => {
        setSocialConnection(new TestSocket());
        social.setState({ available: true, profileStatus: "ready", view: { worlds: [], profile: {
          id: "owner", active_character_id: "one", characters: [{ id: "one" }, { id: "two" }],
        } } });
      });
      sent.length = 0;
      const select = async preview => {
        await act(async () => root.render(h(Scene, { preview })));
        assert.equal(runtime.residence, "family");
        await new Promise(resolve => setTimeout(resolve, 125));
        const request = sent.shift();
        if (preview === null) return assert.equal(request, undefined);
        assert.equal(request.action, "residence_get");
        assert.equal(request.career_id, preview ?? "one");
        return request;
      };
      const show = (request, id, owned = [id]) => act(async () => receiveSocialResult({
        request_id: request.request_id, ok: true, data: {
          housing: { career_id: request.career_id, residence_id: id, owned },
        },
      }));
      const first = await select("one");
      await show(await select("two"), "imperial_beach");
      await show(first, "logan_home");
      assert.equal(runtime.residence, "imperial-beach");
      await select(null);
      await show(await select(), "logan_home", []);
      assert.equal(runtime.residence, "family");
      await show(await select("two"), null, ["imperial_beach"]);
      assert.equal(runtime.residence, "family");
      await show(await select(), "logan_home");
      assert.equal(runtime.residence, "logan");
      await act(async () => setSocialConnection(null));
      assert.equal(runtime.residence, "family");
    });
  } finally {
    await act(async () => stopRecovery?.());
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer(); await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
