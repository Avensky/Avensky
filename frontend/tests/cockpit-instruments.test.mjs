import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Profiler } from "react";
import { createRoot } from "react-dom/client";

test("cockpit instruments keep input, display and audio updates independent", async (t) => {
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
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path);
    const { useNetworkStore: network } = await load(
        "store/session/networkStore.ts",
      ),
      { useInputStore: input } = await load("store/input/inputStore.ts"),
      { useVehicleConfigStore: config } = await load(
        "store/session/vehicleConfigStore.ts",
      ),
      { updateVehicleTelemetry } = await load(
        "store/telemetry/vehicleTelemetryStore.ts",
      );
    const { usePreferencesStore: prefs } = await load(
        "store/preferences/preferencesStore.ts",
      ),
      { useUIStore: ui } = await load("store/menus/uiStore.ts"),
      { unpackCockpit } = await load("store/input/protocol/cockpitMasks.ts");
    network.getState().setConnected(true);
    network.getState().setPlayerId("me");
    config.getState().receive("me", {
      max_speed: 62,
      hud: {
        cockpit_version: 7,
        cockpit_controls: true,
        telemetry_mask: 127,
        fuel_capacity_liters: 50,
      },
    });
    ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    const entity = {
      id: "me",
      vehicle_id: "frs",
      position: [0, 1, 0],
      rotation: [0, 0, 0, 1],
      speed: 10,
      rpm: 3000,
      gear: 3,
      fuel: 30,
      temp: 85,
      vehicle_mask: 97,
      player_mask: 0,
      cockpit_mask: 192,
      cabin_mask: 4 | 4096 | (2 << 10),
      boost_fraction: 0.5,
      condition: 1,
      ultimate_fraction: 0,
    };
    let tick = 0;
    const fresh = () => {
      network.getState().setSnapshot(
        {
          tick: ++tick,
          entities: [{ ...entity, position: [...entity.position] }],
        },
        performance.now(),
      );
      updateVehicleTelemetry();
    };
    fresh();
    root = createRoot(document.getElementById("root"));
    const render = async (component) => {
        await act(async () => root.render(null));
        await act(async () => {
          fresh();
          root.render(component);
        });
      },
      by = (label) => document.querySelector(`[aria-label="${label}"]`),
      click = async (label) => act(async () => by(label).click());
    await t.test(
      "twenty position-only projections cause zero dashboard commits",
      async () => {
        const { default: Dashboard } = await load("ui/Dashboard/Dashboard.tsx");
        let commits = 0;
        await render(
          h(
            Profiler,
            { id: "dashboard", onRender: () => commits++ },
            h(Dashboard),
          ),
        );
        commits = 0;
        for (let i = 0; i < 20; i++)
          await act(async () => {
            entity.position[0] += 1;
            fresh();
          });
        assert.equal(
          commits,
          0,
          "GPS movement cannot rerender unrelated instrument faces",
        );
        await act(async () => {
          entity.speed = 11;
          fresh();
        });
        assert.ok(commits > 0, "speed still reaches the speedometer");
        console.log(
          "Dashboard profile: 20 position updates, 0 additional commits.",
        );
      },
    );
    await t.test(
      "radio notices replace only its subtitle and clear without redrawing on GPS movement",
      async () => {
        const { RadioPanel } = await load("ui/Cockpit/RadioPanel.tsx"),
          { useRadioStore: radio } = await load("store/radio/radioStore.ts");
        let commits = 0;
        radio.setState({ title: "Track", artist: "Artist" });
        entity.resource_mask = 0;
        await render(
          h(
            Profiler,
            { id: "radio", onRender: () => commits++ },
            h(RadioPanel, { compact: true, minimized: true }),
          ),
        );
        commits = 0;
        for (let i = 0; i < 20; i++)
          await act(async () => {
            entity.position[0] += 1;
            fresh();
          });
        assert.equal(commits, 0);
        const status = () => document.querySelector(".radio-vehicle-status");
        assert.equal(status().textContent, "Artist");
        for (const [mask, text] of [
          [2, "ENGINE HOT"],
          [34, "COOL ENGINE"],
          [64, "LIMP HOME"],
          [66, "LIMP HOME"],
          [8, "FUEL EMPTY"],
          [4, "LOW FUEL"],
          [16, "REPAIR"],
          [1, "STARTING"],
        ]) {
          await act(async () => {
            entity.resource_mask = mask;
            fresh();
          });
          assert.equal(status().textContent, text);
          assert.equal(status().getAttribute("role"), "status");
          assert.equal(
            document.querySelector(".radio-display strong").textContent,
            "Track",
          );
        }
        await act(async () => {
          entity.resource_mask = 0;
          fresh();
        });
        assert.equal(status().textContent, "Artist");
        assert.equal(status().dataset.alert, "false");
      },
    );
    await t.test(
      "map owns mission information and routes to its objective only on request",
      async () => {
        const { Minimap } = await load("ui/Minimap/Minimap.tsx"),
          { useNavigationStore: nav } = await load(
            "store/world/navigationStore.ts",
          ),
          { useHudPanelsStore: panels } = await load(
            "store/hud/hudPanelsStore.ts",
          );
        nav.getState().setDestination(null);
        nav.getState().setMission(null);
        // Live sessions open the map by default; this fixture tests reopening it.
        panels.setState({ map: false });
        await render(h(Minimap));
        await click("Open map");
        const info = () => by("Mission information");
        assert.match(info().textContent, /SANDBOX.*FREE DRIVE/);
        assert.equal(by("Server match clock"), null);
        const mission = {
          title: "Supply run",
          objective: "Reach the depot",
          target: { x: 180, z: 150 },
        };
        await act(async () => nav.getState().setMission(mission));
        assert.match(info().textContent, /Supply run.*Reach the depot/);
        assert.equal(nav.getState().destination, null);
        assert.ok(by("Mission objective marker"));
        await click("Navigate to mission objective");
        assert.deepEqual(nav.getState().destination, mission.target);
        nav.getState().setMission({ ...mission, target: { x: NaN, z: 0 } });
        assert.deepEqual(
          nav.getState().mission,
          mission,
          "invalid target cannot corrupt the objective",
        );
        await act(async () =>
          network.getState().setSnapshot(
            {
              tick: ++tick,
              match_clock: { remaining_s: 65, phase: "regulation" },
              entities: [entity],
            },
            performance.now(),
          ),
        );
        assert.equal(by("Server match clock").textContent, "1:05");
        assert.ok(
          document.querySelector(".map-rim").contains(by("Server match clock")),
        );
        await act(async () => nav.getState().setMission(null));
        assert.match(info().textContent, /REACH GPS DESTINATION/);
        assert.deepEqual(
          nav.getState().destination,
          mission.target,
          "ending a mission preserves the user waypoint",
        );
        await act(async () => nav.getState().setDestination(null));
      },
    );
    await t.test(
      "radio and climate contact feedback releases independently of latched settings",
      async () => {
        const { ConsoleDisplay } = await load("ui/Cockpit/ConsoleDisplay.tsx"),
          { HazardButton } = await load("ui/Cockpit/HazardButton.tsx"),
          { ClimatePanel } = await load("ui/Cockpit/ClimatePanel.tsx"),
          { useRadioStore: radio } = await load("store/radio/radioStore.ts");
        radio.setState({ muted: false });
        let minimizeCalls = 0;
        await render(
          h(
            "div",
            null,
            h(ConsoleDisplay, { onMinimize: () => minimizeCalls++ }),
            h(ClimatePanel),
            h(HazardButton),
          ),
        );
        const point = async (label, type, id = 501, target = by(label)) =>
          act(async () => {
            const event = new Event(type, { bubbles: true, cancelable: true });
            Object.assign(event, {
              pointerId: id,
              button: 0,
              clientX: 80,
              clientY: 80,
            });
            target.dispatchEvent(event);
            return event;
          });
        await act(async () => by("Radio mute").focus());
        await point("Radio mute", "pointerdown");
        assert.notEqual(document.activeElement, by("Radio mute"));
        assert.equal(by("Radio mute").dataset.hudHeld, "true");
        await point("Radio mute", "pointerup");
        await click("Radio mute");
        assert.equal(radio.getState().muted, true);
        assert.equal(by("Radio mute").getAttribute("aria-pressed"), "true");
        assert.equal(by("Radio mute").hasAttribute("data-hud-held"), false);
        await point("Minimize radio", "pointerdown");
        await point("Minimize radio", "pointerup");
        await click("Minimize radio");
        assert.equal(minimizeCalls, 1);
        assert.equal(
          document.querySelector(".console-display").dataset.expanded,
          "true",
        );
        assert.equal(by("Minimize radio").hasAttribute("data-hud-held"), false);
        assert.equal(
          by("Expand climate"),
          null,
          "climate size is chosen on its own cockpit page",
        );
        assert.ok(document.querySelector(".climate-three-knobs"));
        const { unpackCabin } = await load(
          "store/input/protocol/cabinMasks.ts",
        );
        const before = unpackCabin(
          input.getState().input.cabin_mask ?? entity.cabin_mask,
        );
        await point("A/C", "pointerdown");
        assert.equal(by("A/C").dataset.hudHeld, "true");
        assert.equal(
          by("TEMP").hasAttribute("data-hud-held"),
          false,
          "a center-button press is not a dial turn",
        );
        await point("A/C", "pointerup");
        await click("A/C");
        const after = unpackCabin(input.getState().input.cabin_mask);
        assert.notEqual(after.ac, before.ac);
        assert.equal(after.temperatureC, before.temperatureC);
        assert.equal(by("A/C").hasAttribute("data-hud-held"), false);
        await point("Hazards", "pointerdown");
        await point("Hazards", "pointerup");
        await click("Hazards");
        assert.equal(by("Hazards").getAttribute("aria-pressed"), "true");
        assert.equal(by("Hazards").hasAttribute("data-hud-held"), false);
        await point("A/C", "pointerdown");
        await point("A/C", "pointerup", 502, window);
        assert.equal(
          by("A/C").dataset.hudHeld,
          "true",
          "another pointer cannot release this hold",
        );
        await point("A/C", "pointerup", 501, window);
        assert.equal(
          by("A/C").hasAttribute("data-hud-held"),
          false,
          "release outside the control clears its border",
        );
        for (const label of ["Radio mute", "A/C"]) {
          await point(label, "pointerdown");
          await point(label, "pointercancel");
          assert.equal(by(label).hasAttribute("data-hud-held"), false);
          await point(label, "pointerdown");
          await act(async () => window.dispatchEvent(new Event("blur")));
          assert.equal(by(label).hasAttribute("data-hud-held"), false);
          await point(label, "pointerdown");
          await act(async () => ui.setState({ overlay: "pause" }));
          assert.equal(by(label).hasAttribute("data-hud-held"), false);
          await act(async () => ui.setState({ overlay: null }));
        }
        await act(async () =>
          by("Radio mute").dispatchEvent(
            new dom.window.KeyboardEvent("keydown", {
              key: "Enter",
              code: "Enter",
              bubbles: true,
              cancelable: true,
            }),
          ),
        );
        assert.equal(by("Radio mute").dataset.hudHeld, "true");
        await act(async () =>
          window.dispatchEvent(
            new dom.window.KeyboardEvent("keyup", {
              key: "Enter",
              code: "Enter",
              bubbles: true,
              cancelable: true,
            }),
          ),
        );
        assert.equal(by("Radio mute").hasAttribute("data-hud-held"), false);
        assert.equal(radio.getState().muted, true);
        assert.equal(input.getState().input.throttle, 0);
        await act(async () => radio.setState({ muted: false }));
      },
    );
    await t.test(
      "holds add retained pressure, quick taps release for drifting, and the metal cap releases explicitly",
      async (t) => {
        const { ParkingBrakeControl } = await load(
          "ui/Cockpit/DriveControls.tsx",
        );
        await act(async () => input.getState().setParkingBrake(0));
        const previousSpeed = entity.speed;
        entity.speed = 0;
        await render(h(ParkingBrakeControl));
        let clock = performance.now();
        t.mock.method(performance, "now", () => clock);
        const later = window.setTimeout,
          clear = window.clearTimeout,
          timers = new Map();
        let id = 0;
        window.setTimeout = (fn, ms) => {
          timers.set(++id, { fn, ms });
          return id;
        };
        window.clearTimeout = (id) => timers.delete(id);
        const point = async (type) =>
          act(async () => {
            const event = new Event(type, { bubbles: true, cancelable: true });
            Object.assign(event, { pointerId: 41, button: 0, clientY: 100 });
            by("Parking brake").dispatchEvent(event);
          });
        const advance = async (ms) => {
          const entry = [...timers].find(
            ([, value]) => value.ms === 50 || value.ms === 230,
          );
          assert.ok(entry);
          timers.delete(entry[0]);
          clock += ms;
          await act(async () => {
            fresh();
            entry[1].fn();
          });
        };
        try {
          const gear = unpackCockpit(input.getState().input.cockpit_mask).gear;
          await point("pointerdown");
          await advance(330);
          assert.equal(input.getState().input.parking_brake, 0.25);
          await point("pointerup");
          await click("Parking brake");
          assert.equal(
            input.getState().input.parking_brake,
            0.25,
            "post-release click cannot clear pressure",
          );
          await point("pointerdown");
          await advance(240);
          await point("pointerup");
          assert.equal(
            input.getState().input.parking_brake,
            0.35,
            "a short pull adds pressure",
          );
          await point("pointerdown");
          await advance(780);
          await point("pointerup");
          assert.equal(input.getState().input.parking_brake, 1);
          assert.equal(timers.size, 0);
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).gear,
            gear,
          );
          assert.equal(
            document.querySelectorAll('.parking-levels [data-filled="true"]')
              .length,
            0,
          );
          assert.equal(document.querySelectorAll(".parking-crystal").length, 0);
          await act(async () =>
            prefs.getState().update({ parkingCrystals: true }),
          );
          assert.equal(document.querySelectorAll(".parking-crystal").length, 3);
          assert.equal(
            document.querySelectorAll('.parking-levels [data-filled="true"]')
              .length,
            3,
          );
          assert.equal(document.querySelector(".parking-pull-label"), null);
          assert.equal(input.getState().input.parking_brake, 1);
          await point("pointerdown");
          clock += 1;
          await point("pointerup");
          assert.equal(
            input.getState().input.parking_brake,
            0,
            "a quick tap releases full pressure for drifting",
          );
          await act(async () => input.getState().setParkingBrake(0.6));
          await click("Release parked brake");
          assert.equal(input.getState().input.parking_brake, 0);
          const key = (type) =>
            act(async () =>
              by("Parking brake").dispatchEvent(
                new dom.window.KeyboardEvent(type, {
                  code: "Space",
                  key: " ",
                  bubbles: true,
                  cancelable: true,
                }),
              ),
            );
          await key("keydown");
          await advance(240);
          await key("keyup");
          assert.equal(input.getState().input.parking_brake, 0.1);
          assert.equal(timers.size, 0);
          await point("pointerdown");
          await advance(240);
          await act(async () => window.dispatchEvent(new Event("blur")));
          assert.equal(timers.size, 0);
          assert.equal(input.getState().input.parking_brake, 0.2);
          assert.equal(document.querySelector('[data-hud-held="true"]'), null);
          assert.equal(input.getState().input.throttle, 0);
        } finally {
          entity.speed = previousSpeed;
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
      },
    );
    await t.test("moving lever pulses on taps, holds through a stop and unlocks on the next tap", async (t) => {
      const { ParkingBrakeControl } = await load("ui/Cockpit/DriveControls.tsx");
      const previousSpeed = entity.speed;
      entity.speed = 18;
      await act(async () => input.getState().setParkingBrake(0));
      await render(h(ParkingBrakeControl, { drift: true }));
      const packet = () => input.getState().input;
      const gear = unpackCockpit(packet().cockpit_mask).gear;
      let clock = 6_000, id = 0;
      t.mock.method(performance, "now", () => clock);
      const timers = new Map();
      t.mock.method(window, "setTimeout", (fn, ms) => {
        timers.set(++id, { fn, ms });
        return id;
      });
      t.mock.method(window, "clearTimeout", (key) => timers.delete(key));
      const advance = async (elapsed, delay) => {
        const entry = [...timers].find(([, timer]) => timer.ms === delay);
        assert.ok(entry, "expected timer " + delay);
        timers.delete(entry[0]);
        clock += elapsed;
        await act(async () => { fresh(); entry[1].fn(); });
      };
      const point = type => act(async () => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { pointerId: 52, button: 0, clientY: type === "pointermove" ? 15 : 100 });
        by("Parking brake").dispatchEvent(event);
      });
      const release = async () => {
        await point("pointerup");
        await point("lostpointercapture");
        await click("Parking brake");
      };
      try {
        // A click without pointer events sends one short pull and leaves
        // the selector and retained cable alone.
        const mask = packet().cockpit_mask;
        await click("Parking brake");
        assert.equal(packet().handbrake, 1);
        assert.equal(packet().cockpit_mask, mask);
        await advance(100, 100);
        assert.equal(packet().handbrake, 0);
        assert.equal(timers.size, 0);

        for (const ms of [181, 200]) {
          await point("pointerdown");
          assert.equal(packet().handbrake, 1);
          clock += ms;
          await release();
          assert.equal(packet().parking_brake, 0, "short pulls cannot latch");
          assert.equal(packet().handbrake, 0, "the generated click cannot repeat a tap");
          assert.equal(timers.size, 0);
        }
        await point("pointerdown");
        assert.equal(packet().handbrake, 1);
        clock += 13;
        await release();
        assert.equal(packet().handbrake, 1);
        await advance(47, 47);
        assert.equal(packet().handbrake, 0);
        assert.equal(packet().parking_brake, 0);
        for (const type of ["pointercancel", "lostpointercapture"]) {
          await point("pointerdown");
          clock += 80;
          await point(type);
          assert.equal(packet().handbrake, 0);
          assert.equal(packet().parking_brake, 0);
          assert.equal(timers.size, 0);
        }

        await point("pointerdown");
        await point("pointermove");
        assert.equal(packet().parking_brake, 0, "finger movement cannot change a moving pull");
        const samples = [];
        const unsubscribe = input.subscribe(({ input }) => samples.push([input.handbrake, input.parking_brake]));
        try {
          await advance(300, 250);
        } finally {
          unsubscribe();
        }
        assert.equal(packet().parking_brake, 0.5);
        assert.equal(packet().handbrake, 0);
        assert.ok(samples.every(([pulse, latch]) => pulse || latch), "no gap during handoff");
        entity.speed = 0;
        await advance(300, 50);
        await release();
        assert.equal(packet().parking_brake, 1);
        assert.equal(by("Parking brake").getAttribute("aria-pressed"), "true");
        assert.equal(timers.size, 0);
        await point("pointerdown");
        clock += 32;
        await release();
        assert.equal(packet().handbrake, 0);
        assert.equal(packet().parking_brake, 0);

        entity.speed = 18;
        await act(async () => fresh());
        await point("pointerdown");
        clock += 210;
        await release();
        assert.equal(packet().parking_brake, 0.35, "pointerup latches even before the first timer");
        // Crossing 8192 ms makes subtraction report 200.0000000000009 ms.
        clock = 8_000.005;
        await point("pointerdown");
        clock += 200;
        await release();
        assert.equal(packet().parking_brake, 0);
        assert.equal(packet().handbrake, 0, "unlocking at speed must not trigger a drift");
        assert.equal(unpackCockpit(packet().cockpit_mask).gear, gear);
        assert.equal(timers.size, 0);

        // Each reading is sampled separately. Adding 200 to 16200.005
        // rounds below the recorded release at 16400.005.
        clock = 16_200.005;
        await point("pointerdown");
        clock = 16_400.005;
        await release();
        assert.equal(packet().parking_brake, 0, "an exact tap cannot latch");
        assert.equal(packet().handbrake, 0);
        assert.equal(timers.size, 0);

        await point("pointerdown");
        clock += 200.005;
        await release();
        assert.equal(packet().parking_brake, 0.333, "even a 5 µs overrun must latch");
        await click("Parking brake");
        assert.equal(packet().parking_brake, 0);

        // A touch release can synthesize a click on the moving metal cap.
        await point("pointerdown");
        clock += 330;
        await point("pointerup");
        const cap = by("Release parked brake");
        const tapCap = () => act(async () => cap.dispatchEvent(Object.assign(
          new dom.window.MouseEvent("click", { bubbles: true, detail: 0 }),
          { pointerType: "touch" },
        )));
        await tapCap();
        assert.equal(packet().parking_brake, 0.55, "the same touch cannot release the latch");
        await act(async () => cap.dispatchEvent(new Event("pointerdown", { bubbles: true })));
        await tapCap();
        assert.equal(packet().parking_brake, 0);
        assert.equal(packet().handbrake, 0);
      } finally {
        entity.speed = previousSpeed;
      }
    });
    await t.test(
      "one ignition key progresses while held, tap stops, and release/pause returns START to ON",
      async () => {
        const { IgnitionSwitch } = await load("ui/Cockpit/IgnitionSwitch.tsx"),
          { unpackCabin } = await load("store/input/protocol/cabinMasks.ts"),
          { readIgnitionGesture } = await load("vehicles/cockpit/brzIgnition.ts");
        entity.vehicle_mask = 96;
        entity.cabin_mask = 4 | 4096;
        await act(async () =>
          input.getState().setInput({ cabin_mask: undefined }),
        );
        await render(h(IgnitionSwitch));
        assert.equal(
          document.querySelectorAll(".ignition-system button").length,
          1,
        );
        assert.equal(by("Hold to start engine"), null);
        const point = async (type, x = 0, y = 0) =>
          act(async () => {
            const e = new Event(type, { bubbles: true, cancelable: true });
            Object.assign(e, {
              pointerId: 52,
              button: 0,
              clientX: x,
              clientY: y,
            });
            document.querySelector(".ignition-cylinder").dispatchEvent(e);
          });
        const ignition = () =>
          unpackCabin(input.getState().input.cabin_mask).ignition;
        const later = window.setTimeout,
          clear = window.clearTimeout,
          timers = new Map();
        let id = 0;
        window.setTimeout = (fn, ms) => {
          timers.set(++id, { fn, ms });
          return id;
        };
        window.clearTimeout = (id) => timers.delete(id);
        const advance = async (ms) => {
          const entry = [...timers].find(([, t]) => t.ms === ms);
          assert.ok(entry);
          timers.delete(entry[0]);
          await act(async () => entry[1].fn());
        };
        try {
          await point("pointerdown");
          assert.equal(readIgnitionGesture().held, true);
          await point("pointermove", -2, 1);
          await advance(250);
          assert.equal(ignition(), 1);
          assert.equal(readIgnitionGesture().phase, 1);
          await advance(300);
          assert.equal(ignition(), 2);
          await advance(300);
          assert.equal(ignition(), 3);
          assert.equal(
            document.querySelector(".ignition-system").dataset.ignition,
            "START",
          );
          assert.equal(timers.size, 0);
          await point("pointerup");
          assert.equal(readIgnitionGesture().held, false);
          await click("Ignition key");
          assert.equal(ignition(), 2);
          await point("pointerdown");
          await point("pointerup");
          await click("Ignition key");
          assert.equal(ignition(), 0);
          assert.equal(input.getState().input.vehicleMask & 1, 0);
          await point("pointerdown");
          await advance(250);
          await advance(300);
          await advance(300);
          await act(async () => ui.setState({ overlay: "pause" }));
          assert.equal(ignition(), 2);
          assert.equal(timers.size, 0);
          assert.equal(readIgnitionGesture().held, false);
          await act(async () => ui.setState({ overlay: null }));

          await render(h(IgnitionSwitch, { native: true, push: true }));
          assert.ok(by("Engine start button"));
          assert.equal(document.querySelector(".ignition-cylinder svg"), null);
          await point("pointerdown");
          await advance(250);
          assert.deepEqual(readIgnitionGesture(), { held: true, phase: 3, push: true });
          assert.equal(ignition(), 3, "push buttons have no rotary detents");
          await point("pointercancel");
          assert.equal(readIgnitionGesture().held, false);
          assert.equal(ignition(), 2);
          await render(h(IgnitionSwitch));
          await act(async () => {
            entity.vehicle_mask = 97;
            entity.cabin_mask = 4 | 4096 | (2 << 10);
            fresh();
          });
          await point("pointerdown");
          await advance(250);
          assert.equal(
            ignition(),
            3,
            "running engine does not disable the key",
          );
          await point("pointerup");
          assert.equal(readIgnitionGesture().held, false);
          await click("Ignition key");
          assert.equal(ignition(), 2);
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
      },
    );
    await t.test(
      "stalk center feedback ends on release and cancellation without selecting the button",
      async () => {
        const { ColumnStalks } = await load("ui/Cockpit/ColumnStalks.tsx");
        await render(h(ColumnStalks));
        const { STALK_LAYOUTS } = await load("ui/Cockpit/stalks/geometry.ts");
        const cruise = by("Cruise control stalk").closest(".stalk-actuator");
        assert.equal(
          cruise.querySelector(".column-stalk-rod").style.width,
          `${STALK_LAYOUTS.cruise.reach}%`,
        );
        assert.equal(
          by("Lights and turn signal stalk")
            .closest(".stalk-actuator")
            .querySelector(".column-stalk-rod").style.width,
          `${STALK_LAYOUTS.lights.reach}%`,
        );
        for (const label of [
          "Cruise control stalk up",
          "Cruise control stalk down",
        ]) {
          const button = by(label);
          assert.ok(
            Math.abs(
              Math.hypot(
                parseFloat(button.style.left) - 50,
                parseFloat(button.style.top) - 50,
              ) - STALK_LAYOUTS.cruise.reach,
            ) < 1e-8,
            "direction targets keep their reachable radius",
          );
        }
        const point = async (label, type, id) =>
          act(async () => {
            const e = new Event(type, { bubbles: true, cancelable: true });
            Object.assign(e, {
              pointerId: id,
              button: 0,
              clientX: 100,
              clientY: 100,
            });
            by(label).dispatchEvent(e);
          });
        for (const [i, label] of [
          "Lights and turn signal stalk",
          "Wiper and washer stalk",
          "Cruise control stalk",
        ].entries()) {
          await point(label, "pointerdown", 100 + i);
          assert.equal(by(label).dataset.held, "true");
          await point(label, "pointerup", 100 + i);
          await click(label);
          assert.equal(by(label).dataset.held, "false");
          if (label === "Wiper and washer stalk") {
            assert.equal(ui.getState().overlay, "cockpit");
            assert.equal(ui.getState().cockpitTab, "wipers");
            // The cap now opens the full controls; return to driving before
            // the next control so this test does not leave a foreground owner.
            await act(async () => ui.getState().closeOverlay());
          }
        }
        await point("Cruise control stalk", "pointerdown", 104);
        await point("Cruise control stalk", "pointercancel", 104);
        assert.equal(by("Cruise control stalk").dataset.held, "false");
      },
    );
    await t.test(
      "HUD pointer controls never own the gas pedal and focused HUD cannot steal the driving brake key",
      async () => {
        const { DrivingHUD } = await load("ui/DrivingHUD.tsx"),
          { Keyboard } = await load("controls/Keyboard.ts");
        Object.defineProperty(document, "hasFocus", {
          configurable: true,
          value: () => true,
        });
        await act(async () => input.getState().releaseControls());
        await render(h("div", null, h(Keyboard), h(DrivingHUD)));
        await act(async () => by("Accelerate").focus());
        assert.equal(document.activeElement, by("Accelerate"));
        await act(async () => {
          const event = new Event("pointerdown", {
            bubbles: true,
            cancelable: true,
          });
          Object.assign(event, { pointerId: 71, button: 0, clientY: 100 });
          by("Parking brake").dispatchEvent(event);
          assert.equal(event.defaultPrevented, true);
        });
        assert.notEqual(document.activeElement, by("Accelerate"));
        assert.equal(input.getState().input.throttle, 0);
        assert.equal(by("Accelerate").getAttribute("aria-pressed"), "false");
        await act(async () => {
          const event = new Event("pointerup", {
            bubbles: true,
            cancelable: true,
          });
          Object.assign(event, { pointerId: 71, button: 0, clientY: 100 });
          by("Parking brake").dispatchEvent(event);
          by("Parking brake").click();
        });
        assert.equal(input.getState().input.throttle, 0);
        for (const label of [
          "Accelerate",
          "Parking brake",
          "Ignition key",
          "Radio play or pause",
        ]) {
          await act(async () => by(label).focus());
          const before = input.getState().input.cockpit_mask,
            key = input.getState().input.cabin_mask;
          await act(async () =>
            by(label).dispatchEvent(
              new dom.window.KeyboardEvent("keydown", {
                key: " ",
                code: "Space",
                bubbles: true,
                cancelable: true,
              }),
            ),
          );
          assert.equal(input.getState().input.brake, 1, label);
          assert.equal(input.getState().input.throttle, 0, label);
          assert.equal(input.getState().input.cockpit_mask, before);
          assert.equal(input.getState().input.cabin_mask, key);
          await act(async () =>
            by(label).dispatchEvent(
              new dom.window.KeyboardEvent("keyup", {
                key: " ",
                code: "Space",
                bubbles: true,
                cancelable: true,
              }),
            ),
          );
          assert.equal(input.getState().input.brake, 0);
        }
        await act(async () =>
          input.getState().setAnalogFromSource("keyboard", { throttle: 0.6 }),
        );
        await click("Parking brake 67 percent");
        assert.equal(
          input.getState().input.throttle,
          0.6,
          "parking must preserve intentional accelerator input",
        );
        await act(async () => input.getState().releaseControls());
      },
    );
    await t.test(
      "cruise and MIST retain contact while the washer hold cancels on release and pause",
      async () => {
        const { ColumnStalks } = await load("ui/Cockpit/ColumnStalks.tsx"),
          { WipersPanel } = await load("ui/Cockpit/panels/WipersPanel.tsx");
        await render(h("div", null, h(ColumnStalks), h(WipersPanel)));
        const point = async (label, type, id) =>
          act(async () => {
            const e = new Event(type, { bubbles: true, cancelable: true });
            Object.assign(e, {
              pointerId: id,
              button: 0,
              clientX: 100,
              clientY: 100,
            });
            by(label).dispatchEvent(e);
          });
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
          await point("Cruise control stalk up", "pointerdown", 81);
          const actuator = by("Cruise control stalk").closest(
            ".stalk-actuator",
          );
          assert.equal(actuator.dataset.detent, "1");
          const revision = unpackCockpit(
            input.getState().input.cockpit_mask,
          ).revision;
          const [timerId, timer] = [...timers][0];
          assert.equal(timer.ms, 350);
          timers.delete(timerId);
          await act(async () => timer.fn());
          assert.notEqual(
            unpackCockpit(input.getState().input.cockpit_mask).revision,
            revision,
          );
          assert.equal(actuator.dataset.detent, "1");
          await point("Cruise control stalk up", "pointerup", 81);
          assert.equal(actuator.dataset.detent, "0");
          assert.equal(timers.size, 0);
          await point("Wiper and washer stalk up", "pointerdown", 82);
          const mist = input.getState().input.cockpit_mask;
          assert.equal((mist >>> 24) & 15, 10, "up requests MIST");
          assert.equal(
            unpackCockpit(mist).washer,
            false,
            "single wipe never turns on the washer",
          );
          assert.equal(
            by("Wiper and washer stalk").closest(".stalk-actuator").dataset
              .detent,
            "1",
          );
          assert.equal(timers.size, 0, "holding MIST must not repeat the command");
          await act(async () => fresh());
          assert.equal(input.getState().input.cockpit_mask, mist);
          await point("Wiper and washer stalk up", "pointerup", 82);
          assert.equal(input.getState().input.cockpit_mask, mist, "release does not issue a second wipe");
          assert.equal(
            by("Wiper and washer stalk").closest(".stalk-actuator").dataset.detent,
            "0",
          );
          await point("Hold to wash windshield", "pointerdown", 83);
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).washer,
            true,
          );
          assert.equal(by("Hold to wash windshield").getAttribute("aria-pressed"), "true");
          assert.equal(timers.size, 0, "held washer needs no repeated timeout");
          await point("Hold to wash windshield", "pointerup", 83);
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).washer,
            false,
          );
          assert.equal(by("Hold to wash windshield").getAttribute("aria-pressed"), "false");
          await point("Hold to wash windshield", "pointerdown", 84);
          await point("Cruise control stalk up", "pointerdown", 85);
          assert.equal(actuator.dataset.detent, "1");
          assert.equal(timers.size, 1, "cruise repeat owns the only timeout");
          await act(async () => ui.setState({ overlay: "pause" }));
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).washer,
            false,
          );
          assert.equal(by("Hold to wash windshield").getAttribute("aria-pressed"), "false");
          assert.equal(actuator.dataset.detent, "0");
          assert.equal(timers.size, 0);
          await act(async () => ui.setState({ overlay: null }));
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
      },
    );
    await t.test(
      "signal stalk latches through Left / Off / Right while cruise springs back",
      async () => {
        const { ColumnStalks } = await load("ui/Cockpit/ColumnStalks.tsx"),
          { VehicleFlags: F } = await load(
            "store/input/protocol/inputMasks.ts",
          );
        await act(async () =>
          input
            .getState()
            .setInput({ vehicleMask: 97, cockpit_mask: undefined }),
        );
        await render(h(ColumnStalks));
        await click("Lights and turn signal stalk up");
        assert.ok(input.getState().input.vehicleMask & F.BLINKER_RIGHT);
        assert.equal(
          document.querySelector('[data-latched="true"]').dataset.detent,
          "1",
        );
        await click("Lights and turn signal stalk down");
        assert.equal(
          input.getState().input.vehicleMask &
            (F.BLINKER_LEFT | F.BLINKER_RIGHT),
          0,
        );
        await click("Lights and turn signal stalk down");
        assert.ok(input.getState().input.vehicleMask & F.BLINKER_LEFT);
        assert.equal(
          document.querySelector('[data-latched="true"]').dataset.detent,
          "-1",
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
          await click("Cruise control stalk up");
          const actuator = by("Cruise control stalk").closest(
            ".stalk-actuator",
          );
          assert.equal(actuator.dataset.detent, "1");
          const reset = [...timers.values()].find((t) => t.ms === 150);
          assert.ok(reset);
          await act(async () => reset.fn());
          assert.equal(actuator.dataset.detent, "0");
          assert.ok(input.getState().input.vehicleMask & F.BLINKER_LEFT);
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
      },
    );
    await t.test(
      "Drive and the touch shifter switch together on server confirmation",
      async () => {
        const { DriveControls, DriveGearControl } = await load(
          "ui/Cockpit/DriveControls.tsx",
        );
        entity.cockpit_mask = 192;
        entity.gear = 3;
        await act(async () => {
          prefs.getState().update({ shiftLayout: "automatic" });
          input.getState().setInput({ cockpit_mask: undefined });
          fresh();
        });
        await render(h("div", null, h(DriveControls), h(DriveGearControl, { dock: true })));
        const command = () => unpackCockpit(input.getState().input.cockpit_mask);
        const confirm = async (gear) => act(async () => {
          entity.cockpit_mask = (input.getState().input.cockpit_mask & 0xc0ffffff) >>> 0;
          entity.gear = gear;
          fresh();
        });
        assert.ok(by("Select drive"));
        await click("Manual transmission");
        assert.equal(command().automatic, false);
        assert.equal(command().gear, 3);
        assert.equal(by("Automatic transmission").getAttribute("aria-pressed"), "true");
        assert.equal(by("Shift up"), null);
        await confirm(3);
        assert.equal(by("Manual transmission").getAttribute("aria-pressed"), "true");
        assert.ok(by("Select gear 4"));
        assert.equal(by("Select drive"), null);
        assert.equal(by("Selected gear").textContent, "M3");
        await click("Shift up");
        assert.equal(command().gear, 4);
        assert.equal(command().automatic, false);
        await confirm(4);
        await click("Shift down");
        assert.equal(command().gear, 3);
        await confirm(3);
        await click("Automatic transmission");
        assert.equal(command().automatic, true);
        await confirm(3);
        assert.equal(by("Shift down"), null);
        assert.ok(by("Select drive"));
      },
    );
    await t.test(
      "gear slots are actions and follow automatic telemetry without a pressed highlight",
      async () => {
        const { DriveGearControl, ParkingBrakeControl } = await load(
          "ui/Cockpit/DriveControls.tsx",
        );
        prefs.getState().update({ shiftLayout: "h-pattern" });
        entity.cockpit_mask = 192;
        entity.gear = 3;
        await act(async () =>
          input.getState().setInput({ cockpit_mask: undefined }),
        );
        await render(
          h("div", null, h(DriveGearControl), h(ParkingBrakeControl)),
        );
        await click("Select gear 6");
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).gear,
          6,
        );
        assert.equal(
          document.querySelectorAll(".shift-slot[aria-pressed]").length,
          0,
        );
        await act(async () => {
          entity.cockpit_mask =
            (input.getState().input.cockpit_mask & 0xc0ffffff) >>> 0;
          entity.gear = 2;
          fresh();
        });
        assert.equal(by("Drag gear stick").style.left, "36%");
        assert.equal(by("Drag gear stick").style.top, "78%");
        await click("Parking brake 67 percent");
        assert.equal(
          by("Parking brake 67 percent").getAttribute("aria-pressed"),
          "true",
        );
        await click("Release parked brake");
        assert.equal(
          document.querySelectorAll('.parking-levels [data-filled="true"]')
            .length,
          0,
        );
        assert.equal(
          document.querySelectorAll(".shift-slot[aria-pressed]").length,
          0,
        );
        const { GearSelector } = await load(
          "ui/Cockpit/MechanicalControls.tsx",
        );
        await render(
          h(GearSelector, {
            automatic: true,
            gear: 0,
            disabled: false,
            pending: false,
          }),
        );
        await click("Select drive");
        assert.equal(
          (input.getState().input.cockpit_mask >>> 24) & 15,
          2,
          "PRND Drive engages automatic without requesting a temporary first-gear override",
        );
      },
    );
    await t.test(
      "playlist skip/replay/restart and volume reuse one audio owner",
      async (playlist) => {
        const radio = await load("store/radio/radioStore.ts"),
          descriptor = Object.getOwnPropertyDescriptor(globalThis, "Audio"),
          create = URL.createObjectURL,
          revoke = URL.revokeObjectURL;
        let count = 0,
          revoked = 0,
          element;
        class Player {
          paused = true;
          ended = false;
          volume = 1;
          currentTime = 0;
          constructor() {
            count++;
            element = this;
          }
          pause() {
            this.paused = true;
            this.onpause?.();
          }
          async play() {
            this.paused = false;
            this.onplay?.();
          }
        }
        Object.defineProperty(globalThis, "Audio", {
          configurable: true,
          value: Player,
        });
        URL.createObjectURL = () => `blob:track-${revoked}`;
        URL.revokeObjectURL = () => revoked++;
        try {
          const files = [
            "Artist - One.ogg",
            "Artist - Two.ogg",
            "Artist - Three.ogg",
          ].map((n) => new dom.window.File(["x"], n));
          await act(async () => radio.loadRadioFiles(files));
          assert.equal(radio.useRadioStore.getState().title, "One");
          assert.equal(radio.useRadioStore.getState().trackCount, 3);
          await playlist.test("expanded radio puts both dials and transport before the catalog", async () => {
            const { RadioPage } = await load("ui/Cockpit/panels/HudControlPages.tsx");
            await render(h(RadioPage));
            // Let Vite finish the lazy catalog import and React commit the Suspense boundary.
            await act(async () => {
              await load("ui/Cockpit/RadioCatalog.tsx");
              await new Promise(resolve => setImmediate(resolve));
            });
            const player = document.querySelector(".cockpit-radio-page").firstElementChild;
            assert.ok(player.matches(".cockpit-radio"));
            assert.ok(player.nextElementSibling.matches(".radio-catalog"));
            const display = by("Now playing");
            assert.equal(display.querySelector(".radio-station").textContent, "LOCAL AUDIO");
            assert.equal(display.querySelector("strong").textContent, "One");
            assert.ok(display.previousElementSibling.contains(by("Radio volume")));
            assert.ok(display.nextElementSibling.contains(by("Radio track dial")));
            const transport = display.nextElementSibling.nextElementSibling;
            assert.ok(transport.matches(".radio-transport"));
            assert.deepEqual(
              [...transport.querySelectorAll("button")].map(button => button.getAttribute("aria-label")),
              ["Radio previous track", "Radio play or pause", "Radio next track",
                "Radio restart track", "Volume down", "Radio mute", "Volume up", "Radio source"],
            );
            await click("Volume up");
            assert.equal(element.volume, .65);
            await click("Volume down");
            assert.equal(element.volume, .6);
            await click("Radio next track");
            assert.equal(display.querySelector("strong").textContent, "Two");
            assert.equal(by("Radio track dial").getAttribute("aria-valuenow"), "2");
            await click("Radio source");
            assert.ok(player.contains(by("Radio stations")));
          });
          assert.equal(radio.useRadioStore.getState().title, "Two");
          const { RadioPanel } = await load("ui/Cockpit/RadioPanel.tsx");
          await render(h(RadioPanel, { compact: true }));
          assert.ok(by("Radio power").closest(".radio-volume-dial"), "push the volume knob for power");
          await act(async () => radio.setRadioVolume(.45));
          element.currentTime = 17;
          await click("Radio power");
          assert.equal(by("Radio power").getAttribute("aria-checked"), "false");
          assert.equal(
            document.querySelector(".radio-display strong").textContent,
            "RADIO OFF",
          );
          assert.equal(element.paused, true);
          assert.equal(radio.useRadioStore.getState().playing, false);
          assert.equal(radio.useRadioStore.getState().trackCount, 3);
          assert.equal(
            element.currentTime,
            17,
            "power-off keeps the playback position",
          );
          assert.equal(by("Radio play or pause").disabled, true);
          assert.equal(
            by("Radio source").disabled,
            false,
            "files can be queued with power off",
          );
          assert.equal(
            localStorage.getItem("avenlab.radio.powered.v1"),
            "false",
          );
          await act(async () => {
            element.paused = false;
            element.onplay();
            element.ended = true;
            element.onended();
            await radio.toggleRadio();
            await radio.nextRadioTrack();
          });
          assert.equal(
            element.paused,
            true,
            "late play events cannot restart an off radio",
          );
          assert.equal(radio.useRadioStore.getState().title, "Two");
          element.ended = false;
          element.play = Player.prototype.play;
          await click("Radio power");
          assert.equal(element.currentTime, 17);
          assert.equal(radio.useRadioStore.getState().playing, true);
          assert.equal(by("Radio power").getAttribute("aria-checked"), "true");
          assert.equal(element.volume,.45,"power-on preserves the volume position");
          assert.equal(radio.useRadioStore.getState().muted,false,"power and mute stay separate");
          assert.equal(
            localStorage.getItem("avenlab.radio.powered.v1"),
            "true",
          );
          element.currentTime = 12;
          await act(async () => radio.previousRadioTrack());
          assert.equal(element.currentTime, 0);
          assert.equal(radio.useRadioStore.getState().title, "Two");
          await act(async () => radio.previousRadioTrack());
          assert.equal(radio.useRadioStore.getState().title, "One");
          element.currentTime = 8;
          await act(async () => radio.restartRadio());
          assert.equal(element.currentTime, 0);
          await act(async () => radio.setRadioVolume(0.25));
          assert.equal(element.volume, 0.25);
          await act(async () => radio.toggleRadioMute());
          assert.equal(element.volume, 0);
          await act(async () => radio.toggleRadioMute());
          assert.equal(element.volume, 0.25);
          assert.equal(count, 1);
          assert.equal(revoked, 2);
          const pending = [];
          element.play = () => {
            element.paused = false;
            element.onplay?.();
            return new Promise((resolve, reject) =>
              pending.push({ resolve, reject }),
            );
          };
          let first, second;
          await act(async () => {
            first = radio.loadRadioFiles(files);
            second = radio.nextRadioTrack();
          });
          assert.equal(pending.length, 2);
          await act(async () => {
            pending[1].resolve();
            await second;
            pending[0].reject(new Error("source replaced"));
            await first;
          });
          assert.equal(radio.useRadioStore.getState().playing, true);
          assert.equal(radio.useRadioStore.getState().message, "");
          assert.equal(radio.useRadioStore.getState().title, "Two");
          // Off while play() is pending must invalidate both promise completion
          // and a delayed media event, without dropping the local source queue.
          let opening;
          await act(async () => {
            opening = radio.nextRadioTrack();
          });
          const last = pending.at(-1);
          await act(async () => radio.setRadioPower(false));
          await act(async () => {
            last.resolve();
            await opening;
          });
          assert.equal(radio.useRadioStore.getState().playing, false);
          assert.equal(element.paused, true);
          assert.equal(radio.useRadioStore.getState().message, "");
          await act(async () => radio.loadRadioFiles(files));
          assert.equal(radio.useRadioStore.getState().powered, false);
          assert.equal(radio.useRadioStore.getState().title, "One");
          assert.equal(
            element.paused,
            true,
            "loading files must not restore power",
          );
          element.play = Player.prototype.play;
          await act(async () => radio.setRadioPower(true));
          assert.equal(radio.useRadioStore.getState().playing, true);
          assert.equal(count, 1, "power cycling reuses the same Audio owner");

          await click("Radio source");
          const stationMenu = by("Radio stations");
          const rap = [...stationMenu.querySelectorAll("button")].find(button => button.textContent === "Rap");
          await act(async () => rap.click());
          assert.equal(by("Radio source").getAttribute("aria-expanded"), "false");
          assert.equal(radio.useRadioStore.getState().stationId, "block-party");
          assert.match(element.src, /^\/audio\/radio\/.*\.(mp3|m4a)$/);
          assert.equal(localStorage.getItem("avenlab.radio.station.v1"), "block-party");
          const { dialMotion } = await load("ui/Cockpit/controlGeometry.ts");
          assert.equal(dialMotion(175, -169, 0, 15).ticks, 1);
          assert.equal(dialMotion(-175, 169, 0, 15).ticks, -1);
          const key = (label, code) => act(async () => by(label).dispatchEvent(
            new dom.window.KeyboardEvent("keydown", { key: code, bubbles: true, cancelable: true })));
          const firstSong = radio.useRadioStore.getState().credits.id;
          await key("Radio track dial", "ArrowRight");
          assert.notEqual(radio.useRadioStore.getState().credits.id, firstSong);
          element.currentTime = 40;
          await key("Radio track dial", "ArrowLeft");
          assert.equal(radio.useRadioStore.getState().credits.id, firstSong, "reverse skips instead of restarting");
          await key("Radio volume", "End");
          await key("Radio volume", "ArrowUp");
          assert.equal(radio.useRadioStore.getState().volume, 1);
          await key("Radio volume", "ArrowDown");
          assert.equal(radio.useRadioStore.getState().volume, .95);
          const tracks = new Set();
          const size = radio.useRadioStore.getState().trackCount;
          for (let i = 0; i < size; i++) {
            tracks.add(radio.useRadioStore.getState().credits.id);
            if (i < size - 1) await act(async () => radio.nextRadioTrack());
          }
          assert.equal(tracks.size, size, "every track plays before the station reshuffles");
          const lastTrack = radio.useRadioStore.getState().credits.id;
          await act(async () => {
            element.ended = true;
            element.onended();
            element.ended = false;
          });
          assert.notEqual(radio.useRadioStore.getState().credits.id, lastTrack);
          assert.equal(radio.useRadioStore.getState().trackIndex, 0);
          const nextSong = radio.useRadioStore.getState().credits.id;
          await key("Radio track dial", "ArrowLeft");
          assert.equal(radio.useRadioStore.getState().credits.id, lastTrack);
          await key("Radio track dial", "ArrowRight");
          assert.equal(radio.useRadioStore.getState().credits.id, nextSong);
          const { useSocialStore: social } = await load("store/social/socialStore.ts");
          const client = await load("net/socialClient.ts");
          const sent = [];
          client.setSocialConnection({ readyState: 1, send(data) {
            const req = JSON.parse(data);
            sent.push(req);
            client.receiveSocialResult({ request_id: req.request_id, ok: true, data: {} });
          } });
          const refresh = mine => act(async () => social.setState({ view: { profile: { id: "owner" },
            radio_ratings: { [nextSong]: { mine, hearts: 3, dislikes: 1 } } } }));
          await refresh(0);
          await click("Heart song");
          assert.equal(sent.at(-1).track, nextSong);
          assert.equal(sent.at(-1).vote, 1);
          await refresh(1);
          assert.equal(by("Heart song").getAttribute("aria-pressed"), "true");
          await click("Heart song");
          assert.equal(sent.at(-1).vote, 0);
          await click("Dislike song");
          assert.equal(sent.at(-1).vote, -1);
          assert.equal(radio.useRadioStore.getState().credits.id, nextSong);
          client.setSocialConnection(null);
          await click("Radio source");
          assert.equal(document.querySelectorAll(".radio-credits a").length, 2);
          await act(async () => radio.loadRadioFiles(files));
          assert.equal(radio.useRadioStore.getState().stationId, null);
          assert.equal(radio.useRadioStore.getState().credits, null);
          assert.equal(count, 1, "both sources use the same Audio owner");
        } finally {
          URL.createObjectURL = create;
          URL.revokeObjectURL = revoke;
          if (descriptor)
            Object.defineProperty(globalThis, "Audio", descriptor);
          else delete globalThis.Audio;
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
