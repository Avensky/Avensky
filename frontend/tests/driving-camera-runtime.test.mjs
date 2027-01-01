import test from "node:test";
import assert from "node:assert/strict";
import { act, createElement, StrictMode } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import * as THREE from "three";
import { createServer } from "vite";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Exercise the production camera owner tree. Keeping PerspectiveCamera,
// PlayerCameraControls and OrbitControls real catches camera ownership/order
// regressions that a follower-only unit test cannot observe.
test("production driving camera follows a translated and rotated vehicle across view changes", async t => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  // This fixture never loads visual assets; use the existing serve-only local
  // staging option so a packaged asset release is not a test prerequisite.
  const localPreview = process.env.AVENSKY_LOCAL_HUB_PREVIEW;
  process.env.AVENSKY_LOCAL_HUB_PREVIEW = "1";
  const previous = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let vite, renderer, seated, releaseAdjustmentWatch;
  try {
    vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
    const { default: Cameras } = await vite.ssrLoadModule("/src/effects/Cameras.tsx");
    const { useNetworkStore: network } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const { useGameStore: game } = await vite.ssrLoadModule("/src/store/presentation/gameStore.ts");
    const { useUIStore: ui } = await vite.ssrLoadModule("/src/store/menus/uiStore.ts");
    const { useDebugViewStore: debug } = await vite.ssrLoadModule("/src/store/presentation/debugViewStore.ts");
    const { useWorldStore: world } = await vite.ssrLoadModule("/src/store/world/worldStore.ts");
    const { useHubStore: hub } = await vite.ssrLoadModule("/src/game/hub/hubStore.ts");
    const { useVehicleEditorStore: vehicleEditor } = await vite.ssrLoadModule("/src/worldBuilder/vehicleEditor/vehicleEditorStore.ts");
    const { useSocialStore: social } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
    const { useCombatStore: combat } = await vite.ssrLoadModule("/src/combat/combatStore.ts");
    const { useVisualAlignmentStore: alignment } = await vite.ssrLoadModule("/src/store/presentation/visualAlignmentStore.ts");
    const { starterDriverCameraPreset } = await vite.ssrLoadModule("/src/utils/starterDriverCamera.ts");
    const { prepareLocalHeroSeat } = await vite.ssrLoadModule("/src/vehicles/drivers/localHeroSeat.ts");
    const { readDriverEye } = await vite.ssrLoadModule("/src/vehicles/drivers/driverEye.ts");
    const { usePreferencesStore: preferences } = await vite.ssrLoadModule("/src/store/preferences/preferencesStore.ts");
    const recovery = await vite.ssrLoadModule("/src/components/camera/recoveryCamera.ts");
    const { useCameraAdjustmentStore: cameraAdjustment, beginCameraAdjustment, changeCameraPlacement,
      setCameraAdjustmentMode, cancelCameraAdjustment, saveCameraAdjustment, watchCameraAdjustment } =
      await vite.ssrLoadModule("/src/components/camera/cameraAdjustment.ts");
    const rotation = (pitch, yaw, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ")).toArray();
    const collider = { chassis_half_extents: [.89, .35, 2.12], chassis_offset: [0, 0, 0], wheel_radius: .34, wheel_count: 4, nominal_wheel_center_y: .34 };
    let entity = { id: "driver", kind: "vehicle", room_id: 7, vehicle_id: "brz", collider,
      position: [682, 17, -924], rotation: rotation(0, 1.14), speed: 0, rpm: 900, gear: 1 };
    let snapshotTick = 10;
    const sourceTranslation = [.12, -.855, -.04];
    network.setState({ connected: true, playerId: entity.id, room_id: 7, snapshot: { tick: snapshotTick, entities: [entity] } });
    game.setState({ camera: "DEFAULT", editor: false });
    ui.setState({ screen: "sandbox", overlay: null });
    debug.setState({ interpolationEnabled: false });
    world.setState({ map: null }); hub.setState({ actors: {} });
    vehicleEditor.setState({ cameras: {}, view: "chase", replay: 0 }); social.setState({ view: null });
    alignment.setState({ reports: { driver: { model: "brz", offset: sourceTranslation } } });

    const canvas = document.querySelector("canvas");
    extend(THREE); renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store, now = 1;
    // Drei's real touch orbit uses the canvas dimensions and pointer capture.
    // JSDOM has neither layout nor capture, so supply their browser contracts.
    const capturedPointers = new Set();
    Object.defineProperties(canvas, {
      clientWidth: { configurable: true, get: () => store?.getState().size.width ?? 844 },
      clientHeight: { configurable: true, get: () => store?.getState().size.height ?? 390 },
    });
    canvas.setPointerCapture = id => capturedPointers.add(id);
    canvas.releasePointerCapture = id => capturedPointers.delete(id);
    canvas.hasPointerCapture = id => capturedPointers.has(id);
    await act(async () => { store = renderer.render(createElement(StrictMode, null, createElement(Cameras))); });
    const frames = async (count = 1) => act(async () => {
      for (let i = 0; i < count; i++) {
        store.getState().advance(now += 1 / 60, false);
        store.getState().scene.updateMatrixWorld(true);
      }
    });
    const localEye = () => store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position))
      .applyQuaternion(new THREE.Quaternion().fromArray(entity.rotation).invert());
    const localLook = () => store.getState().camera.getWorldDirection(new THREE.Vector3())
      .applyQuaternion(new THREE.Quaternion().fromArray(entity.rotation).invert());
    const report = label => t.diagnostic(`${label}: ${JSON.stringify({ camera: store.getState().camera.position.toArray(), local: localEye().toArray(), cameraId: store.getState().camera.uuid })}`);
    const close = (actual, expected, label, tolerance = 1e-5) => assert(actual.distanceTo(new THREE.Vector3().fromArray(expected)) < tolerance,
      `${label}: actual ${actual.toArray()} expected ${expected}`);
    const move = async changes => {
      entity = { ...entity, ...changes };
      await act(async () => network.setState({ snapshot: { tick: ++snapshotTick, entities: [entity] } }));
      await frames();
    };
    const firstSceneAfterSpawn = async changes => {
      const gl = store.getState().gl, originalRender = gl.render;
      const wreckOrbit = store.getState().controls, sceneDraws = [];
      gl.render = (scene, camera) => {
        if (scene === store.getState().scene) sceneDraws.push({ camera, eye: localEye(), controls: store.getState().controls });
        originalRender.call(gl, scene, camera);
      };
      try {
        // Force the first automatic Three render in the same turn as a real
        // snapshot. Awaiting act() between the two would hide a stale owner.
        await act(async () => {
          entity = { ...entity, ...changes };
          network.getState().setSnapshot({ tick: ++snapshotTick, entities: [entity] });
          store.getState().advance(now += 1 / 60, false);
        });
      } finally { gl.render = originalRender; }
      assert.equal(sceneDraws.length, 1, "the first restored scene is automatically submitted exactly once");
      assert.notEqual(sceneDraws[0].controls, wreckOrbit, "the old recovery orbit relinquishes the first draw");
      return sceneDraws[0];
    };
    const pointer = (type, clientX, clientY) => {
      const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX, clientY });
      Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: "touch" } });
      canvas.dispatchEvent(event);
    };
    await frames(); report("default initial");
    close(localEye(), [0, 2.25, -5.6], "chase starts at the translated, rotated car");
    await t.test("parking chase clears a rotated garage immediately and restores once the opening is clear", async () => {
      const { registerGarageShell } = await vite.ssrLoadModule("/src/utils/garageChase.ts");
      const scene = store.getState().scene;
      const garage = new THREE.Group();
      garage.position.fromArray(entity.position);
      garage.quaternion.fromArray(entity.rotation);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(8, 6, .2), new THREE.MeshBasicMaterial());
      wall.name = "Back_wall";
      wall.position.set(0, 1, -3.5);
      garage.add(wall);
      scene.add(garage);
      const release = registerGarageShell(garage);
      try {
        await frames();
        const stopped = localEye().z;
        assert(stopped > -3.35 && stopped < -2.9, "eye stays on the vehicle side of the wall");
        wall.visible = false;
        await frames();
        assert(localEye().z < stopped && localEye().z > -5.6, "return is eased");
        await frames(90);
        close(localEye(), [0, 2.25, -5.6], "unobstructed chase recovers its factory offset");

        wall.visible = true;
        wall.position.z = -2.6;
        await frames();
        assert(localEye().z > -2.5, "a closer obstruction wins before the very next draw");
      } finally {
        release();
        scene.remove(garage);
        wall.geometry.dispose();
        wall.material.dispose();
      }
      await frames();
      close(localEye(), [0, 2.25, -5.6], "unloaded rooms do not hold the camera");
    });
    const fallback = starterDriverCameraPreset("FIRST_PERSON", "brz");
    let eye = fallback.offset.map((value, index) => value + sourceTranslation[index]);
    const pitch = 15 * Math.PI / 180, yaw = 0;
    const forward = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    await act(async () => game.setState({ camera: "FIRST_PERSON" }));
    await frames(); report("first-person switch first frame");
    await t.test("entering first person places the eye in the cabin on its first frame", () => {
      close(localEye(), eye, "first-person switch must not glide through the chassis");
      close(localLook(), forward, "first-person view retains the straight-ahead aim and downward pitch");
    });
    await t.test("the selected rig's measured eye replaces the fallback and stays still throughout real steering poses", async () => {
      const { scene: hero } = await new GLTFLoader().parseAsync(await readFile('tests/fixtures/villager-male-rig.json', 'utf8'), '');
      hero.name = 'garage-villager-male';
      const sourceFrame = new THREE.Group(); sourceFrame.add(hero);
      seated = prepareLocalHeroSeat(hero, 'brz', undefined, entity.id);
      assert(seated?.eye, 'actual seated rig publishes its calibrated eye');
      eye = seated.eye.map((value, index) => value + sourceTranslation[index]);
      assert(Math.abs(seated.eye[0] - .36) < .00001, 'camera is in the actual left-side driver, not centered in the car');
      assert(Math.abs(seated.eye[1] - fallback.offset[1]) > .02, 'the selected taller rig is actually used');
      for (const steer of [0, .25, .5, 1, -.5, -1, 0]) {
        seated.update(true, steer);
        await frames();
        close(localEye(), eye, `the seated head is stable through ${steer} steering`);
        close(localLook(), forward, 'arm motion does not change the view direction');
      }
    });
    await frames(180); report("first-person settled");
    close(localEye(), eye, "first-person source-model eye resolves into chassis space");
    await move({ position: [729, 31, -860], rotation: rotation(.17, 2.2, .04), speed: 28 });
    report("first-person moving/turning/elevated");
    close(localEye(), eye, "first-person remains car-relative when vehicle translates, pitches and turns");
    close(localLook(), forward, "first-person orientation follows the turning and pitching chassis");
    await act(async () => game.setState({ camera: "BIRDS_EYE" }));
    await frames(); report("bird switch first frame");
    await t.test("bird view selects its world-aligned anchor immediately", () => {
      close(store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position)), [0, 36, -.01], "bird view must not rotate the old cabin offset into world space");
    });
    await frames(180); report("bird settled");
    close(store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position)), [0, 36, -.01], "bird eye is world aligned", 1e-4);
    await act(async () => game.setState({ camera: "FIRST_PERSON" }));
    await frames(180); report("first-person after bird");
    close(localEye(), eye, "first-person recovers after bird view");
    await act(async () => ui.setState({ overlay: "pause" }));
    await move({ position: [760, 35, -819], rotation: rotation(.14, 2.45, -.02) });
    report("first-person with pause overlay after vehicle motion");
    await t.test("an open overlay cannot detach the displayed eye from a moving vehicle", () => {
      close(localEye(), eye, "camera attachment continues while an overlay owns input");
    });
    const overlayDirection = store.getState().camera.getWorldDirection(new THREE.Vector3());
    await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 360, 200); });
    await frames(30);
    await t.test("following behind a menu does not allow menu gestures to turn the camera", () => {
      assert(overlayDirection.angleTo(store.getState().camera.getWorldDirection(new THREE.Vector3())) < 1e-5);
    });
    await act(async () => pointer("pointerup", 360, 200));
    await act(async () => ui.setState({ overlay: null }));
    await frames(); report("first-person after closing overlay");
    close(localEye(), eye, "first-person reattaches on overlay close");

    const beforeLook = store.getState().camera.getWorldDirection(new THREE.Vector3());
    await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 360, 200); });
    await frames(60); report("first-person looking sideways");
    await t.test("first-person look changes direction around a fixed driver eye", () => {
      assert(beforeLook.angleTo(store.getState().camera.getWorldDirection(new THREE.Vector3())) > .15, "real canvas look gesture must turn the view");
      close(localEye(), eye, "look-around must not orbit the eye around chassis origin");
    });
    await act(async () => pointer("pointerup", 360, 200));
    await frames(180);

    await t.test("a real disconnect cannot keep bare-canvas look input against the retained vehicle snapshot", async () => {
      await act(async () => network.setState({ connected: false })); await frames(180);
      const direction = store.getState().camera.getWorldDirection(new THREE.Vector3());
      await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 360, 210); pointer("pointerup", 360, 210); });
      await frames(30);
      assert(direction.angleTo(store.getState().camera.getWorldDirection(new THREE.Vector3())) < 1e-5,
        "offline retained scene is visible without retaining camera gesture ownership");
      await act(async () => network.setState({ connected: true }));
      // The shared physics timeline deliberately rejects the pre-disconnect
      // snapshot until a fresh connected packet arrives.
      await move({});
      close(localEye(), eye, "reconnection keeps the active seat without replaying the rejected drag");
    });

    const ordinaryFov = preferences.getState().fov;
    const draftEye = [eye[0] + .04, eye[1] + .08, eye[2] - .05];
    const draftDirection = profile => new THREE.Vector3(
      Math.sin(THREE.MathUtils.degToRad(profile.yaw)) * Math.cos(THREE.MathUtils.degToRad(profile.pitch)),
      Math.sin(THREE.MathUtils.degToRad(profile.pitch)),
      Math.cos(THREE.MathUtils.degToRad(profile.yaw)) * Math.cos(THREE.MathUtils.degToRad(profile.pitch)));
    const assertDraftCamera = label => {
      const draft = cameraAdjustment.getState().session.draft, camera = store.getState().camera;
      close(localEye(), [draft.x, draft.y, draft.z], `${label}: body-local eye is translated exactly once`);
      close(localLook(), draftDirection(draft).toArray(), `${label}: draft yaw and pitch are the actual view`);
      const expected = new THREE.PerspectiveCamera();
      expected.position.copy(camera.position);
      expected.lookAt(camera.position.clone().add(draftDirection(draft).applyQuaternion(new THREE.Quaternion().fromArray(entity.rotation))));
      expected.rotateZ(THREE.MathUtils.degToRad(draft.roll));
      assert(camera.quaternion.angleTo(expected.quaternion) < 1e-6, `${label}: roll is applied once after aiming`);
      assert.equal(camera.fov, draft.fov, `${label}: the real PerspectiveCamera uses the draft FOV`);
      assert.equal(camera.near, .05);
      assert.equal(camera.view?.enabled, true, `${label}: the real lens has the requested off-axis framing`);
      const ahead = camera.position.clone().addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 4).project(camera);
      assert(Math.abs(ahead.x + 2 * draft.frameX / 100) < 1e-8);
      assert(Math.abs(ahead.y - 2 * draft.frameY / 100) < 1e-8);
      assert(camera.projectionMatrix.elements.every(Number.isFinite));
    };
    await t.test("camera adjustment uses the measured body-local eye and applies real roll, FOV and framing across resize", async () => {
      await act(async () => {
        game.setState({ camera: "DEFAULT" });
        ui.setState({ overlay: "cockpit", cockpitTab: "camera" });
        assert(beginCameraAdjustment());
        releaseAdjustmentWatch = watchCameraAdjustment();
        const factory = cameraAdjustment.getState().session.factory;
        close(new THREE.Vector3(factory.x, factory.y, factory.z), eye, "factory snapshots the selected rig and source alignment once");
        changeCameraPlacement({ x: draftEye[0], y: draftEye[1], z: draftEye[2], yaw: -6, pitch: -8,
          roll: 12, fov: 88, frameX: 23.5, frameY: 7.8 });
      });
      await frames();
      assertDraftCamera("first draft frame");
      assert.deepEqual(vehicleEditor.getState().cameras, {}, "preview does not write a saved vehicle profile");
      for (const [width, height] of [[390, 844], [1024, 576], [844, 390]]) {
        await act(async () => store.getState().setSize(width, height, 0, 0));
        await frames();
        const camera = store.getState().camera;
        assert(Math.abs(camera.aspect - width / height) < 1e-12, "Drei resize uses the new viewport aspect");
        assert.equal(camera.view.fullWidth, camera.aspect, "framing does not reinstate the old viewport after rotation");
        assertDraftCamera(`resized ${width}x${height}`);
      }
    });
    await t.test("bare-canvas dragging edits persistent aim while the camera panel owns the overlay", async () => {
      const before = { ...cameraAdjustment.getState().session.draft };
      await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 300, 200); pointer("pointerup", 300, 200); });
      await frames();
      const edited = { ...cameraAdjustment.getState().session.draft };
      assert.notEqual(edited.yaw, before.yaw, "the real canvas gesture reaches draft yaw");
      assert.notEqual(edited.pitch, before.pitch, "the real canvas gesture reaches draft pitch");
      close(localEye(), draftEye, "aim edits stay at the selected seat");
      assertDraftCamera("after drag");
      await frames(180);
      assert.deepEqual(cameraAdjustment.getState().session.draft, edited, "draft aim remains after release instead of springing back");
      assertDraftCamera("settled draft aim");
      assert.deepEqual(vehicleEditor.getState().cameras, {});
    });
    await t.test("orbit clears the seated projection, restores exterior head mode and shows the exact draft eye marker", async () => {
      await act(async () => setCameraAdjustmentMode("orbit"));
      await frames();
      assert.equal(game.getState().camera, "DEFAULT", "the production head mask receives exterior mode");
      const camera = store.getState().camera;
      assert(!camera.view?.enabled, "the inspector does not inherit the off-axis cockpit lens");
      assert.equal(camera.fov, ordinaryFov, "the inspector uses the ordinary PerspectiveCamera FOV");
      assert(camera.position.distanceTo(new THREE.Vector3().fromArray(entity.position)) > 3);
      const marker = store.getState().scene.getObjectByName("driver-eye-marker");
      assert(marker?.visible, "the real vehicle camera rig draws its eye marker");
      close(marker.getWorldPosition(new THREE.Vector3()).sub(new THREE.Vector3().fromArray(entity.position))
        .applyQuaternion(new THREE.Quaternion().fromArray(entity.rotation).invert()), draftEye, "orbit marker uses the same body-local draft eye");
      const before = camera.getWorldDirection(new THREE.Vector3());
      await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 300, 200); pointer("pointerup", 300, 200); });
      await frames(30);
      assert(before.angleTo(camera.getWorldDirection(new THREE.Vector3())) > .1, "the real Drei orbit responds to a bare-canvas touch drag");
      assert(camera.position.toArray().every(Number.isFinite));
      await act(async () => setCameraAdjustmentMode("seat"));
      await frames();
      assert.equal(game.getState().camera, "FIRST_PERSON", "returning to Seat restores first-person head masking");
      assert.equal(store.getState().scene.getObjectByName("driver-eye-marker"), undefined);
      assertDraftCamera("first frame back in Seat");
    });
    await t.test("Cancel restores chase and its ordinary lens without persisting the draft", async () => {
      await act(async () => cancelCameraAdjustment());
      await frames();
      assert.equal(cameraAdjustment.getState().session, null);
      assert.equal(game.getState().camera, "DEFAULT");
      assert.deepEqual(vehicleEditor.getState().cameras, {});
      close(localEye(), [0, 2.25, -5.6], "Cancel returns to the previous chase owner on its first frame");
      assert(!store.getState().camera.view?.enabled, "Cancel clears the same real lens before chase renders");
      assert.equal(store.getState().camera.fov, ordinaryFov);
    });
    await t.test("Save retains the framed first-person profile but chase never inherits its framing, roll or FOV", async () => {
      let saved;
      await act(async () => {
        assert(beginCameraAdjustment());
        changeCameraPlacement({ x: draftEye[0], y: draftEye[1], z: draftEye[2], yaw: -9, pitch: -7,
          roll: -6, fov: 85, frameX: 18, frameY: 9 });
        saved = { ...cameraAdjustment.getState().session.draft };
      });
      await frames(); assertDraftCamera("before Save");
      await act(async () => assert(saveCameraAdjustment()));
      await frames();
      assert.equal(cameraAdjustment.getState().session, null);
      assert.deepEqual(vehicleEditor.getState().cameras.brz, saved);
      assert.equal(game.getState().camera, "FIRST_PERSON");
      close(localEye(), draftEye, "saved body-local eye survives the draft-owner handoff");
      assert.equal(store.getState().camera.fov, 85);
      assert.equal(store.getState().camera.view?.enabled, true);
      await act(async () => game.setState({ camera: "DEFAULT" }));
      await frames();
      const camera = store.getState().camera;
      close(localEye(), [0, 2.25, -5.6], "chase owns its original vehicle-local offset");
      assert(!camera.view?.enabled, "the saved first-person frame shift is removed in chase");
      assert.equal(camera.fov, ordinaryFov, "chase restores the preferred FOV");
      const expected = new THREE.PerspectiveCamera(); expected.position.copy(camera.position);
      expected.lookAt(new THREE.Vector3(0, 1.05, 5.8).applyQuaternion(new THREE.Quaternion().fromArray(entity.rotation))
        .add(new THREE.Vector3().fromArray(entity.position)));
      assert(camera.quaternion.angleTo(expected.quaternion) < 1e-6, "chase has no residual saved roll");
    });
    await t.test("defeat retains the camera instance, releases seat framing, and permits real touch and controller orbit until confirmed recovery", async () => {
      await act(async () => { ui.setState({ overlay: null }); game.setState({ camera: "FIRST_PERSON" }); }); await frames();
      const cameraId = store.getState().camera.uuid;
      const savedProfile = { ...vehicleEditor.getState().cameras.brz };
      await move({ health: { defeated: true, hp: 0, respawn_remaining_s: 12 } });
      assert.equal(game.getState().camera, "DEFAULT");
      assert.equal(recovery.useRecoveryCameraStore.getState().session.previousView, "FIRST_PERSON");
      assert.equal(store.getState().camera.uuid, cameraId, "recovery reuses the same perspective camera");
      assert(!store.getState().camera.view?.enabled, "the cabin's off-axis lens is cleared");
      assert(store.getState().camera.position.distanceTo(new THREE.Vector3().fromArray(entity.position)) > 4);
      const beforeDrag = store.getState().camera.position.clone();
      await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 360, 210); });
      await frames(30); await act(async () => pointer("pointerup", 360, 210)); await frames(60);
      assert(beforeDrag.distanceTo(store.getState().camera.position) > 1, "real Drei touch orbit moves the eye around the wreck");

      await act(async () => ui.setState({ overlay: "pause" })); await frames();
      const pausedOffset = store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position));
      await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 360, 200); pointer("pointerup", 360, 200); });
      await move({ position: entity.position.map(value => value + 5) }); await frames(30);
      close(store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position)), pausedOffset.toArray(),
        "a menu blocks gestures while the same orbit attachment follows a moving wreck");
      await act(async () => ui.setState({ overlay: null })); await frames();
      const beforeStick = store.getState().camera.position.clone();
      recovery.setRecoveryOrbitInput(.8, -.2, .5); await frames(30);
      recovery.releaseRecoveryOrbitInput(); await frames(60);
      assert(beforeStick.distanceTo(store.getState().camera.position) > 1, "controller intent changes the actual orbit camera");
      await move({ health: { defeated: true, hp: 0, respawn_remaining_s: 0 } });
      assert.equal(game.getState().camera, "DEFAULT"); assert(recovery.useRecoveryCameraStore.getState().session);
      await act(async () => recovery.recenterRecoveryCamera()); await frames();
      const firstScene = await firstSceneAfterSpawn({ position: [810, 6, -790], rotation: rotation(0, 1.2), health: { defeated: false, hp: 100 } });
      assert.equal(firstScene.camera.uuid, cameraId);
      close(firstScene.eye, draftEye, "first automatically submitted post-spawn frame uses the saved seat");
      assert.equal(recovery.useRecoveryCameraStore.getState().session, null);
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(store.getState().camera.uuid, cameraId);
      close(localEye(), draftEye, "confirmed recovery restores the saved seat on its first frame");
      assert.equal(store.getState().camera.view?.enabled, true);
      assert.equal(store.getState().camera.fov, savedProfile.fov);
      assert.deepEqual(vehicleEditor.getState().cameras.brz, savedProfile, "orbit never edits the persistent seat profile");
    });
    await t.test("missing local entity and health packets preserve the recovery orbit controller, camera and chosen view", async () => {
      await move({ health: { defeated: true, hp: 0, respawn_remaining_s: 8 } });
      await act(async () => { pointer("pointerdown", 250, 185); pointer("pointermove", 350, 215); pointer("pointerup", 350, 215); });
      await frames(360);
      const camera = store.getState().camera, controls = store.getState().controls;
      const session = recovery.useRecoveryCameraStore.getState().session;
      const position = camera.position.clone(), quaternion = camera.quaternion.clone(), target = controls.target.clone();
      assert.equal(session.previousView, "FIRST_PERSON");
      for (const entities of [[], [{ ...entity, health: undefined }]]) {
        await act(async () => network.setState({ snapshot: { tick: ++snapshotTick, entities } }));
        await frames(30);
        assert.equal(recovery.useRecoveryCameraStore.getState().session, session, "an incomplete packet is still the same recovery");
        assert.equal(store.getState().camera, camera);
        assert.equal(store.getState().controls, controls, "a packet gap does not replace the orbit owner");
        assert.equal(controls.enabled, false, "missing authoritative health suspends gestures");
        close(camera.position, position.toArray(), "the chosen exterior eye stays in place during a packet gap");
        close(controls.target, target.toArray(), "the orbit target does not reset to the origin");
        assert(camera.quaternion.angleTo(quaternion) < 1e-5, "the chosen look direction remains unchanged");
        assert.equal(game.getState().camera, "DEFAULT");
        await move({}); await frames(30);
        assert.equal(store.getState().controls, controls, "the same wreck resumes the same orbit controller");
        assert.equal(controls.enabled, true);
        close(camera.position, position.toArray(), "resuming the wreck does not recenter the chosen orbit");
      }
      await move({ health: { defeated: false, hp: 100 } });
      assert.equal(recovery.useRecoveryCameraStore.getState().session, null);
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(store.getState().camera, camera);
      close(localEye(), draftEye, "confirmed recovery still restores the saved driver eye");
    });
    releaseAdjustmentWatch(); releaseAdjustmentWatch = undefined;
    await act(async () => {
      vehicleEditor.setState({ cameras: {} });
      ui.setState({ overlay: null });
      game.setState({ camera: "FIRST_PERSON" });
    });
    await frames();
    close(localEye(), eye, "ordinary first person resumes the live measured eye after the tool closes");

    await move({ position: [760, 2, -819], rotation: rotation(0, 2.45), speed: 20 });
    await act(async () => world.setState({ map: {
      layout: { kind: "fixed_grid", origin: [0, 0] }, cell: [512, 512], surface: { road_y: 0 },
      collider_chunks: [{ boxes: [{ kind: "road", center: [760, 10, -819], half_extents: [20, 1, 20] }] }],
    } }));
    await frames(); report("first-person beneath elevated bridge");
    await t.test("an overhead bridge does not lift a lower-level cabin camera", () => {
      close(localEye(), eye, "eye remains attached when a deck exists above its X/Z");
    });
    await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 340, 180); });
    await move({ position: [766, 3, -813], rotation: rotation(.08, 2.9) });
    await frames(30); report("first-person moving and looking beneath elevated bridge");
    await t.test("turning and look-around under a bridge retain the driver eye", () => {
      close(localEye(), eye, "head look, car motion and overhead collision compose without displacing the eye");
    });
    await act(async () => pointer("pointerup", 340, 180));

    await act(async () => {
      renderer.render(null);
      world.setState({ map: null });
      network.setState({ snapshot: null });
    });
    await act(async () => renderer.render(createElement(StrictMode, null, createElement(Cameras))));
    await frames();
    await move({ position: [-1200, 48, 1380], rotation: rotation(.12, -1.3, -.03), speed: 12 });
    report("late snapshot after first-person camera remount");
    await t.test("a late vehicle snapshot places a freshly mounted first-person camera immediately", () => {
      close(localEye(), eye, "first available pose attaches a newly mounted driving camera");
    });
    await act(async () => alignment.setState({ reports: { driver: { model: "ae86", offset: [-.04, -.81, .07] } } }));
    await t.test("1998 Supra first person and adjustment share the fitted eye and retain manual settings", async () => {
      const id = "stage-supra-1998";
      const { stagingTestVehicle } = await vite.ssrLoadModule("/src/vehicles/stagingTestVehicles.ts");
      const { driverCameraProfile } = await vite.ssrLoadModule("/src/components/camera/driverCameraProfile.ts");
      const row = stagingTestVehicle(id), scale = row.modelScale ?? 1;
      const expected = [-.266*scale, .885304*scale-row.originY, -.158*scale];
      await move({ vehicle_id: id, rotation: rotation(.04, -1.9, .02) });
      close(localEye(), expected, "archive seat follows the rigid body at installed scale");
      const snapshot = driverCameraProfile(entity, 75);
      close(new THREE.Vector3(snapshot.x, snapshot.y, snapshot.z), expected, "adjustment uses the same seat");
      const saved = vehicleEditor.getState().cameras;
      const {innerWidth, innerHeight} = window;
      const resize = async (width, height) => {
        Object.assign(window, {innerWidth: width, innerHeight: height});
        await act(async () => store.getState().setSize(width, height, 0, 0));
        await frames();
        return store.getState().camera;
      };
      try {
        await act(async () => preferences.setState({fov:55}));
        for (const [width, height] of [[390,844], [844,390], [360,800]]) {
          const camera = await resize(width, height);
          const factory = driverCameraProfile(entity, 55);
          close(localEye(), expected, "rotation must not move the seat");
          assert.equal(camera.fov, factory.fov);
          if (width < height) assert.ok(camera.fov > 55);
          else assert.equal(camera.fov, 55);
          assert.ok(!camera.view?.enabled);
        }
        const manual = {...snapshot, x: snapshot.x + .07, fov: 55, frameX: 0};
        await act(async () => vehicleEditor.setState({ cameras: {...saved, [id]: manual} }));
        await frames();
        close(localEye(), [manual.x, manual.y, manual.z], "saved seat takes precedence");
        assert.equal(store.getState().camera.fov, 55);
        assert.ok(!store.getState().camera.view?.enabled);
      } finally {
        await act(async () => {
          vehicleEditor.setState({ cameras: saved });
          preferences.setState({fov: ordinaryFov});
        });
        await resize(844, 390);
        Object.assign(window, {innerWidth, innerHeight});
      }
    });
    await move({ vehicle_id: "ae86", position: [-1180, 51, 1392], rotation: rotation(-.08, -2.1, .04) });
    report("first-person immediately after changing vehicle model");
    const ae86Eye = starterDriverCameraPreset("FIRST_PERSON", "ae86").offset.map((value, index) => value + [-.04, -.81, .07][index]);
    await t.test("changing vehicle identity selects the new driver's seat without crossing cabins", () => {
      close(localEye(), ae86Eye, "AE86 starts at its own authored eye on the first frame");
      assert.equal(readDriverEye(entity.id, 'ae86'), undefined, 'the previous BRZ actor cannot supply another vehicle eye');
    });
    seated.stop(); seated = undefined;
    await act(async () => world.setState({ map: {
      layout: { kind: "fixed_grid", origin: [0, 0] }, cell: [512, 512], surface: { road_y: 0 },
      authored_layout: { repeat: false, base: "replace", ground: false, objects: [
        { id: "water", piece: "coastal-water-visual", position: [-1160, -.2, 1420], size: [100, .2, 100], yaw: 0 },
        { id: "bed", piece: "harbor-seabed", position: [-1160, -10, 1420], size: [100, 1, 100], yaw: 0 },
      ] },
    } }));
    await move({ position: [-1160, 3, 1420], rotation: rotation(.35, -2.4, 1.6), health: { defeated: true, last_damage_kind: "impact" } });
    await t.test("a rolling sinking wreck retains its level exterior orbit through incomplete packets", async () => {
      assert.equal(game.getState().camera, "DEFAULT");
      const session = recovery.useRecoveryCameraStore.getState().session;
      const controls = store.getState().controls;
      const relative = store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position));
      assert(relative.length() > 4);
      await move({ position: [-1160, -4, 1420], rotation: rotation(.6, -2.4, 2), health: { defeated: true, last_damage_kind: "water" } });
      assert.equal(recovery.useRecoveryCameraStore.getState().session, session, "water updates the existing recovery instead of starting a new orbit");
      assert.equal(store.getState().controls, controls);
      close(store.getState().camera.position.clone().sub(new THREE.Vector3().fromArray(entity.position)), relative.toArray(),
        "orbit follows the sinking body without inheriting its roll");
      const camera = store.getState().camera, position = camera.position.clone(), quaternion = camera.quaternion.clone();
      assert(position.y < 0, "the displayed camera is below the water surface, above the seabed");
      for (const entities of [[{ ...entity, health: { defeated: true } }], [{ ...entity, health: undefined }], []]) {
        await act(async () => network.setState({ snapshot: { tick: ++snapshotTick, entities } }));
        await frames(30);
        assert.equal(recovery.useRecoveryCameraStore.getState().session, session);
        assert.equal(store.getState().controls, controls);
        assert.equal(store.getState().camera, camera);
        close(camera.position, position.toArray(), "an incomplete sinking packet cannot lift the camera to the water surface");
        assert(camera.quaternion.angleTo(quaternion) < 1e-5);
        await move({});
        close(camera.position, position.toArray(), "the returning wreck keeps the chosen underwater view");
      }
    });

    // Remembered FIRST_PERSON does not imply that the driver owns this camera:
    // inspection and scope are earlier branches in the production owner tree.
    const firstRestoredAe86 = await firstSceneAfterSpawn({ position: [-1160, 2, 1420], rotation: rotation(0, 0), health: { defeated: false } });
    close(firstRestoredAe86.eye, ae86Eye, "the first restored draw resolves the unprofiled vehicle's own seat");
    await act(async () => {
      world.setState({ map: {
        layout: { kind: "fixed_grid", origin: [0, 0] }, cell: [512, 512], surface: { road_y: 0 },
        collider_chunks: [{ boxes: [{ kind: "road", center: [-1160, 10, 1420], half_extents: [20, 1, 20] }] }],
      } });
      social.setState({ view: { alpha: { active: { mode: "editor" } } } });
      vehicleEditor.setState({ view: "driver" });
      game.setState({ editor: true });
    });
    await frames(); report("inspection owns camera with first-person remembered");
    await t.test("inspection retains its exterior floor guard when first person is remembered", () => {
      close(store.getState().camera.position, [-1154, 11.35, 1413], "inspection owns the camera and retains the non-driver terrain guard");
    });

    await act(async () => { game.setState({ editor: false }); combat.setState({ enabled: true, scope: true }); });
    await move({ vehicle_id: "tank", combat: { enabled: true, role: "assault", x: 0, y: 1.5, z: 0,
      yaw: 0, pitch: 0, hull_locked: false, cannon_shot: 0 } });
    report("tank scope owns camera with first-person remembered");
    await t.test("scope keeps its own mount and exterior guard instead of the remembered driver eye", () => {
      assert.equal(store.getState().camera.position.x, -1160);
      assert.equal(store.getState().camera.position.y, 11.35, "scope retains its existing terrain guard");
      assert(Math.abs(Math.abs(store.getState().camera.position.z - 1420) - 3.6) < 1e-5, "scope uses the cannon mount rather than the driver seat");
    });

    await act(async () => {
      combat.setState({ enabled: false, scope: false });
      world.setState({ map: null });
      game.setState({ editor: false, camera: "FIRST_PERSON" });
      vehicleEditor.setState({ view: "driver", cameras: {} });
    });
    await move({ vehicle_id: "brz", position: [800, 4, -800], rotation: rotation(0, 1.2), combat: undefined });
    const editorEye = [-.32, .4, .25];
    close(localEye(), editorEye, "an unsaved editor driver preview starts at DEFAULT_DRIVER");
    await act(async () => ui.setState({ overlay: "pause" }));
    await move({ position: [838, 11, -771], rotation: rotation(.15, 2.3, -.04) });
    report("editor driver preview retains its unsaved profile beneath pause");
    await t.test("opening pause preserves the editor rig's exact unsaved driver eye while moving", () => {
      close(localEye(), editorEye, "pause must not hand an editor preview to a different authored driver-eye default");
    });
    await t.test("the bus rider's eye and posture share one reversible timeline across view changes", async () => {
      const { busSpot } = await vite.ssrLoadModule("/src/vehicles/bus/busLayout.ts");
      const { busMotionEye } = await vite.ssrLoadModule("/src/vehicles/bus/busMotion.ts");
      const { localBusProgress } = await vite.ssrLoadModule("/src/vehicles/bus/busPassengerView.ts");
      const { stagingTestVehicle } = await vite.ssrLoadModule("/src/vehicles/stagingTestVehicles.ts");
      const { busId } = await vite.ssrLoadModule("/src/net/busSnapshot.ts");
      const parked = { ...entity, id: "rider", speed: 0, position: [1, 0, 2] };
      const progress = () => localBusProgress(store.getState().clock, parked.id, busSpot(0, true));
      const expected = () => {
        const [x, y, z] = busMotionEye(0, progress());
        return [x, y - stagingTestVehicle(busId).originY, z];
      };
      await act(async () => {
        ui.setState({ overlay: null });
        game.setState({ camera: "DEFAULT" });
        social.setState({ view: null });
        vehicleEditor.setState({ view: "chase" });
        preferences.setState({ reducedMotion: false });
      });
      const confirm = async (standing, distance) => {
        entity = { ...entity, id: "coach", vehicle_id: busId, speed: distance ? 13 : 0,
          position: [1200 + distance, 14, -506], rotation: rotation(.07, 1.4 + distance * .025, -.08),
          bus_riders: standing === undefined ? undefined : [[parked.id, 0, standing]] };
        await act(async () => network.setState({ connected: true, playerId: parked.id, room_id: 7,
          snapshot: { tick: ++snapshotTick, entities: [parked, entity] } }));
        await frames();
      };
      await confirm(false, 0);
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert.equal(progress(), 0);
      close(localEye(), expected(), "start at the window");
      await confirm(true, 10);
      assert(progress() > 0 && progress() < .04, "no cut to the aisle");
      await frames(39);
      await confirm(true, 20);
      const midway = progress();
      assert(midway > .25 && midway < .55, "repeated manifests keep progress");
      close(localEye(), expected(), "eye follows the hero on a pitched turn");
      await act(async () => { pointer("pointerdown", 240, 180); pointer("pointermove", 360, 200); });
      await confirm(false, 21);
      assert(progress() < midway && progress() > midway - .03, "reverse at the current step");
      close(localEye(), expected(), "look around from the moving eye");
      assert(Math.abs(localLook().x) > .1);
      await act(async () => { pointer("pointerup", 360, 200); game.setState({ camera: "DEFAULT" }); });
      await frames(10);
      await act(async () => game.setState({ camera: "FIRST_PERSON" }));
      await frames();
      assert(progress() > 0 && progress() < midway - .05);
      close(localEye(), expected(), "camera returns to the current step");
      await confirm(true, 33);
      await frames(120);
      assert.equal(progress(), 1);
      close(localEye(), expected(), "at the handhold");
      await act(async () => preferences.setState({ reducedMotion: true }));
      await confirm(false, 44);
      assert.equal(progress(), 0);
      close(localEye(), expected(), "reduced motion settles in one frame");
      await confirm(undefined, 0);
      assert.equal(progress(), undefined);
      assert.equal(game.getState().camera, "DEFAULT");
      await act(async () => preferences.setState({ reducedMotion: false }));
      await confirm(true, 0);
      assert.equal(progress(), 1, "a standing arrival never replays an earlier pose");
    });
  } finally {
    releaseAdjustmentWatch?.();
    seated?.stop();
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close(); dom.window.close();
    if (localPreview === undefined) delete process.env.AVENSKY_LOCAL_HUB_PREVIEW;
    else process.env.AVENSKY_LOCAL_HUB_PREVIEW = localPreview;
    for (const [name, value] of previous) value ? Object.defineProperty(globalThis, name, value) : delete globalThis[name];
  }
});

test("garage chase respects separate piers, a low lintel, camera corners and scene lifetimes", async () => {
  const { GarageChase, registerGarageShell } = await import("../src/utils/garageChase.ts");
  const scene = new THREE.Scene();
  const room = new THREE.Group();
  scene.add(room);
  const boxes = [];
  function panel(name, x, y, w, h) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, .2), new THREE.MeshBasicMaterial());
    mesh.name = name;
    mesh.position.set(x, y, -3);
    room.add(mesh);
    boxes.push(mesh);
    return mesh;
  }
  panel("Bay_piers", -2, 1, .5, 4);
  panel("Bay_piers", 2, 1, .5, 4);
  panel("Header", 0, 4, 5, 2);
  panel("Plant", 0, 1, 1, 4);
  // Below the pivot but between the chassis and the eye.
  const step = panel("Stair", -1, .4, .48, .8);
  step.position.z = -1.2;
  const release = registerGarageShell(room);
  function sample(x, height, world = scene) {
    const eye = new THREE.Vector3(x, height, -6.5);
    const target = new THREE.Vector3(x, .4, .5);
    new GarageChase().constrain(world, [x, 0, 0], eye, target, 1 / 60);
    return eye.z;
  }
  try {
    assert.ok(sample(-1, 2.8) > -1.2, "a low step must not hide the chassis below the pivot");
    assert.equal(sample(0, 2.8), -6.5, "a clear bay stays open");
    assert.ok(sample(2, 2.8) > -2.9, "pier blocks the center");
    assert.ok(sample(1.72, 2.8) > -2.9, "a near-plane corner grazes the pier");
    assert.ok(sample(0, 5.8) > -2.9, "a high boom cannot cross the lintel");
    assert.equal(sample(-2, 2.8, new THREE.Scene()), -6.5, "other canvas");
    room.visible = false;
    assert.equal(sample(-2, 2.8), -6.5, "hidden parent");
    room.visible = true;
  } finally {
    release();
    for (const mesh of boxes) { mesh.geometry.dispose(); mesh.material.dispose(); }
  }
  assert.equal(sample(2, 2.8), -6.5, "unmount releases even a still-attached root");
});
