import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

test("recovery camera is a temporary connected-world owner with no profile writes", async t => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost/" }), old = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement })) {
    old.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  let vite, stop;
  try {
    vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const api = await load("components/camera/recoveryCamera.ts");
    const { useNetworkStore: net } = await load("store/session/networkStore.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts");
    const { useInputStore: input } = await load("store/input/inputStore.ts");
    const { useCombatStore: combat } = await load("combat/combatStore.ts");
    const { useVehicleEditorStore: editor } = await load("worldBuilder/vehicleEditor/vehicleEditorStore.ts");
    const { canDrive } = await load("controls/inputRouting.ts");
    const adjust = await load("components/camera/cameraAdjustment.ts");
    let tick = 0;
    const car = { id: "me", room_id: 4, vehicle_id: "brz", position: [10, 2, 30], rotation: [0, 0, 0, 1],
      health: { defeated: false, hp: 100, max_hp: 100 } };
    const setCar = extra => net.setState({ snapshot: { tick: ++tick, entities: [{ ...car, ...extra }] } });
    const session = () => api.useRecoveryCameraStore.getState().session;
    const stored = () => localStorage.getItem("avenlab-vehicle-editor-v1");
    const reset = () => {
      net.setState({ connected: false }); ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
      game.setState({ camera: "FIRST_PERSON", editor: false }); hub.setState({ actors: {} }); combat.setState({ scope: false });
      social.setState({ view: { profile: { id: "account", active_character_id: "career" } } });
      net.setState({ connected: true, playerId: "me", room_id: 4 }); setCar({});
    };
    stop = api.watchRecoveryCamera(); reset();
    const profile = { x: .3, y: .4, z: -.1, yaw: -6, pitch: -8, fov: 88, duration: 4, frameX: 23.5, frameY: 7.8 };
    editor.getState().setCamera("brz", profile);
    const before = stored();
    await t.test("death releases held vehicle input and scope, retains the view, and grants orbit without driving", () => {
      input.getState().setAnalogFromSource("keyboard", { throttle: 1, steer: .8 }); combat.setState({ scope: true });
      setCar({ health: { defeated: true, hp: 0, respawn_remaining_s: 12 } });
      assert.equal(game.getState().camera, "DEFAULT"); assert.equal(session().previousView, "FIRST_PERSON");
      assert.equal(input.getState().input.throttle, 0); assert.equal(input.getState().input.steer, 0);
      assert.equal(combat.getState().scope, false); assert.equal(canDrive(), false);
      assert.equal(api.canControlRecoveryCamera(), true);
      const revision = api.useRecoveryCameraStore.getState().centerRevision;
      assert(api.recenterRecoveryCamera()); assert.equal(api.useRecoveryCameraStore.getState().centerRevision, revision + 1);
      assert.equal(stored(), before);
    });
    await t.test("zero timer and missing health/pose never invent a respawn; authoritative living state restores the exact view", () => {
      setCar({ health: { defeated: true, hp: 0, respawn_remaining_s: 0 } });
      assert(session()); assert.equal(game.getState().camera, "DEFAULT");
      setCar({ health: undefined }); assert(session()); assert.equal(api.canControlRecoveryCamera(), false);
      assert.equal(canDrive(), false, "missing health cannot return driving authority during recovery");
      net.setState({ snapshot: { tick: ++tick, entities: [] } }); assert(session());
      assert.equal(canDrive(), false, "missing entity cannot return driving authority during recovery");
      setCar({}); assert.equal(session(), null); assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(stored(), before); assert.deepEqual(editor.getState().cameras.brz, profile);
    });
    await t.test("a later confirmed water cause survives packet gaps without replacing the recovery session", () => {
      const sinking = () => api.useRecoveryCameraStore.getState().sinking;
      setCar({ health: { defeated: true, last_damage_kind: "impact" } });
      const original = session();
      assert.equal(sinking(), false);
      setCar({ health: { defeated: true, last_damage_kind: "water" } });
      assert.equal(session(), original); assert.equal(sinking(), true);
      setCar({ health: { defeated: true } }); assert.equal(sinking(), true, "an absent cause is not a confirmed cause change");
      setCar({ health: undefined }); assert.equal(sinking(), true);
      net.setState({ snapshot: { tick: ++tick, entities: [] } }); assert.equal(sinking(), true);
      assert.equal(session(), original);
      setCar({}); assert.equal(session(), null); assert.equal(sinking(), false);
      setCar({ health: { defeated: true, last_damage_kind: "impact" } });
      assert.equal(sinking(), false, "the next recovery cannot inherit the earlier water cause");
      setCar({});
    });
    await t.test("menus and loading keep the wreck owner attached while disabling gestures and recenter", () => {
      setCar({ health: { defeated: true } }); const original = session();
      for (const patch of [{ overlay: "pause" }, { overlay: null, isModeLoading: true }]) {
        ui.setState(patch); assert.equal(session(), original); assert.equal(api.canControlRecoveryCamera(), false);
        assert.equal(api.recenterRecoveryCamera(), false); api.setRecoveryOrbitInput(1, 1, 1);
        assert.deepEqual(api.recoveryOrbitIntent, { yaw: 0, pitch: 0, zoom: 0 });
      }
      ui.setState({ overlay: null, isModeLoading: false }); assert.equal(api.canControlRecoveryCamera(), true);
      api.setRecoveryOrbitInput(Infinity, -.5, 2); assert.deepEqual(api.recoveryOrbitIntent, { yaw: 0, pitch: -.5, zoom: 1 });
    });
    await t.test("StrictMode camera effect remount does not replace the saved return view with temporary Chase", () => {
      const original = session(); stop();
      assert.equal(api.canControlRecoveryCamera(), false, "an unmounted world never owns camera input");
      assert.equal(api.useRecoveryCameraStore.getState().attached, false);
      stop = api.watchRecoveryCamera();
      assert.equal(session(), original); assert.equal(session().previousView, "FIRST_PERSON");
      setCar({}); assert.equal(game.getState().camera, "FIRST_PERSON");
    });
    await t.test("an unfinished placement trial cancels before recovery remembers the normal view", () => {
      game.setState({ camera: "BIRDS_EYE" }); ui.setState({ overlay: "cockpit", cockpitTab: "camera" });
      assert(adjust.beginCameraAdjustment()); adjust.changeCameraPlacement({ x: 2 });
      setCar({ health: { defeated: true } });
      assert.equal(adjust.useCameraAdjustmentStore.getState().session, null);
      assert.equal(ui.getState().overlay, null, "death closes only the placement panel it invalidated");
      assert.equal(session().previousView, "BIRDS_EYE"); assert.equal(stored(), before);
      ui.setState({ overlay: null }); setCar({}); assert.equal(game.getState().camera, "BIRDS_EYE");
    });
    for (const [label, change] of [
      ["disconnect", () => net.setState({ connected: false })],
      ["room", () => net.setState({ room_id: 9 })],
      ["vehicle", () => setCar({ vehicle_id: "supra", health: { defeated: true } })],
      ["player", () => net.setState({ playerId: "other" })],
      ["career", () => social.setState({ view: { profile: { id: "account", active_character_id: "another" } } })],
      ["walking", () => hub.setState({ actors: { me: { id: "me" } } })],
    ]) await t.test(`${label} change discards old restoration and input ownership`, () => {
      reset(); setCar({ health: { defeated: true } }); api.setRecoveryOrbitInput(.8, .5, 1);
      change(); assert.equal(session(), null); assert.equal(api.canControlRecoveryCamera(), false);
      assert.deepEqual(api.recoveryOrbitIntent, { yaw: 0, pitch: 0, zoom: 0 });
      assert.equal(game.getState().camera, "DEFAULT", "a new identity is not assigned the old driver's view");
    });
  } finally {
    stop?.(); await vite?.close(); dom.window.close();
    for (const [name, descriptor] of old) descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name];
  }
});
