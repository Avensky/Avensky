import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";
import { PerspectiveCamera, Vector3 } from "three";

test("manual garage controls share camera and park actions without confusing brake or admission", { timeout: 60000 }, async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map(), frames = new Map();
  let serial = 0, vite, root;
  const fixture = "virtual:garage-controls-admission", moduleId = "\0" + fixture;
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: fn => { frames.set(++serial, fn); return serial; }, cancelAnimationFrame: id => frames.delete(id) })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  HTMLElement.prototype.scrollIntoView = () => {};
  window.requestIdleCallback = () => 1; window.cancelIdleCallback = () => {};
  const pad = { connected: true, index: 0, id: "garage-controls", axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const poll = () => act(async () => {
    const next = frames.entries().next().value;
    assert(next, "controller polling remains mounted"); frames.delete(next[0]); next[1](performance.now());
  });
  const press = async (index, down) => { pad.buttons[index] = { pressed: down, value: Number(down) }; await poll(); };
  const key = (code, down = true, extra = {}) => act(async () => window.dispatchEvent(new window.KeyboardEvent(down ? "keydown" : "keyup", {
    code, key: code === "Space" ? " " : code.replace("Key", ""), bubbles: true, cancelable: true, ...extra,
  })));
  const button = label => document.querySelector(`[role="button"][aria-label="${label}"]`);
  const click = label => act(async () => { assert(button(label), label); button(label).click(); });
  const pointer = (label, type, id, extras = {}) => act(async () => {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, Object.fromEntries(Object.entries({ pointerId: id, pointerType: "touch", button: 0, ...extras }).map(([key, value]) => [key, { value }])));
    button(label).dispatchEvent(event);
  });
  try {
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
      optimizeDeps: { noDiscovery: true, include: [] }, plugins: [{ name: "garage-controls-admission", enforce: "pre",
        resolveId(id) { if (id.endsWith("/driveIntoOpenWorld") || id === fixture) return moduleId; },
        load(id) { if (id === moduleId) return `
          let notify; export let count = 0;
          export const nextAttempt = () => new Promise(resolve => { notify = resolve; });
          export const driveIntoOpenWorld = (hero, valid) => new Promise((resolve, reject) => { ++count; notify({ hero, valid, resolve, reject }); });
        `; },
      }] });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { GarageDriveOverlay } = await load("game/menus/GarageDriveOverlay.tsx"), { Keyboard } = await load("controls/Keyboard.ts"),
      { GameController } = await load("controls/GameController.ts");
    const { useGarageParking: parking, readParkingInput, parkingDriveInput } = await load("game/preview/garageParkingStore.ts"),
      { useUIStore: ui } = await load("store/menus/uiStore.ts"), { useGameStore: game } = await load("store/presentation/gameStore.ts"),
      { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts"), { DEFAULT_BINDINGS } = await load("store/preferences/keyBindings.ts"),
      { useTextKeyboardStore: textKeyboard } = await load("store/text/keyboardStore.ts");
    const admission = await vite.ssrLoadModule(fixture);
    ui.setState({ screen: "main", overlay: null, isModeLoading: false });
    prefs.getState().update({ inputDevice: "keyboard", bindings: DEFAULT_BINDINGS });
    function Harness() {
      const driving = parking(state => state.driving);
      return h(Fragment, null, h(Keyboard), h(GameController), driving && h(GarageDriveOverlay));
    }
    parking.getState().start();
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Harness)));
    await poll();

    await t.test("configured keys are shown and both brake inputs leave the driver seated", async () => {
      const hints = () => document.querySelector(".garage-drive-hints").textContent;
      assert.match(hints(), /A \/ D.*W.*S.*Space \/ B/s);
      await key("KeyW"); await key("Space");
      assert.deepEqual(readParkingInput(), { throttle: 1, steer: 0, brake: 1 });
      await key("Space", false); await key("KeyB");
      assert.equal(readParkingInput().brake, 1); assert.equal(parking.getState().driving, true);
      await key("KeyB", false); await key("KeyW", false);
      const cameraButton = button("Camera: Chase"); cameraButton.focus();
      await act(async () => cameraButton.dispatchEvent(new window.KeyboardEvent("keydown", { code: "Space", key: " ", bubbles: true, cancelable: true })));
      assert.equal(readParkingInput().brake, 1); assert.equal(parking.getState().cameraView, "chase", "Space brakes even with Camera focused");
      await act(async () => cameraButton.dispatchEvent(new window.KeyboardEvent("keyup", { code: "Space", key: " ", bubbles: true, cancelable: true })));
      assert.equal(readParkingInput().brake, 0); cameraButton.blur();
      await act(async () => prefs.getState().update({ bindings: { ...DEFAULT_BINDINGS,
        forward: "Digit1", reverse: "Digit2", left: "Digit3", right: "Digit5", brake: "Digit6", handbrake: "Digit7" } }));
      assert.match(hints(), /3 \/ 5.*1.*2.*6 \/ 7/s);
      await key("Digit1"); await key("Digit6");
      assert.deepEqual(readParkingInput(), { throttle: 1, steer: 0, brake: 1 });
      await key("Digit6", false); await key("Digit1", false);
      await act(async () => prefs.getState().update({ bindings: DEFAULT_BINDINGS }));
    });
    await t.test("Clear removes garage driving help while preserving brake and Park controls", async () => {
      await key("KeyW");
      await click("Clear driving hints");
      assert.equal(document.querySelector(".garage-drive-hints"), null);
      assert(button("Park")); assert(button("Camera: Chase"));
      assert.equal(readParkingInput().throttle, 1);
      await key("Space"); assert.equal(readParkingInput().brake, 1);
      await key("Space", false); await key("KeyW", false);
      await act(async () => { parking.getState().park(); });
      await act(async () => parking.getState().start());
      assert.equal(document.querySelector(".garage-drive-hints"), null, "returning to Drive keeps the hint preference");
      await act(async () => prefs.getState().update({ drivingHints: true }));
      assert(document.querySelector(".garage-drive-hints"));
    });

    await t.test("C, F6 and clicking Camera keep held movement and never change the live-world camera", async () => {
      game.setState({ camera: "BIRDS_EYE" });
      await key("KeyW"); await key("KeyD");
      const held = readParkingInput();
      assert.equal(held.steer, 1);
      assert.equal(parkingDriveInput(1/60).steer, .025);
      assert.ok(Math.abs(parkingDriveInput(1/60).steer - .075) < 1e-6);
      await key("KeyC"); assert.equal(parking.getState().cameraView, "driver");
      await key("KeyC", true, { repeat: true }); assert.equal(parking.getState().cameraView, "driver");
      assert.deepEqual(readParkingInput(), held);
      await key("KeyC", false); await key("F6"); assert.equal(parking.getState().cameraView, "chase");
      await key("F6", false); await click("Camera: Chase"); assert.equal(parking.getState().cameraView, "driver");
      assert.deepEqual(readParkingInput(), held);
      assert.equal(game.getState().camera, "BIRDS_EYE", "garage capture cannot reach live-world camera cycling");
      await key("KeyF");
      assert.equal(parking.getState().driving, false); assert.equal(parking.getState().cameraView, "chase");
      assert.deepEqual(readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
      await key("KeyF", false); await key("KeyW", false); await key("KeyD", false);
      await act(async () => parking.getState().start());
      await key("Escape"); assert.equal(parking.getState().driving, false, "Esc remains a Park alias");
      await key("Escape", false); await act(async () => parking.getState().start());
    });

    await t.test("a phone retains controller glyphs plus separate touch brake and release ownership", async () => {
      Object.defineProperty(navigator, "userAgent", { value: "iPhone", configurable: true });
      await act(async () => prefs.getState().update({ inputDevice: "controller" }));
      assert(button("Park").querySelector('[data-controller-key="Y"]'));
      assert(button("Camera: Chase").querySelector('[data-controller-key="VIEW"]'));
      assert(button("Brake"));
      await pointer("Accelerate", "pointerdown", 1); await pointer("Brake", "pointerdown", 2);
      assert.deepEqual(readParkingInput(), { throttle: 1, steer: 0, brake: 1 });
      await pointer("Brake", "pointerup", 2);
      assert.deepEqual(readParkingInput(), { throttle: 1, steer: 0, brake: 0 });
      await pointer("Steer left", "pointerdown", 3);
      assert.deepEqual(parkingDriveInput(1/30), { throttle: 1, steer: -.05, brake: 0 });
      await pointer("Steer left", "pointercancel", 3);
      assert.equal(parkingDriveInput(1/30).steer, 0);
      await pointer("Steer right", "pointerdown", 4);
      assert.equal(parkingDriveInput(1/30).steer, .05);
      await pointer("Steer right", "pointerup", 4);
      await pointer("Accelerate", "lostpointercapture", 1);
      assert.deepEqual(readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
    });

    await t.test("controller View switches camera, B brakes, and Y parks without leaking to other menus", async () => {
      await press(7, true); pad.axes[0] = .5; await poll();
      const held = readParkingInput(); assert.equal(held.throttle, 1); assert(held.steer > 0);
      assert.deepEqual(parkingDriveInput(1/60), held);
      await press(8, true); assert.equal(parking.getState().cameraView, "driver");
      assert.deepEqual(readParkingInput(), held); await poll(); assert.equal(parking.getState().cameraView, "driver");
      await press(8, false); await press(1, true);
      assert.equal(readParkingInput().brake, 1); assert.equal(parking.getState().driving, true);
      await press(1, false); assert.equal(readParkingInput().brake, 0);
      await press(3, true); assert.equal(parking.getState().driving, false); assert.equal(parking.getState().cameraView, "chase");
      await press(3, false); await press(7, false); pad.axes[0] = 0; await poll();
      await act(async () => parking.getState().start());
    });

    await t.test("joining suppresses input, camera and Park; a rejected handoff still retries with Enter", async () => {
      await key("KeyW");
      let pending;
      const receive = admission.nextAttempt();
      await act(async () => { pending = parking.getState().depart("brz"); });
      const first = await receive;
      assert.equal(parking.getState().joining, true); assert.equal(admission.count, 1);
      for (const code of ["KeyC", "F6", "KeyF", "Escape", "Space", "KeyB", "Enter"]) await key(code);
      await click("Camera: Chase"); await click("Park");
      await press(8, true); await press(3, true); await press(7, true); await press(1, true);
      assert.equal(parking.getState().cameraView, "chase"); assert.equal(parking.getState().driving, true);
      assert.deepEqual(readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
      assert.equal(admission.count, 1);
      for (const index of [8, 3, 7, 1]) await press(index, false);
      await key("KeyW", false);
      await act(async () => { first.reject(Error("Harbor full")); await pending; });
      assert.equal(parking.getState().error, "Harbor full"); assert(button("Retry"));
      const receiveRetry = admission.nextAttempt();
      await key("Enter"); const retry = await receiveRetry;
      await key("Enter", true, { repeat: true }); assert.equal(admission.count, 2);
      await act(async () => { retry.resolve(); await Promise.resolve(); });
      await key("Enter", false);
      await act(async () => parking.getState().park());
      assert.equal(parking.getState().cameraView, "chase");
    });

    await t.test("text focus and the assisted keyboard own input without leaving a held garage pedal", async () => {
      await act(async () => parking.getState().start());
      await key("KeyW"); assert.equal(readParkingInput().throttle, 1);
      const field = document.createElement("input"); document.body.append(field); field.focus();
      assert.deepEqual(readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
      await act(async () => field.dispatchEvent(new window.KeyboardEvent("keydown", { code: "KeyC", key: "c", bubbles: true, cancelable: true })));
      await press(8, true); await press(3, true); await press(7, true);
      assert.equal(parking.getState().cameraView, "chase"); assert.equal(parking.getState().driving, true);
      assert.equal(readParkingInput().throttle, 0);
      for (const index of [8, 3, 7]) await press(index, false);
      field.blur(); field.remove(); await key("KeyW", false);
      await key("KeyW"); assert.equal(readParkingInput().throttle, 1);
      await act(async () => textKeyboard.setState({ session: { id: "garage-test", value: "" } }));
      assert.equal(readParkingInput().throttle, 0);
      await key("KeyC"); await key("KeyF"); await press(8, true); await press(3, true);
      assert.equal(parking.getState().cameraView, "chase"); assert.equal(parking.getState().driving, true);
      await press(8, false); await press(3, false);
      await act(async () => textKeyboard.setState({ session: null }));
      await key("KeyW", false); await act(async () => parking.getState().park());
    });

    await t.test("on foot WASD, the left stick and touch move the actor and release cleanly", async () => {
      const { GarageWalkControls } = await load("game/menus/GarageWalkControls.tsx");
      const { bindWalker, walkInput, walkSprinting } = await load("game/preview/garageWalkInput.ts");
      const { bindRosterSticks } = await load("game/preview/rosterStickControls.ts");
      const look = [];
      const stopLook = bindRosterSticks((x, y, turn) => look.push([x,y,turn]));
      const release = bindWalker(() => {});
      try {
        await act(async () => root.render(h(Fragment, null, h(Harness), h(GarageWalkControls))));
        await poll();
        const index = ui.getState().selectedMenuIndexById.main;
        await key("KeyW"); await key("KeyD");
        assert.ok(Math.abs(walkInput().x - Math.SQRT1_2) < .0001 && walkInput().y < 0);
        await key("ShiftLeft");
        assert.ok(walkSprinting());
        await key("ShiftLeft", false);
        assert.ok(!walkSprinting());
        assert.equal(ui.getState().selectedMenuIndexById.main, index);
        await key("KeyW", false); await key("KeyD", false);
        pad.axes[0] = 1;
        pad.axes[2] = .9; pad.axes[3] = -.9;
        await press(10, true);
        assert.equal(walkInput().x, 1);
        assert.ok(walkSprinting());
        assert.ok(look.some(([x,y,turn]) => x < -.5 && y < -.5 && turn === 0));
        assert.equal(ui.getState().selectedMenuIndexById.main, index);
        pad.axes.fill(0); await press(10, false);
        assert.ok(!walkSprinting());
        const padElement = document.querySelector(".garage-walk-pad");
        const touch = (type, clientX = 30) => {
          const e = new window.Event(type, { bubbles:true });
          Object.assign(e, { pointerId:8, button:0, clientX, clientY:0 });
          padElement.dispatchEvent(e);
        };
        touch("pointerdown"); assert.equal(walkInput().x, 1);
        assert.ok(!walkSprinting());
        touch("pointermove", 60); assert.ok(walkSprinting());
        touch("pointercancel"); assert.equal(walkInput().x, 0);
        assert.ok(!walkSprinting());
        await key("KeyA");
        await act(async () => window.dispatchEvent(new window.Event("blur")));
        assert.deepEqual(walkInput(), { x:0, y:0 });
        await key("KeyA", false);
      } finally { release(); stopLook(); }
    });

    await t.test("walking up to Vehicle transfers Enter from Enter World without activating either on approach", async () => {
      const { focusGarageMenuMarker, registerGarageMenuMarker } = await load("game/preview/garageMenuMarkers.ts");
      const { newGarageWalker } = await load("game/preview/garageWalk.ts");
      const { GameButton } = await load("components/GameButton.tsx");
      const opened = [];
      const station = id => h("div", { ref: node => registerGarageMenuMarker(id, node) },
        h(GameButton, { "aria-label": id, variant: "custom", onPress: () => opened.push(id) }, id));
      await act(async () => root.render(h(Fragment, null, station("enter_world"), station("vehicle"))));
      button("enter_world").focus();
      assert.equal(document.activeElement, button("enter_world"));
      const actor = newGarageWalker(0, "local");
      actor.step(1, 0, 1 / 60, []);
      if (actor.approach(2)) focusGarageMenuMarker("vehicle");
      assert.equal(document.activeElement, button("vehicle"));
      assert.deepEqual(opened, []);
      await act(async () => document.activeElement.dispatchEvent(new window.KeyboardEvent("keydown", {
        key: "Enter", code: "Enter", bubbles: true, cancelable: true,
      })));
      assert.deepEqual(opened, ["vehicle"]);
    });

    await t.test("walking defaults to a clear room with accessible stations, a local fleet action and explicit boarding", async () => {
      const { bindWalker, setGarageReach } = await load("game/preview/garageWalkInput.ts");
      const { MainMenu } = await load("game/menus/MainMenu.tsx");
      const { loadGarageWorkshop } = await load("game/heroes/loadGarageWorkshop.ts");
      await loadGarageWorkshop();
      function Garage() {
        const main = ui(state => state.screen === "main");
        return h(Fragment, null, h(Keyboard), h(GameController), main && h(MainMenu));
      }
      const push = async index => { await press(index, true); await press(index, false); };
      await act(async () => {
        ui.setState({screen: "main", overlay: null, isModeLoading: false, mainWorldJoining: false});
        ui.getState().setActiveMenuIndex(0);
        root.render(h(Garage));
      });
      await poll();
      const release = bindWalker(() => {});
      const reach = target => act(async () => setGarageReach(target));
      try {
        await reach(null);
        const picker = document.querySelector(".garage-open-stations");
        const stations = document.getElementById("garage-stations");
        assert.ok(document.activeElement === picker, "Enter opens Stations while standing in a clear aisle");
        assert.equal(stations.hidden, true);
        const { runtime } = await load("game/preview/liveGarageRuntime.ts");
        const { newGarageWalker } = await load("game/preview/garageWalk.ts");
        const { installGarageEntryInteraction } = await load("game/preview/garageEntryInteraction.ts");
        const walker = newGarageWalker(0, "driver");
        const surface = document.querySelector(".garage-orbit-surface");
        const actor = { hit: () => true, turn: () => assert.fail("no independent model spin on foot") };
        const controller = installGarageEntryInteraction(runtime.motion, () => false, () => actor);
        runtime.motion.onFoot = true;
        runtime.motion.steer = (angle, tilt) => walker.turn(angle, tilt);
        const mouse = (type, x, buttons) => act(async () => {
          const e = new window.MouseEvent(type, {buttons, button: 0, clientX: x, clientY: 60, bubbles: true, cancelable: true});
          Object.defineProperties(e, { pointerId:{ value:91 }, pointerType:{ value:"mouse" }, isPrimary:{ value:true } });
          surface.dispatchEvent(e);
        });
        try {
          await mouse("pointermove", 100, 0);
          assert.equal(walker.yaw, 0);
          await mouse("pointerdown", 100, 1);
          assert.equal(document.documentElement.dataset.mouseSteering, "true");
          await mouse("pointermove", 300, 1);
          await mouse("pointerup", 300, 0);
          assert.ok(Math.abs(walker.yaw + .8) < .00001);
          const heading = walker.yaw;
          await mouse("pointermove", 100, 0);
          assert.equal(walker.yaw, heading);
          assert.equal(document.documentElement.dataset.mouseSteering, undefined);
          await mouse("pointerdown", 300, 1);
          await push(12);
          assert.equal(document.documentElement.dataset.mouseSteering, undefined, "station selection releases the cursor");
          await mouse("pointermove", 10, 1);
          assert.equal(walker.yaw, heading);
        } finally {
          controller.abort();
          runtime.motion.onFoot = false;
          runtime.motion.steer = undefined;
        }
        assert.equal(stations.hidden, false);
        assert.ok(document.activeElement === document.querySelector('[data-station-anchor="enter_world"] [role="button"]'), "the active station receives focus");
        await push(1);
        assert.equal(stations.hidden, true);
        assert.equal(ui.getState().screen, "main");
        await key("ArrowRight");
        assert.equal(stations.hidden, false);
        await key("Escape");
        assert.equal(stations.hidden, true);
        await reach("vehicle");
        assert.match(document.activeElement.textContent, /Open fleet hologram/);
        assert.equal(ui.getState().screen, "main");
        await key("Enter");
        assert.equal(ui.getState().screen, "heroes");
        assert.equal(ui.getState().workshopEntry, "vehicle");
        await reach(null);
        await act(async () => ui.setState({ screen: "main" }));
        await reach("drive");
        assert.equal(parking.getState().driving, false);
        assert.ok(document.activeElement === document.querySelector("[data-garage-drive-start]"), "the shared drive control receives focus");
        await push(0);
        assert.equal(parking.getState().driving, true);
      } finally {
        await act(async () => { release(); parking.getState().leave(); });
      }
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});

test("the departure cuts into the driver seat before the shutter and keeps the FR-S windshield clear", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const { garageParkingCamera, garageParkingPose: pose } = await vite.ssrLoadModule("/src/game/preview/garageParkingCamera.ts"),
      { departureCamera, boardingCar } = await vite.ssrLoadModule("/src/game/preview/garageBoarding.ts"),
      { GARAGE_STATIONS } = await vite.ssrLoadModule("/src/game/preview/garageStations.ts"),
      { starterDriverCameraPreset } = await vite.ssrLoadModule("/src/utils/starterDriverCamera.ts"),
      { GarageCameraTravel } = await vite.ssrLoadModule("/src/game/preview/garageCameraTravel.ts"),
      { GARAGE_ENTRY_BAY } = await vite.ssrLoadModule("/src/game/preview/garageDoorLayout.ts");
    const saved = { ...pose }, savedCar = { ...boardingCar };
    try {
      for (const model of ["brz", "ae86", "sierra"]) for (const [width, height] of [[1280, 720], [390, 844]]) {
        Object.assign(boardingCar, model === "sierra" ? { width: 2.41, length: 5.81, height: 1.95 } : { width: 2.03, length: 4.34, height: 1.24 });
        Object.assign(pose, { x: -3.2, z: 0, yaw: .35, speed: 1 });
        const chase = garageParkingCamera(), cinematic = departureCamera(model, chase), manual = departureCamera(model, chase, true);
        const outer = new PerspectiveCamera(), departing = new PerspectiveCamera(), driver = new PerspectiveCamera();
        chase.frame(outer, width, height); cinematic.frame(departing, width, height); manual.frame(driver, width, height);
        assert(outer.position.distanceTo(departing.position) < 1e-9, "a cinematic starts with the existing chase shot");
        const seat = GARAGE_STATIONS[model].seat;
        const preset = starterDriverCameraPreset("FIRST_PERSON", model);
        const expected = () => (model === "brz" ? new Vector3(.36, boardingCar.height - .256, .04) : preset ? new Vector3(...preset.offset).add(
          new Vector3(0, boardingCar.height - .045 - GARAGE_STATIONS[model].roof, 0)) :
          new Vector3(seat[0], boardingCar.height - .205, seat[2] + .32))
          .applyAxisAngle(new Vector3(0, 1, 0), pose.yaw).add(new Vector3(pose.x, 0, pose.z));
        assert(driver.position.distanceTo(expected()) < 1e-9, `${model} Driver view is seated before reaching the shutter`);
        assert(driver.position.distanceTo(outer.position) > 3);
        pose.x += .7; pose.z += 1.2; pose.yaw += .2;
        manual.orbit(driver, 0, 0); assert(driver.position.distanceTo(expected()) < 1e-9, "Driver view follows steering and travel");
        const travel = new GarageCameraTravel();
        const lens = new PerspectiveCamera(), wall = GARAGE_ENTRY_BAY.position[2];
        let time = 0;
        const draw = () => travel.frame(lens, cinematic, width, height, 1, 0, 0, time += 16, false);
        for (let i = 0; i < 70; i++) draw();
        for (pose.z = wall - 6; pose.z < wall + 2; pose.z += .1) {
          draw();
          const inSeat = lens.position.distanceTo(expected()) < 1e-6;
          assert(inSeat || lens.position.y > boardingCar.height + .3, "the camera never travels through the roof");
          if (pose.z >= wall - 4) assert(inSeat, "enter the seat before crossing the threshold");
          if (model === "brz" && inSeat) {
            assert.equal(lens.fov, height > width ? 71 : 66);
            assert(Math.abs(lens.getWorldDirection(new Vector3()).y + Math.sin(Math.PI / 20)) < 1e-6);
            const local = lens.position.clone().sub(new Vector3(pose.x, 0, pose.z))
              .applyAxisAngle(new Vector3(0, 1, 0), -pose.yaw);
            // The parked FR-S crossbar spans z=.021 to .062 at the driver's x.
            // Check sightlines up to the palm crowns against its lower edge.
            assert(local.y + Math.max(0, .062 - local.z) * .20 < boardingCar.height - .21,
              "sunlight must reach the eye under the upper cage bar");
            lens.updateMatrixWorld();
            const sun = new Vector3(0, .07, 1).applyAxisAngle(new Vector3(0, 1, 0), pose.yaw)
              .add(lens.position).project(lens);
            assert(sun.y > .20 && sun.y < .50, "keep the sun in the upper middle of the glass");
          } else if (preset && inSeat) {
            assert.equal(lens.fov, 75);
            assert(Math.abs(lens.getWorldDirection(new Vector3()).y + Math.sin(Math.PI / 12)) < .00001);
          }
        }
        pose.z = GARAGE_ENTRY_BAY.position[2] + 2;
        cinematic.orbit(departing, 0, 0); manual.orbit(driver, 0, 0);
        assert(driver.position.distanceTo(departing.position) < 1e-9, "manual and cinematic views share the same final eye");
        assert(Math.abs(driver.quaternion.dot(departing.quaternion)) > .999999);
      }
    } finally { Object.assign(pose, saved); Object.assign(boardingCar, savedCar); }
  } finally { await vite.close(); }
});
