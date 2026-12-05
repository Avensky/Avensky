import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";

test("wheel and console share authoritative packed controls without additional simulation loops", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', {
      url: "http://localhost/",
      pretendToBeVisual: true,
    }),
    old = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  document.hasFocus = () => true;
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path);
    const { useInputStore: input } = await load("store/input/inputStore.ts"),
      { VehicleFlags: F } = await load("store/input/protocol/inputMasks.ts");
    const { unpackCabin, reviseCabin } = await load(
        "store/input/protocol/cabinMasks.ts",
      ),
      { unpackCockpit } = await load("store/input/protocol/cockpitMasks.ts");
    const { useNetworkStore: network } = await load(
        "store/session/networkStore.ts",
      ),
      { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useVehicleConfigStore: configs, parseGaugeConfig } = await load(
      "store/session/vehicleConfigStore.ts",
    );
    const { projectVehicleTelemetry, updateVehicleTelemetry } = await load(
      "store/telemetry/vehicleTelemetryStore.ts",
    );
    const { default: Steering } = await load("ui/Steering.tsx"),
      { ConsoleDisplay } = await load("ui/Cockpit/ConsoleDisplay.tsx");
    const { IgnitionSwitch } = await load("ui/Cockpit/IgnitionSwitch.tsx");
    const { usePreferencesStore: prefs } = await load(
      "store/preferences/preferencesStore.ts",
    );
    const { ClimatePanel } = await load("ui/Cockpit/ClimatePanel.tsx"),
      { GearSelector } = await load("ui/Cockpit/MechanicalControls.tsx");
    const {
      stepManualGear, setTransmissionMode, selectDriveGear, supportsManualTransmission,
    } = await load("controls/drivetrainActions.ts");
    const calibration = {
      max_speed: 70,
      hud: {
        cockpit_controls: true,
        cockpit_version: 5,
        telemetry_mask: 127,
        cluster_fields: 8191,
      },
    };
    const entity = {
      id: "me",
      vehicle_id: "brz",
      position: [0, 1, 0],
      rotation: [0, 0, 0, 1],
      speed: 0,
      gear: 1,
      rpm: 0,
      fuel: 25,
      temp: 85,
      vehicle_mask: 96,
      player_mask: 0,
      cockpit_mask: 192,
      cabin_mask: 4 | 4096 | 16384,
      resource_mask: 0,
    };
    let tick = 0;
    network.getState().setPlayerId("me");
    network.getState().setConnected(true);
    configs.getState().receive("me", calibration);
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    const publish = async (patch) =>
      act(async () => {
        Object.assign(entity, patch);
        network
          .getState()
          .setSnapshot(
            { tick: ++tick, entities: [{ ...entity }] },
            performance.now(),
          );
        updateVehicleTelemetry();
      });
    await publish({});
    root = createRoot(document.getElementById("root"));
    const render = async (component) => {
      await act(async () => root.render(null));
      await act(async () => root.render(component));
    };
    const by = (label) =>
      document.querySelector(`[aria-label="${label}"]`) ??
      document.querySelector(
        `[data-key-position="${{ "Ignition off": 0, "Ignition acc": 1, "Ignition on": 2, "Ignition start": 3 }[label]}"]`,
      );
    const click = async (label) =>
      act(async () =>
        by(label).dispatchEvent(
          new dom.window.MouseEvent("click", {
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
    const pointer = async (label, type, y = 100, x = 150, id = 1) =>
      act(async () => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(e, { pointerId: id, button: 0, clientX: x, clientY: y });
        by(label).dispatchEvent(e);
      });
    const key = async (label, key, held = false) =>
      act(async () => {
        by(label).dispatchEvent(
          new dom.window.KeyboardEvent("keydown", {
            key,
            code: key,
            bubbles: true,
            cancelable: true,
          }),
        );
        if (!held)
          by(label).dispatchEvent(
            new dom.window.KeyboardEvent("keyup", {
              key,
              code: key,
              bubbles: true,
              cancelable: true,
            }),
          );
      });
    await t.test(
      "cabin golden word clamps HVAC, strips snapshot flags and preserves unrelated input",
      () => {
        const word = reviseCabin(
          undefined,
          {
            temperatureC: 30,
            fan: 3,
            ac: true,
            recirculate: true,
            frontDefrost: true,
            rearDefrost: true,
            ignition: 3,
            keyInserted: true,
          },
          true,
        );
        assert.equal(word, 0x3ffe);
        assert.equal(unpackCabin(word).ignition, 3);
        const hvac = reviseCabin(word | 0xc000, {
          temperatureC: 999,
          fan: 999,
        });
        assert.equal(hvac & 8192, 0);
        assert.equal(hvac & 0xc000, 0);
        assert.equal(unpackCabin(hvac).temperatureC, 30);
        input.getState().setInput({
          cabin_mask: word,
          throttle: 0.7,
          steer: -0.4,
          brake: 0.2,
        });
        input.getState().setCabin({ temperatureC: 19 });
        assert.equal(input.getState().input.throttle, 0.7);
        assert.equal(input.getState().input.steer, -0.4);
        assert.equal(input.getState().input.brake, 0.2);
        const valid = input.getState().input.cabin_mask;
        for (const invalid of [-1, NaN, Infinity, 16384]) {
          input.getState().setInput({ cabin_mask: invalid });
          assert.equal(input.getState().input.cabin_mask, valid);
        }
        input.getState().releaseControls();
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).ignition,
          2,
        );
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).temperatureC,
          19,
        );
      },
    );
    await t.test(
      "cabin telemetry requires v3 and finite fresh snapshot data",
      () => {
        const cfg = parseGaugeConfig(calibration);
        assert.equal(
          projectVehicleTelemetry(
            { ...entity, cruise_target_kph: 90 },
            true,
            1000,
            1001,
            cfg,
          ).cruiseTargetKph,
          90,
        );
        for (const cabin_mask of [undefined, NaN, -1, 1048576, 1.2])
          assert.equal(
            projectVehicleTelemetry(
              { ...entity, cabin_mask },
              true,
              1000,
              1001,
              cfg,
            ).cabinMask,
            null,
          );
        assert.equal(
          projectVehicleTelemetry(entity, true, 1000, 1501, cfg).cabinMask,
          null,
        );
        assert.equal(
          projectVehicleTelemetry(entity, true, 1000, 1001, {
            ...cfg,
            cockpitVersion: 2,
          }).cabinMask,
          null,
        );
      },
    );
    await t.test(
      "circular thumb retains vertical travel, sends proportional X and releases on pause",
      async () => {
        await act(async () => prefs.getState().update({ steeringTravel: 1 }));
        const { wheelPoint } = await load("controls/wheelGeometry.ts");
        assert.deepEqual(wheelPoint(5, 8, 0), { x: 0, y: 0 });
        assert.deepEqual(wheelPoint(NaN, 0, 1), { x: 0, y: 0 });
        const edge = wheelPoint(43, 43, 43);
        assert.ok(Math.abs(Math.hypot(edge.x, edge.y) - 1) < 1e-9);
        input
          .getState()
          .setInput({ cabin_mask: undefined, cockpit_mask: undefined });
        await render(h(Steering));
        by("Steering wheel").getBoundingClientRect = () => ({
          x: 100,
          y: 100,
          width: 100,
          height: 100,
        });
        await act(async () =>
          input.getState().setAnalogFromSource("keyboard", { throttle: 0.7 }),
        );
        await pointer("Steering wheel", "pointerdown", 150, 171.5);
        assert.equal(input.getState().input.steer, 0.5);
        assert.equal(input.getState().input.throttle, 0.7);
        await pointer("Steering wheel", "pointermove", 180, 171.5);
        assert.equal(input.getState().input.steer, 0.5);
        assert.ok(
          parseFloat(document.querySelector(".touch-stick-thumb").style.top) >
            50,
        );
        await pointer("Steering wheel", "pointermove", 150, 220);
        assert.equal(input.getState().input.steer, 1);
        assert.match(
          document.querySelector(".wheel-rotor").style.transform,
          /135deg/,
        );
        await pointer("Steering wheel", "pointerup", 150, 220, 99);
        assert.equal(input.getState().input.steer, 1);
        await act(async () => ui.setState({ overlay: "pause" }));
        assert.equal(input.getState().input.steer, 0);
        await act(async () => ui.setState({ overlay: null }));
        await pointer("Steering wheel", "pointermove", 150, 220);
        assert.equal(input.getState().input.steer, 0);
        await act(async () => input.getState().releaseInputSource("keyboard"));
      },
    );
    await t.test(
      "stalk gestures separate blinkers, light rotation, single wipe, washer and cruise",
      async () => {
        const { WipersPanel } = await load("ui/Cockpit/panels/WipersPanel.tsx");
        await render(h("div", null, h(Steering), h(WipersPanel)));
        await act(async () =>
          input.getState().setInput({ cockpit_mask: undefined }),
        );
        const left = "Lights and turn signal stalk",
          right = "Wiper and washer stalk",
          cruise = "Cruise control stalk";
        await pointer(left, "pointerdown");
        await pointer(left, "pointermove", 80);
        assert.ok(input.getState().input.vehicleMask & F.BLINKER_RIGHT);
        assert.equal(input.getState().input.vehicleMask & F.BLINKER_LEFT, 0);
        await pointer(left, "pointerup", 80);
        await click(left);
        assert.equal(input.getState().input.cockpit_mask, undefined);
        await key(left, "ArrowDown");
        assert.equal(
          input.getState().input.vehicleMask &
            (F.BLINKER_LEFT | F.BLINKER_RIGHT),
          0,
        );
        await key(left, "ArrowDown");
        assert.ok(input.getState().input.vehicleMask & F.BLINKER_LEFT);
        assert.equal(input.getState().input.vehicleMask & F.BLINKER_RIGHT, 0);
        await click(left);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).lights,
          1,
        );
        await key(right, "ArrowDown");
        assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 7);
        assert.equal(unpackCockpit(input.getState().input.cockpit_mask).wipers, 1);
        await key(right, "ArrowUp");
        assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 10);
        assert.equal(unpackCockpit(input.getState().input.cockpit_mask).washer, false);
        await key("Hold to wash windshield", "Enter", true);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).washer,
          true,
        );
        await act(async () => window.dispatchEvent(new Event("blur")));
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).washer,
          false,
        );
        await click(cruise);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).cruiseEnabled,
          true,
        );
        const later = window.setTimeout,
          clear = window.clearTimeout,
          timers = new Map();
        let id = 0;
        window.setTimeout = (fn, ms) => {
          timers.set(++id, { fn, ms });
          return id;
        };
        window.clearTimeout = (id) => timers.delete(id);
        try {
          await pointer(cruise, "pointerdown");
          await pointer(cruise, "pointermove", 80);
          assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 8);
          assert.equal([...timers.values()][0].ms, 350);
          const revision = unpackCockpit(
            input.getState().input.cockpit_mask,
          ).revision;
          await act(async () => [...timers.values()][0].fn());
          assert.notEqual(
            unpackCockpit(input.getState().input.cockpit_mask).revision,
            revision,
          );
          timers.delete(1);
          await act(async () => window.dispatchEvent(new Event("blur")));
          assert.equal(timers.size, 0);
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
        await key(cruise, "ArrowDown");
        assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 9);
      },
    );
    await t.test(
      "key has separate OFF/ACC/ON/START requests, confirmed display and spring return",
      async () => {
        await act(async () =>
          input.getState().setInput({ cabin_mask: undefined, vehicleMask: 96 }),
        );
        await publish({ cabin_mask: 4 | 4096 | 16384 });
        await render(h(IgnitionSwitch));
        await key("Ignition key", "ArrowRight");
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).ignition,
          1,
        );
        assert.equal(input.getState().input.vehicleMask & 1, 0);
        await publish({ cabin_mask: 4 | 4096 | 16384 | (1 << 10) });
        await key("Ignition key", "ArrowRight");
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).ignition,
          2,
        );
        assert.equal(input.getState().input.vehicleMask & 1, 0);
        assert.equal(
          document.querySelector(".ignition-system").dataset.ignition,
          "ACC",
        );
        await publish({ cabin_mask: 4 | 4096 | 16384 | (2 << 10) });
        assert.equal(
          document.querySelector(".ignition-system").dataset.ignition,
          "ON",
        );
        const later = window.setTimeout,
          clear = window.clearTimeout,
          timers = new Map();
        let id = 0;
        window.setTimeout = (fn, ms) => {
          timers.set(++id, { fn, ms });
          return id;
        };
        window.clearTimeout = (id) => timers.delete(id);
        try {
          await key("Ignition key", "End", true);
          assert.equal(
            unpackCabin(input.getState().input.cabin_mask).ignition,
            3,
          );
          assert.equal(input.getState().input.vehicleMask & 1, 1);
          assert.equal(timers.size, 0, "START has no latched one-second timer");
          await act(async () => window.dispatchEvent(new Event("blur")));
          assert.equal(
            unpackCabin(input.getState().input.cabin_mask).ignition,
            2,
          );
          assert.equal(timers.size, 0);
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
        await key("Ignition key", "Home");
        await publish({ cabin_mask: 4 | 4096 | 16384 });
        by("Ignition key").getBoundingClientRect = () => ({
          x: 100,
          y: 100,
          width: 100,
          height: 100,
        });
        await pointer("Ignition key", "pointerdown", 114.64, 114.64);
        await pointer("Ignition key", "pointermove", 150, 200);
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).ignition,
          3,
        );
        await pointer("Ignition key", "pointerup", 150, 200);
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).ignition,
          2,
        );
        await key("Ignition key", "Home");
        await key("Ignition key", "Delete");
        assert.equal(
          unpackCabin(input.getState().input.cabin_mask).keyInserted,
          false,
        );
        await publish({ cabin_mask: 4 | 16384 });
        assert.ok(by("Ignition key"));
        assert.equal(
          document.querySelector(".ignition-system").dataset.keyInserted,
          "false",
        );
      },
    );
    await t.test(
      "HVAC retains key state; non-square H gate matches the slot coordinates",
      async () => {
        await act(async () =>
          input.getState().setInput({ cabin_mask: undefined }),
        );
        await publish({ cabin_mask: 4 | 4096 | 16384 | (2 << 10) });
        await render(h(ClimatePanel));
        await key("TEMP", "ArrowUp");
        await click("A/C");
        await key("FAN", "ArrowUp");
        const cabin = unpackCabin(input.getState().input.cabin_mask);
        assert.equal(cabin.temperatureC, 21);
        assert.equal(cabin.ac, true);
        assert.equal(cabin.fan, 1);
        assert.equal(cabin.ignition, 2);
        assert.equal(input.getState().input.cabin_mask & 8192, 0);
        assert.equal(by("A/C").getAttribute("aria-pressed"), "false");
        await render(
          h(GearSelector, {
            automatic: false,
            gear: 1,
            actualGear: 1,
            disabled: false,
            pending: false,
          }),
        );
        assert.equal(
          document
            .querySelector(".shift-gate svg")
            .getAttribute("preserveAspectRatio"),
          "none",
        );
        assert.match(
          document.querySelector(".shift-gate path").getAttribute("d"),
          /M36 25V78/,
        );
        assert.equal(by("Select gear 1").style.left, "36%");
        assert.equal(by("Select gear 2").style.top, "78%");
      },
    );
    await t.test(
      "manual holds the live ratio, respects a rejected shift and releases to automatic",
      async () => {
        await render(null);
        const word = () => input.getState().input.cockpit_mask;
        const selector = () => unpackCockpit(word());
        const command = () => (word() >>> 24) & 15;
        assert.equal(supportsManualTransmission("brz"), true);
        assert.equal(supportsManualTransmission("toyota-gt86"), true);
        assert.equal(supportsManualTransmission("supra"), true);
        assert.equal(supportsManualTransmission("louisiana"), false);
        assert.equal(supportsManualTransmission("unknown"), false);
        input.getState().setInput({ cockpit_mask: undefined });
        await publish({ gear: 4, cockpit_mask: 192 });
        assert.equal(setTransmissionMode("automatic"), true);
        assert.equal(word(), undefined, "already automatic on spawn");
        input.getState().setCockpit({ lights: 3 }, 6);
        assert.equal(setTransmissionMode("manual"), true);
        assert.equal(selector().gear, 4, "capture the actual ratio, not D's wire value");
        assert.equal(selector().lights, 3);
        assert.equal(selector().automatic, false);
        assert.equal(command(), 2);
        await publish({ cockpit_mask: word() & 0xc0ffffff });
        stepManualGear(-1);
        assert.equal(selector().gear, 3);
        assert.equal(selector().automatic, false);
        assert.equal(command(), 2);
        // Server acknowledged this revision, kept fourth, and set rejection 1.
        await publish({ cockpit_mask: ((word() & 0xc0fff87f) | (4 << 7) | (1 << 28)) >>> 0 });
        stepManualGear(1);
        assert.equal(selector().gear, 5, "step from the confirmed gear");
        stepManualGear(1);
        assert.equal(selector().gear, 6, "accumulate two taps between snapshots");
        selectDriveGear(1);
        for (const [step, gear] of [[-1, 0], [-1, 7], [1, 0], [1, 1]]) {
          assert.equal(stepManualGear(step), true);
          assert.equal(selector().gear, gear);
          assert.equal(selector().automatic, false);
          assert.equal(command(), 2);
        }
        assert.equal(setTransmissionMode("automatic"), true);
        assert.equal(selector().automatic, true);
        assert.equal(command(), 2);
        selectDriveGear(3);
        assert.equal(command(), 11, "an automatic H-gate tap is temporary");
        selectDriveGear(1, true);
        assert.equal(command(), 2, "D releases the ratio");
        selectDriveGear(8, true);
        assert.equal(setTransmissionMode("manual"), false, "Park must remain parked");
        input.getState().setInput({ cockpit_mask: undefined });
        await publish({ gear: 1, cockpit_mask: 192 });
      },
    );
    await t.test(
      "pause and resume carry the selector on the wire without stale throttle or rejected ratios",
      async () => {
        const { encodePackedInput } = await load("net/packedInput.ts");
        const packet = () => new DataView(encodePackedInput(input.getState().input));
        const selector = () => unpackCockpit(packet().getUint32(32, true));
        input.getState().setInput({ throttle: 0.9, cockpit_mask: undefined });
        await publish({ gear: 4, cockpit_mask: 192 });
        try {
          ui.setState({ overlay: "pause" });
          assert.equal(packet().getFloat32(12, true), 0);
          assert.equal(packet().getFloat32(20, true), 1);
          assert.equal(setTransmissionMode("manual"), true);
          assert.equal(packet().getUint8(3) & 1, 1);
          assert.equal(selector().automatic, false);
          assert.equal(selector().gear, 4);
          ui.setState({ overlay: null });
          assert.equal(packet().getFloat32(12, true), 0);
          assert.equal(packet().getFloat32(20, true), 0);
          assert.equal(selector().automatic, false);
          assert.equal(selector().gear, 4);
          await publish({ cockpit_mask: packet().getUint32(32, true) & 0xc0ff3fff });
          selectDriveGear(1);
          const denied = packet().getUint32(32, true);
          await publish({ cockpit_mask: ((denied & 0xc0ff387f) | (4 << 7) | (1 << 28)) >>> 0 });
          ui.setState({ overlay: "pause" });
          assert.equal(selector().gear, 4, "a rejected downshift stays rejected");
          assert.equal(setTransmissionMode("automatic"), true);
          ui.setState({ overlay: null });
          assert.equal(selector().automatic, true);
          assert.equal(packet().getFloat32(12, true), 0);
        } finally {
          ui.setState({ overlay: null });
          input.getState().setInput({ cockpit_mask: undefined });
          await publish({ gear: 1, cockpit_mask: 192 });
        }
      },
    );
    await t.test(
      "assisted shifts and console applications use the shared stores and routing",
      async () => {
        await act(async () => {
          input.getState().setInput({ cockpit_mask: undefined });
          input.getState().setCockpit({ automatic: false, gear: 1 }, 2);
        });
        await publish({
          cockpit_mask: input.getState().input.cockpit_mask & 0xc0ffffff,
          gear: 1,
        });
        assert.equal(stepManualGear(1), true);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).gear,
          2,
        );
        assert.equal(stepManualGear(-1), true);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).gear,
          1,
        );
        await render(h(ConsoleDisplay));
        assert.equal(document.querySelector(".console-display-tabs"), null);
        await act(async () =>
          document.querySelector('[aria-label="Toggle missions"]').click(),
        );
        assert.equal(by("Toggle missions").getAttribute("aria-expanded"), "true");
        assert.ok(by("Mission list"));
        assert.equal(
          [...document.querySelectorAll("button")].some(
            (b) => b.textContent === "VEHICLES",
          ),
          false,
        );
        assert.equal(ui.getState().overlay, null);
      },
    );
    await t.test(
      "controller assisted shifts, recorder priority and LB plus View use rising edges",
      async () => {
        const { GameController } = await load("controls/GameController.ts");
        const { useRenderSettingsStore: rendering } = await load(
          "store/presentation/renderSettingsStore.ts",
        );
        await act(async () => root.render(null));
        const raf = globalThis.requestAnimationFrame,
          caf = globalThis.cancelAnimationFrame,
          pads = navigator.getGamepads;
        const pending = new Map();
        let frame = 0;
        globalThis.requestAnimationFrame = (fn) => {
          pending.set(++frame, fn);
          return frame;
        };
        globalThis.cancelAnimationFrame = (id) => pending.delete(id);
        const pad = {
          connected: true,
          index: 0,
          id: "wheel-test",
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 16 }, () => ({
            pressed: false,
            value: 0,
          })),
        };
        navigator.getGamepads = () => [pad];
        const poll = async () =>
          act(async () => {
            const [id, fn] = pending.entries().next().value;
            pending.delete(id);
            fn(performance.now());
          });
        const press = async (index, held) => {
          pad.buttons[index] = { pressed: held, value: Number(held) };
          await poll();
        };
        try {
          await act(async () => {
            ui.setState({ overlay: null });
            rendering.getState().update({ overlay: false });
            input.getState().releaseControls();
            input.getState().setCockpit({ automatic: false, gear: 1 }, 2);
          });
          await publish({
            cockpit_mask: input.getState().input.cockpit_mask & 0xc0ffffff,
            gear: 1,
          });
          await act(async () => root.render(h(GameController)));
          await poll();
          await press(0, true);
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).gear,
            2,
          );
          const word = input.getState().input.cockpit_mask;
          assert.equal(unpackCockpit(word).automatic, false);
          assert.equal((word >>> 24) & 15, 2);
          await poll();
          assert.equal(input.getState().input.cockpit_mask, word);
          await press(0, false);
          await press(11, true);
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).gear,
            1,
          );
          await press(11, false);
          await act(async () => rendering.getState().update({ overlay: true }));
          const before = input.getState().input.cockpit_mask;
          await press(0, true);
          assert.equal(
            input.getState().input.cockpit_mask,
            before,
            "visible recorder owns A/Cross",
          );
          await press(0, false);
          const { performanceRecorder } = await load(
            "performance/measurements.ts",
          );
          const { experimentContext } = await load("performance/context.ts");
          performanceRecorder.stop(experimentContext());
          await act(async () =>
            rendering.getState().update({ overlay: false }),
          );
          await press(4, true);
          await press(8, true);
          assert.equal(ui.getState().overlay, "cockpit");
          assert.equal(ui.getState().cockpitTab, "console");
          assert.equal(input.getState().input.vehicleMask & F.BOOST, 0);
          await press(4, false);
          await press(8, false);
          await act(async () => ui.setState({ overlay: null }));
        } finally {
          await act(async () => root.render(null));
          globalThis.requestAnimationFrame = raf;
          globalThis.cancelAnimationFrame = caf;
          navigator.getGamepads = pads;
        }
      },
    );
    await t.test(
      "clocks share one slow timer and the future server countdown changes only on whole seconds",
      async () => {
        const { CabinClock, GearClock, MatchClock } = await load(
          "ui/Cockpit/CabinClock.tsx",
        );
        await act(async () => root.render(null));
        const interval = window.setInterval,
          clear = window.clearInterval,
          timers = new Map();
        let id = 0;
        window.setInterval = (fn, ms) => {
          timers.set(++id, { fn, ms });
          return id;
        };
        window.clearInterval = (id) => timers.delete(id);
        const clock = async (value) =>
          act(async () =>
            network.getState().setSnapshot(
              {
                tick: ++tick,
                entities: [{ ...entity }],
                ...(value ? { match_clock: value } : {}),
              },
              performance.now(),
            ),
          );
        try {
          await act(async () =>
            root.render(
              h(
                "div",
                null,
                h(CabinClock),
                h("svg", null, h(GearClock, { lit: true })),
                h(MatchClock),
              ),
            ),
          );
          assert.equal(timers.size, 1);
          assert.equal([...timers.values()][0].ms, 30000);
          assert.equal(document.querySelector(".match-clock"), null);
          await clock({ remaining_s: 899.9, phase: "regulation" });
          assert.equal(
            document.querySelector(".match-clock").textContent,
            "15:00",
          );
          let mutations = 0;
          const observer = new dom.window.MutationObserver(
            (records) => (mutations += records.length),
          );
          observer.observe(document.querySelector(".match-clock"), {
            childList: true,
            characterData: true,
            subtree: true,
          });
          try {
            for (let i = 0; i < 10; i++)
              await clock({
                remaining_s: 899.8 - i * 0.01,
                phase: "regulation",
              });
            await Promise.resolve();
            assert.equal(mutations, 0);
            await clock({ remaining_s: 898.9, phase: "regulation" });
            assert.equal(
              document.querySelector(".match-clock").textContent,
              "14:59",
            );
          } finally {
            observer.disconnect();
          }
          await clock({ remaining_s: 0, phase: "overtime" });
          assert.equal(
            document.querySelector(".match-clock").textContent,
            "OVERTIME",
          );
          await clock(null);
          assert.equal(document.querySelector(".match-clock"), null);
          await act(async () => root.render(null));
          assert.equal(timers.size, 0);
        } finally {
          window.setInterval = interval;
          window.clearInterval = clear;
        }
      },
    );
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close();
    dom.window.close();
    for (const [key, value] of old) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
  }
});
