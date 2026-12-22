import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const near = (actual, expected, label) => assert(Math.abs(actual - expected) < 1e-9,
  `${label}: ${actual} != ${expected}`);
const eyeOf = profile => [profile.x, profile.y, profile.z];

test("camera adjustment owns an unsaved, identity-scoped draft using the live seated eye", async t => {
  const dom = new JSDOM("", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let vite, stopWatch;
  const eyes = [];
  try {
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const api = await load("components/camera/cameraAdjustment.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts");
    const { useVehicleEditorStore: editor } = await load("worldBuilder/vehicleEditor/vehicleEditorStore.ts");
    const { useVisualAlignmentStore: alignment } = await load("store/presentation/visualAlignmentStore.ts");
    const { publishDriverEye } = await load("vehicles/drivers/driverEye.ts");
    const session = () => api.useCameraAdjustmentStore.getState().session;
    const stored = () => localStorage.getItem("avenlab-vehicle-editor-v1");
    const otherCamera = { x: -.4, y: .7, z: .1, yaw: 3, pitch: -5, fov: 65, duration: 3 };
    const oldBrz = { x: .66, y: .48, z: -.22, yaw: -7, pitch: -12, fov: 79, duration: 5 };
    let entity;
    const setEntity = patch => {
      entity = { ...entity, ...patch };
      network.setState({ snapshot: { tick: network.getState().tick + 1, entities: [entity] } });
    };
    const begin = () => {
      assert.equal(api.beginCameraAdjustment(), true);
      assert(session()); assert.equal(game.getState().camera, "FIRST_PERSON");
    };
    t.beforeEach(() => {
      stopWatch?.(); stopWatch = undefined;
      while (eyes.length) eyes.pop()();
      api.useCameraAdjustmentStore.setState({ session: null });
      entity = { id: "driver", kind: "vehicle", room_id: 7, vehicle_id: "brz", team: "blue",
        position: [682, 17, -924], rotation: [0, Math.sin(.4), 0, Math.cos(.4)],
        speed: 0, rpm: 900, gear: 1, health: { hp: 500, max_hp: 500, defeated: false },
        collider: { chassis_half_extents: [.89, .35, 2.12], chassis_offset: [0, 0, 0],
          wheel_radius: .34, wheel_count: 4, nominal_wheel_center_y: .34 } };
      network.setState({ playerId: entity.id, room_id: 7, connected: true, tick: 1,
        snapshot: { tick: 1, entities: [entity] } });
      game.setState({ camera: "BIRDS_EYE", editor: false });
      ui.setState({ screen: "sandbox", overlay: "cockpit", cockpitTab: "camera", isModeLoading: false });
      social.setState({ view: { profile: { id: "account-a", active_character_id: "career-a" } } });
      hub.setState({ world: 7, actors: {} });
      prefs.setState({ fov: 77 });
      alignment.setState({ reports: { driver: { model: "brz", offset: [.12, -.855, -.04] } } });
      eyes.push(publishDriverEye("driver", "brz", [.36, 1.25, -.08]));
      editor.setState({ cameras: { supra: { ...otherCamera } }, presets: {}, view: "chase", replay: 0 });
    });

    await t.test("the source-model eye becomes a rigid-body-local draft exactly once", () => {
      const before = stored(); begin();
      const first = session();
      [.48, .395, -.12].forEach((value, i) => near(eyeOf(first.draft)[i], value, "body-local seated eye"));
      assert.equal(first.draft.fov, 77);
      assert.deepEqual(eyeOf(first.factory), eyeOf(first.draft));
      assert.equal(first.previousView, "BIRDS_EYE");
      assert.equal(stored(), before, "opening the tool does not save a camera");
      eyes.push(publishDriverEye("driver", "brz", [.36, 1.5, .08]));
      alignment.setState({ reports: { driver: { model: "brz", offset: [.2, -.4, .1] } } });
      begin();
      assert.equal(session(), first, "re-entering an active adjustment preserves its draft and starting view");
      api.resetCameraAdjustment();
      [.56, 1.1, .18].forEach((value, i) => near(eyeOf(session().draft)[i], value, "explicit reset measures the current seat"));
      assert.equal(stored(), before);
    });

    await t.test("Save commits only this vehicle; drafts never enter persisted storage", () => {
      const before = stored(), unrelated = editor.getState().cameras.supra;
      begin(); api.changeCameraPlacement({ x: .7, fov: 91, frameX: 16, roll: 2 });
      assert.equal(stored(), before);
      assert.equal(editor.getState().cameras.brz, undefined);
      const draft = { ...session().draft };
      assert.equal(api.saveCameraAdjustment(), true);
      assert.deepEqual(editor.getState().cameras.brz, draft);
      assert.equal(editor.getState().cameras.supra, unrelated);
      assert.deepEqual(JSON.parse(stored()).state.cameras, { supra: otherCamera, brz: draft });
      assert.equal(session(), null);
      assert.equal(game.getState().camera, "FIRST_PERSON");
    });

    await t.test("old saved profiles bypass source translation and Cancel restores the previous view", () => {
      editor.getState().setCamera("brz", { ...oldBrz });
      const before = stored(); begin();
      assert.deepEqual(session().draft, { ...oldBrz, roll: 0, frameX: 0, frameY: 0 });
      api.changeCameraPlacement({ x: .9, yaw: 32, frameX: 10 });
      api.cancelCameraAdjustment();
      assert.equal(session(), null);
      assert.equal(game.getState().camera, "BIRDS_EYE");
      assert.equal(stored(), before);
      assert.deepEqual(editor.getState().cameras.brz, oldBrz);
      begin();
      assert.deepEqual(eyeOf(session().draft), eyeOf(oldBrz), "a saved body-local camera never gets a second model offset");
      api.changeCameraPlacement({ fov: 80 });
      api.saveCameraAdjustment();
      assert.deepEqual(eyeOf(editor.getState().cameras.brz), eyeOf(oldBrz));
    });

    await t.test("Reset is reversible until Save, and only removes the current vehicle override", () => {
      editor.getState().setCamera("brz", { ...oldBrz });
      const before = stored(); begin();
      api.resetCameraAdjustment();
      assert.equal(session().reset, true);
      assert.deepEqual(session().draft, session().factory);
      assert.equal(stored(), before, "Reset previews the factory camera without deleting its saved override");
      api.cancelCameraAdjustment(); assert.equal(stored(), before);
      begin(); api.resetCameraAdjustment();
      assert.equal(api.saveCameraAdjustment(), true);
      assert.deepEqual(editor.getState().cameras, { supra: otherCamera });
      assert.equal(game.getState().camera, "FIRST_PERSON");
    });

    await t.test("editing after Reset saves the new draft instead of discarding it as a factory reset", () => {
      editor.getState().setCamera("brz", { ...oldBrz });
      begin(); api.resetCameraAdjustment(); api.changeCameraPlacement({ fov: 90 });
      assert.equal(session().reset, false);
      const draft = { ...session().draft };
      assert.equal(api.saveCameraAdjustment(), true);
      assert.deepEqual(editor.getState().cameras.brz, draft);
      assert.equal(editor.getState().cameras.brz.fov, 90);
    });

    await t.test("touch framing preserves the calibrated eye and approach time", () => {
      const before = stored(); begin();
      api.changeCameraPlacement({ x: .67, y: .51, z: -.28, duration: 6, fov: 65 });
      const eye = eyeOf(session().draft);
      api.applyTouchCameraPreset();
      assert.deepEqual(eyeOf(session().draft), eye, "the touch preset must not undo the user's seat calibration");
      assert.equal(session().draft.duration, 6);
      assert(session().draft.frameX > 0 && session().draft.frameY > 0);
      assert.notEqual(session().draft.fov, 65);
      assert.equal(stored(), before);
    });

    await t.test("the live wheel follows draft, cancel and per-car saves without moving the eye", async () => {
      const { resolveBrzWheelLift, driverCabinProfile } = await load("vehicles/cockpit/brzWheelPosition.ts");
      const height = () => resolveBrzWheelLift("driver", .988);
      const baseline = height();
      begin();
      const eye = eyeOf(session().draft);
      api.changeCameraPlacement({ wheelHeight: 7 });
      near(height(), baseline + .007, "raise the steering wheel and both hands");
      assert.deepEqual(eyeOf(session().draft), eye);
      api.cancelCameraAdjustment();
      near(height(), baseline, "cancel restores the fitted wheel");
      begin();
      api.changeCameraPlacement({ wheelHeight: -9, wheelTilt: 12, centerMirrorYaw: -7, leftMirrorPitch: 8, rightMirrorYaw: 18 });
      assert(api.saveCameraAdjustment());
      near(height(), baseline - .009, "saved trim follows the local car");
      const trim=driverCabinProfile("driver");
      assert.deepEqual([trim.wheelTilt,trim.centerMirrorYaw,trim.leftMirrorPitch,trim.rightMirrorYaw],[7,-7,8,15]);
      assert.equal(driverCabinProfile("other"),undefined);
      assert.equal(resolveBrzWheelLift("other", .988), 0);
      begin(); api.resetCameraAdjustment(); assert(api.saveCameraAdjustment());
      near(height(), baseline, "factory reset drops trim");
    });

    await t.test("orbit/seat switches share the gameplay camera and orbit drags cannot edit seat aim", () => {
      const before = stored(); begin(); stopWatch = api.watchCameraAdjustment();
      const aim = { yaw: session().draft.yaw, pitch: session().draft.pitch };
      api.setCameraAdjustmentMode("orbit");
      assert.equal(session().mode, "orbit"); assert.equal(game.getState().camera, "DEFAULT");
      api.adjustCameraLook(20, 10);
      assert.equal(session().draft.yaw, aim.yaw); assert.equal(session().draft.pitch, aim.pitch);
      api.setCameraAdjustmentMode("seat");
      assert.equal(session().mode, "seat"); assert.equal(game.getState().camera, "FIRST_PERSON");
      api.adjustCameraLook(4, -2);
      near(session().draft.yaw, aim.yaw + 4, "seat yaw follows deliberate look");
      near(session().draft.pitch, aim.pitch - 2, "seat pitch follows deliberate look");
      assert.equal(stored(), before);
      api.cancelCameraAdjustment(); assert.equal(game.getState().camera, "BIRDS_EYE");
    });

    const invalidations = [
      { label: "death", change: () => setEntity({ health: { ...entity.health, hp: 0, defeated: true } }), view: "BIRDS_EYE", overlay: null },
      { label: "disconnect", change: () => network.setState({ connected: false }), view: "FIRST_PERSON", overlay: null },
      { label: "new room", change: () => { game.setState({ camera: "DEFAULT" }); network.setState({ room_id: 9 }); }, view: "DEFAULT", overlay: null },
      { label: "different vehicle", change: () => { game.setState({ camera: "DEFAULT" }); setEntity({ vehicle_id: "supra" }); }, view: "DEFAULT", overlay: null },
      { label: "different career", change: () => { game.setState({ camera: "DEFAULT" }); social.setState({ view: { profile: { id: "account-a", active_character_id: "career-b" } } }); }, view: "DEFAULT", overlay: null },
      { label: "different account", change: () => { game.setState({ camera: "DEFAULT" }); social.setState({ view: { profile: { id: "account-b", active_character_id: "career-a" } } }); }, view: "DEFAULT", overlay: null },
      { label: "walking", change: () => hub.setState({ actors: { driver: { id: "driver", feet: [1, 0, 2], yaw: 0 } } }), view: "BIRDS_EYE", overlay: null },
      { label: "another cockpit tab", change: () => ui.setState({ cockpitTab: "wipers" }), view: "BIRDS_EYE", overlay: "cockpit", tab: "wipers" },
      { label: "another overlay", change: () => ui.setState({ overlay: "pause" }), view: "BIRDS_EYE", overlay: "pause" },
      { label: "closing the panel", change: () => ui.getState().closeOverlay(), view: "BIRDS_EYE", overlay: null },
    ];
    for (const scenario of invalidations) await t.test(`${scenario.label} discards the mounted panel's draft and cannot save`, () => {
      editor.getState().setCamera("brz", { ...oldBrz });
      const before = stored(); begin(); api.changeCameraPlacement({ x: .97, fov: 93 });
      stopWatch = api.watchCameraAdjustment();
      scenario.change();
      assert.equal(session(), null);
      assert.equal(api.saveCameraAdjustment(), false);
      assert.equal(stored(), before);
      assert.deepEqual(editor.getState().cameras, { supra: otherCamera, brz: oldBrz });
      assert.equal(game.getState().camera, scenario.view, "cancellation must not overwrite a new identity's camera");
      assert.equal(ui.getState().overlay, scenario.overlay, "a new menu keeps its own overlay");
      if (scenario.tab) assert.equal(ui.getState().cockpitTab, scenario.tab);
    });

    await t.test("Save independently rejects a death even before the mounted watcher can cancel", () => {
      const before = stored(); begin(); api.changeCameraPlacement({ fov: 99 });
      setEntity({ health: { ...entity.health, hp: 0, defeated: true } });
      assert.equal(api.saveCameraAdjustment(), false);
      assert.equal(session(), null); assert.equal(stored(), before);
    });
    await t.test("unmounting a watch releases its subscriptions and unavailable drivers cannot begin", () => {
      begin(); const stop = api.watchCameraAdjustment(); stop();
      ui.setState({ overlay: "pause" });
      assert(session(), "an unmounted observer no longer reacts to menus");
      api.cancelCameraAdjustment();
      for (const vehicle of ["tank", "hawaii-rescue", "louisiana"]) {
        setEntity({ vehicle_id: vehicle }); assert.equal(api.beginCameraAdjustment(), false);
      }
      setEntity({ vehicle_id: "brz", health: { ...entity.health, defeated: true } });
      assert.equal(api.beginCameraAdjustment(), false);
      assert.equal(session(), null);
    });
  } finally {
    stopWatch?.(); while (eyes.length) eyes.pop()();
    await vite?.close(); dom.window.close();
    for (const [name, value] of previous) {
      if (value) Object.defineProperty(globalThis, name, value); else delete globalThis[name];
    }
  }
});
