import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("the menu routes all input to one cancellable world entry", { timeout: 60000 }, async t => {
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
    const { Keyboard } = await load("controls/Keyboard.ts"),
      { GameController } = await load("controls/GameController.ts");
    const { useGarageParking: parking } = await load("game/preview/garageParkingStore.ts"),
      { useUIStore: ui } = await load("store/menus/uiStore.ts"),
      { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts"), { DEFAULT_BINDINGS } = await load("store/preferences/keyBindings.ts");
    const admission = await vite.ssrLoadModule(fixture);
    ui.setState({ screen: "main", overlay: null, isModeLoading: false });
    prefs.getState().update({ inputDevice: "keyboard", bindings: DEFAULT_BINDINGS });
    function Harness() {
      return h(Fragment, null, h(Keyboard), h(GameController));
    }
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Harness)));
    await poll();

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

    await t.test("walking defaults to a clear room with accessible stations, a fleet action and a single world entry", async () => {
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
        await reach("enter_world");
        assert.match(document.activeElement.textContent, /Enter World/);
        assert.equal(document.querySelector("[data-garage-drive-start]"), null);
        assert.equal(document.querySelector(".garage-drive-pedals"), null);
        const next = admission.nextAttempt();
        await push(0);
        const request = await next;
        assert.equal(admission.count, 1);
        assert.equal(parking.getState().departurePhase, "arriving");
        assert.equal(request.valid(), true);
        await key("KeyW");
        await push(0);
        assert.equal(admission.count, 1);
        await key("KeyW", false);
        await push(1);
        assert.equal(parking.getState().departurePhase, null);
        assert.equal(request.valid(), false);
        request.resolve(false);
        for (const cancel of [() => key("Escape"), () => act(async () => button("Cancel departure").click())]) {
          const retry = admission.nextAttempt();
          await act(async () => ui.getState().activateActiveMenuSelection());
          const attempt = await retry;
          await cancel();
          assert.equal(attempt.valid(), false);
          assert.equal(parking.getState().departurePhase, null);
          attempt.resolve(false);
        }
        assert.equal(admission.count, 3);
        assert.equal(ui.getState().screen, "main");
      } finally {
        await act(async () => { release(); parking.getState().completeDeparture(); });
      }
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
