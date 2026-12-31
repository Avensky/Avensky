import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";

test("cockpit requests use one packed input field and preserve menu/input ownership", async (t) => {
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
  dom.window.HTMLElement.prototype.scrollIntoView = () => {};
  dom.window.HTMLElement.prototype.getClientRects = function () {
    return this.hidden ? [] : [{ x: 0, y: 0, width: 30, height: 25 }];
  };
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
    cacheDir: "node_modules/.vite-cockpit-controls-test",
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path);
    const { unpackCockpit, reviseCockpit, cockpitStatus } = await load(
      "store/input/protocol/cockpitMasks.ts",
    );
    const { useInputStore: input } = await load("store/input/inputStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { canDrive, canNavigateMenu, routeMenuAction } = await load(
      "controls/inputRouting.ts",
    );
    const { useNetworkStore: network } = await load(
      "store/session/networkStore.ts",
    );
    const { useVehicleConfigStore: configs } = await load(
      "store/session/vehicleConfigStore.ts",
    );
    const { CockpitPanel } = await load("ui/Cockpit/CockpitPanel.tsx");
    // Refresh the authoritative receipt clock for each interaction; SSR compile
    // time must not accidentally turn a control test into the stale-signal test.
    t.beforeEach(async () => {
      const snapshot = network.getState().snapshot;
      if (snapshot)
        await act(async () => {
          network
            .getState()
            .setSnapshot(
              { ...snapshot, tick: snapshot.tick + 1 },
              performance.now(),
            );
          const { updateVehicleTelemetry } = await load(
            "store/telemetry/vehicleTelemetryStore.ts",
          );
          updateVehicleTelemetry();
        });
    });
    await t.test(
      "the cross-language golden packed word contains all requested states with a new revision",
      () => {
        const packed = reviseCockpit(
          8 << 16,
          {
            lights: 3,
            wipers: 2,
            assist: 1,
            automatic: false,
            gear: 5,
            parking: true,
            washer: false,
            cruiseEnabled: true,
            cruiseAction: 1,
          },
          2,
        );
        assert.equal(packed, 0xc2096a9b);
        assert.deepEqual(unpackCockpit(packed), {
          lights: 3,
          wipers: 2,
          assist: 1,
          automatic: false,
          gear: 5,
          parking: true,
          parkingStrength: 3,
          washer: false,
          cruiseEnabled: true,
          cruiseAction: 1,
          revision: 9,
        });
        assert.equal(
          unpackCockpit(reviseCockpit(255 << 16, {}, 0)).revision,
          0,
        );
        assert.equal(cockpitStatus(0x07000000).parkingActive, true);
        for (const level of [0, 1, 2, 3]) {
          const word = reviseCockpit(
            undefined,
            { parking: level > 0, parkingStrength: level },
            3,
          );
          assert.equal(unpackCockpit(word).parkingStrength, level);
          assert.equal(cockpitStatus((word & 0xc0ffffff) >>> 0).rejection, 0);
        }
      },
    );
    await t.test(
      "cockpit changes cannot erase steering/pedals, and release clears momentary washer/cruise while retaining parking",
      () => {
        input.getState().setInput({
          cockpit_mask: undefined,
          throttle: 0.7,
          steer: -0.3,
          brake: 0.2,
          handbrake: 0,
        });
        input.getState().setCockpit(
          {
            automatic: false,
            gear: 4,
            parking: true,
            washer: true,
            cruiseEnabled: true,
          },
          2,
        );
        assert.equal(input.getState().input.throttle, 0.7);
        assert.equal(input.getState().input.steer, -0.3);
        assert.equal(input.getState().input.brake, 0.2);
        input.getState().releaseControls();
        const state = unpackCockpit(input.getState().input.cockpit_mask);
        assert.equal(state.washer, false);
        assert.equal(state.cruiseAction, 3);
        assert.equal(state.parking, true);
        assert.equal(state.parkingStrength, 3);
        assert.equal(state.gear, 4);
        assert.equal(input.getState().input.throttle, 0);
        const released = input.getState().input;
        for (let i = 0; i < 120; i++) input.getState().releaseControls();
        assert.equal(
          input.getState().input,
          released,
          "a hidden tab must not emit fresh cockpit revisions every sender tick",
        );
        const valid = input.getState().input.cockpit_mask;
        for (const invalid of [NaN, Infinity, -1, 2 ** 32]) {
          input.getState().setInput({ cockpit_mask: invalid });
          assert.equal(input.getState().input.cockpit_mask, valid);
        }
      },
    );
    await t.test(
      "explicit traction and headlight shortcuts update the matching cockpit request instead of competing owners",
      () => {
        input.getState().setCockpit({ assist: 1 }, 1);
        input.getState().setVehicleFlag(64, true);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).assist,
          1,
        );
        input.getState().setVehicleFlag(64, false);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).assist,
          1,
        );
        input.getState().setVehicleFlag(2, true);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).lights,
          2,
        );
        input.getState().setVehicleFlag(2, false);
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).lights,
          0,
        );
      },
    );
    await t.test(
      "The main menu cannot open driving cockpit and opening it in Sandbox transfers navigation ownership",
      () => {
        ui.setState({
          screen: "main",
          overlay: null,
          isModeLoading: false,
        });
        ui.getState().openCockpit();
        assert.equal(ui.getState().overlay, null);
        ui.getState().setOverlay("cockpit");
        assert.equal(ui.getState().overlay, null);
        ui.setState({ screen: "sandbox" });
        ui.getState().openCockpit();
        assert.equal(ui.getState().overlay, "cockpit");
        assert.equal(canDrive(), false);
        assert.equal(canNavigateMenu(), true);
      },
    );
    await t.test("snapshot traction status bits cannot become cruise action requests", () => {
      input.getState().resetWorldControls();
      network.setState({ connected:true, playerId:"status-driver", snapshot:{tick:1,received_at_ms:performance.now(),entities:[{id:"status-driver",cockpit_mask:(1<<6)|(1<<7)|(1<<14)|(1<<15)}]} });
      input.getState().setCockpit({ lights:2 },6);
      const request=unpackCockpit(input.getState().input.cockpit_mask);
      assert.equal(request.cruiseAction,0);
      assert.equal(request.lights,2);
      assert.equal(cockpitStatus((1<<14)|(1<<15)).launchOff,true);
      assert.equal(cockpitStatus((1<<14)|(1<<15)).tractionLatchedOff,true);
      network.setState({connected:false,playerId:"",snapshot:null});
      input.getState().resetWorldControls();
    });
    const calibrated = {
      max_speed: 70,
      hud: {
        cockpit_controls: true,
        cockpit_version: 2,
        cluster_fields: 1548,
        telemetry_mask: 63,
      },
    };
    input.getState().setInput({ cockpit_mask: undefined });
    network.getState().setConnected(true);
    network.getState().setPlayerId("me");
    network.setState({ room_id: 7 });
    configs.getState().receive("me", calibrated);
    network.getState().setSnapshot(
      {
        tick: 1,
        entities: [
          {
            id: "me",
            vehicle_mask: 97,
            cockpit_mask: 192,
            cluster_mask: 0,
            speed: 0,
            rpm: 850,
            gear: 0,
            vehicle_id: "brz",
          },
        ],
      },
      performance.now(),
    );
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(CockpitPanel)));
    const button = (label) => document.querySelector(`[aria-label="${label}"]`);
    await t.test(
      "physical parking-brake and Sport buttons emit distinct packed commands",
      async () => {
        const { usePreferencesStore } = await load(
          "store/preferences/index.ts",
        );
        await act(async () =>
          usePreferencesStore.getState().update({ parkingCrystals: true }),
        );
        await act(async () => button("Parking brake 33 percent").click());
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).parking,
          true,
        );
        assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 3);
        await act(async () => button("Parking brake 67 percent").click());
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).parkingStrength,
          2,
        );
        await act(async () => button("VSC Sport").click());
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).assist,
          1,
        );
        assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 1);
      },
    );
    await t.test("TRAC toggles in Normal and uses the one-launch request only in Sport", async () => {
      const { VehicleFlags } = await load("store/input/protocol/inputMasks.ts");
      const { updateVehicleTelemetry } = await load("store/telemetry/vehicleTelemetryStore.ts");
      const confirm = async (selector, enabled, status = 0) => {
        const snapshot = network.getState().snapshot;
        const current = snapshot.entities[0];
        const revision = unpackCockpit(input.getState().input.cockpit_mask).revision;
        await act(async () => {
          network.getState().setSnapshot({
            ...snapshot, tick: snapshot.tick + 1,
            entities: [{
              ...current,
              vehicle_mask: enabled ? current.vehicle_mask | VehicleFlags.TCS : current.vehicle_mask & ~VehicleFlags.TCS,
              cockpit_mask: 192 | (selector << 4) | (revision << 16) | status,
            }],
          }, performance.now());
          updateVehicleTelemetry();
        });
      };
      const trac = button("Toggle TCS");
      const request = async (label, selector, enabled) => {
        await act(async () => button(label).click());
        const packet = input.getState().input;
        assert.equal(unpackCockpit(packet.cockpit_mask).assist, selector);
        assert.equal(Boolean(packet.vehicleMask & VehicleFlags.TCS), enabled);
      };
      await confirm(0, true);
      assert.match(trac.title, /stays as selected/);
      await request("Toggle TCS", 2, false);
      assert.equal(trac.getAttribute("aria-pressed"), "true", "wait for server confirmation");
      await confirm(2, false);
      assert.equal(trac.getAttribute("aria-pressed"), "false");
      assert.equal(trac.disabled, false, "manual off can be toggled back on");
      await request("Toggle TCS", 0, true);
      await confirm(0, true);
      await request("VSC Sport", 1, true);
      await confirm(1, true);
      assert.match(trac.title, /grip returns/);
      await request("Toggle TCS", 1, false);
      await confirm(1, false, 1 << 14);
      assert.equal(trac.getAttribute("aria-pressed"), "false");
      await confirm(1, true, 1 << 25);
      assert.equal(trac.getAttribute("aria-pressed"), "true", "Sport rearmed without a new command");
      await request("VSC Sport", 0, true);
      await confirm(0, true);
    });
    await t.test(
      "holding TRAC requests full off once, and the explicit action gives controller users the same state",
      async () => {
        const later = window.setTimeout,
          clear = window.clearTimeout,
          timers = new Map();
        let id = 0;
        window.setTimeout = (callback, ms) => {
          timers.set(++id, { callback, ms });
          return id;
        };
        window.clearTimeout = (id) => timers.delete(id);
        const pointer = async (type) =>
          act(async () => {
            const event = new Event(type, { bubbles: true });
            Object.assign(event, { pointerId: 1, button: 0 });
            button("Toggle TCS").dispatchEvent(event);
          });
        try {
          await pointer("pointerdown");
          assert.equal(timers.size, 1);
          const timer = [...timers.values()][0];
          assert.equal(timer.ms, 3100);
          await act(async () => timer.callback());
          const word = input.getState().input.cockpit_mask;
          assert.equal(unpackCockpit(word).assist, 3);
          await pointer("pointerup");
          await act(async () => button("Toggle TCS").click());
          assert.equal(
            input.getState().input.cockpit_mask,
            word,
            "release click cannot undo the completed hold",
          );
          await act(async () => {
            button("TRAC and VSC off").focus();
            routeMenuAction("activate");
          });
          assert.equal(
            unpackCockpit(input.getState().input.cockpit_mask).assist,
            3,
          );
          assert.equal(
            button("TRAC and VSC off").getAttribute("aria-pressed"),
            "false",
            "request must not invent confirmation",
          );
        } finally {
          window.setTimeout = later;
          window.clearTimeout = clear;
        }
      },
    );
    await t.test(
      "old cockpit calibration cannot silently turn a fractional brake request into full braking",
      async () => {
        await act(async () => {
          configs.getState().receive("me", {
            ...calibrated,
            hud: { ...calibrated.hud, cockpit_version: 1 },
          });
          const { updateVehicleTelemetry } = await load(
            "store/telemetry/vehicleTelemetryStore.ts",
          );
          updateVehicleTelemetry();
        });
        assert.equal(button("Parking brake").disabled, true);
        assert.equal(button("VSC Sport").disabled, true);
        await act(async () => {
          configs.getState().receive("me", calibrated);
          const { updateVehicleTelemetry } = await load(
            "store/telemetry/vehicleTelemetryStore.ts",
          );
          updateVehicleTelemetry();
        });
        assert.equal(button("Parking brake").disabled, false);
      },
    );
    await t.test(
      "controller tab navigation reaches stalks and emits their own modes, with B closing without handbrake leakage",
      async (t) => {
        // These actions share one live snapshot. Slow DOM work between tabs
        // must not age it past the 500 ms stale-input cutoff in this subtest.
        const now = performance.now();
        t.mock.method(performance, "now", () => now);
        await act(async () => {
          const snap = network.getState().snapshot;
          network
            .getState()
            .setSnapshot(
              { tick: snap.tick + 1, entities: snap.entities },
              performance.now(),
            );
          const { updateVehicleTelemetry } = await load(
            "store/telemetry/vehicleTelemetryStore.ts",
          );
          updateVehicleTelemetry();
        });
        await act(async () => routeMenuAction("next_tab"));
        assert.equal(ui.getState().cockpitTab, "camera");
        assert.ok(button("Field of view"), "field of view is reachable on entering Camera");
        await act(async () => routeMenuAction("next_tab"));
        assert.equal(ui.getState().cockpitTab, "lights");
        await act(async () => button("Lights high").click());
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).lights,
          3,
        );
        await act(async () => routeMenuAction("next_tab"));
        assert.equal(ui.getState().cockpitTab, "brightness");
        await act(async () => routeMenuAction("previous_tab"));
        await act(async () => button("Select wipers stalk").click());
        assert.equal(ui.getState().cockpitTab, "wipers");
        await act(async () => button("Wipers low").click());
        assert.equal(
          unpackCockpit(input.getState().input.cockpit_mask).wipers,
          2,
        );
        await act(async () => routeMenuAction("back"));
        assert.equal(ui.getState().overlay, null);
        assert.equal(input.getState().input.handbrake, 0);
      },
    );
    await t.test("truck controls show confirmed shifts and keep the previous setting on refusal", async () => {
      const { TrailControls } = await load("ui/Cockpit/TrailControls.tsx");
      const { useVehicleTelemetryStore: telemetry } = await load("store/telemetry/vehicleTelemetryStore.ts");
      const { setSocialConnection, receiveSocialResult } = await load("net/socialClient.ts");
      const requests = [];
      setSocialConnection({ readyState: 1, send: raw => requests.push(JSON.parse(raw)) });
      const select = label => Array.from(document.querySelectorAll("button")).find(b => b.textContent === label);
      const reply = async data => {
        const request = requests.shift();
        assert.equal(request.action, "trail_drive");
        assert.equal(request.vehicle, "sierra");
        await act(async () => receiveSocialResult({ request_id: request.request_id, ...data }));
        return request.setting;
      };
      await act(async () => root.render(null));
      network.setState({ connected: true, room_id: 9, playerId: "driver" });
      const vehicle = vehicleId => telemetry.setState(s => ({ data: { ...s.data, vehicleId } }));
      vehicle("SIERRA");
      await act(async () => root.render(h(TrailControls)));
      await reply({ ok: true, data: { setting: { range: "Auto", lock: "Off" } } });
      assert.ok(select("Both").disabled);
      await act(async () => select("4L").click());
      assert.equal(select("Auto").getAttribute("aria-pressed"), "true");
      await reply({ ok: false, message: "Stop first" });
      assert.match(document.body.textContent, /Stop first/);
      await act(async () => select("4H").click());
      const high = { range: "4H", lock: "Off" };
      assert.deepEqual(await reply({ ok: true, data: { setting: high } }), high);
      await act(async () => select("Rear").click());
      const rear = { range: "4H", lock: "Rear" };
      assert.deepEqual(await reply({ ok: true, data: { setting: rear } }), rear);
      assert.equal(select("Rear").getAttribute("aria-pressed"), "true");
      const reading = (resourceMask, signal = "live") => act(async () => {
        telemetry.setState(s => ({ data: { ...s.data, signal, resourceMask } }));
      });
      await reading(512);
      assert.match(document.querySelector('[role="status"]').textContent, /4WD binding.*release the throttle/);
      assert.match(document.body.textContent, /Select Auto for paved roads/);
      await reading(512, "stale");
      assert.doesNotMatch(document.body.textContent, /4WD binding/);
      await reading(512);
      await reading(0);
      assert.match(document.querySelector('[role="status"]').textContent, /loose surfaces/);
      await reading(512);
      assert.equal(requests.length, 0, "telemetry does not poll or shift the transfer case");
      await act(async () => select("Auto").click());
      const auto = { range: "Auto", lock: "Off" };
      assert.deepEqual(await reply({ ok: true, data: { setting: auto } }), auto);
      assert.doesNotMatch(document.body.textContent, /4WD binding/, "confirmed Auto supersedes the last 4H sample");
      await reading(0);
      await act(async () => vehicle("BRZ"));
      assert.equal(select("4H"), undefined);
      setSocialConnection(null);
    });
    await t.test("roadside assistance keeps consent, winching and payout hints tied to dispatch", async () => {
      const { RoadsideControls } = await load("ui/Cockpit/RoadsideControls.tsx");
      const { useVehicleTelemetryStore: telemetry } = await load("store/telemetry/vehicleTelemetryStore.ts");
      const { setSocialConnection, receiveSocialResult } = await load("net/socialClient.ts");
      const requests = [];
      setSocialConnection({ readyState: 1, send: raw => requests.push(JSON.parse(raw)) });
      const select = label => Array.from(document.querySelectorAll("button")).find(b => b.textContent === label);
      const press = async label => act(async () => select(label).click());
      const idle = { psi: 35, depth: 0, near: false, eta: null, hailed: false, phase: "idle",
        can_assist: false, rescue_distance: null, can_call: false };
      const reply = async (command, patch, index = 0) => {
        const [request] = requests.splice(index, 1);
        assert.equal(request.action, "roadside");
        assert.equal(request.world, 12);
        assert.equal(request.command, command);
        assert.equal(request.target, undefined);
        await act(async () => receiveSocialResult({ request_id: request.request_id, ok: true, data: { ...idle, ...patch } }));
      };
      const original = window.setInterval;
      let refresh;
      await act(async () => root.render(null));
      network.setState({ connected: true, room_id: 12, playerId: "helper" });
      telemetry.setState(s => ({ data: { ...s.data, vehicleId: "SIERRA" } }));
      try {
        window.setInterval = fn => { refresh = fn; return 123; };
        await act(async () => root.render(h(RoadsideControls)));
        await press("Tires & roadside assistance");
        await reply("status", { phase: "unknown" });
        assert.equal(select("Call tow"), undefined);
        await press("Retry dispatch");
        await reply("status", { can_assist: true, rescue_distance: 14 });
        assert.equal(select("Call tow").disabled, true);
        assert.match(document.body.textContent, /14 m/);
        assert.match(document.body.textContent, /Eligible rescues earn 50 AVB/);
        refresh();
        await press("Assist driver");
        await reply("assist", { phase: "helping" }, 1);
        assert.match(document.body.textContent, /Hold the brake/);
        refresh();
        await reply("status", { can_call: true });
        assert.ok(select("Release winch"), "late idle poll cannot overwrite a rescue");
        await reply("status", { phase: "helping" });
        await press("Release winch");
        await reply("cancel", { depth: 0.85, can_call: true });
        assert.equal(select("Yell for tow").disabled, true);
        await press("Call tow");
        await reply("call", { phase: "waiting", eta: 15, near: true });
        assert.match(document.body.textContent, /spawn in 15s/);
        refresh();
        await reply("status", { phase: "waiting", eta: 42, near: true,
          dispatch: { id: 2, x: -370, z: -265, eta: 17 } });
        assert.match(document.body.textContent, /Tow truck arriving in about 17s/);
        assert.match(document.body.textContent, /spawn in 42s/);
        await press("Yell for tow");
        await reply("hail", { phase: "attaching", eta: 12, hailed: true });
        assert.match(document.body.textContent, /Connecting the winch/);
        assert.doesNotMatch(document.body.textContent, /Tow truck arriving/);
        refresh();
        await reply("status", { phase: "pulling", eta: 8 });
        assert.match(document.body.textContent, /Release the brakes/);
        assert.equal(select("Assist driver"), undefined);
        await press("Cancel tow");
        await reply("cancel", {});
        assert.equal(select("Assist driver").disabled, true);
        await act(async () => telemetry.setState(s => ({ data: { ...s.data, vehicleId: "BRZ" } })));
        await press("Tires & roadside assistance");
        await reply("status", {});
        assert.equal(select("Assist driver"), undefined);
        refresh();
        await reply("status", { righting: { ticket: "road-17", meters: 5 } });
        await press("Right vehicle · 5 m");
        assert.equal(requests[0].id, "road-17", "a nearby driver can right only the advertised call");
        await reply("right", {});
        assert.equal(select("Right vehicle · 5 m"), undefined);
        refresh();
        await reply("status", { righting: { ticket: "", meters: 6 } });
        assert.equal(select("Right vehicle · 6 m"), undefined, "malformed offers fail closed");
        await press("Retry dispatch");
        await reply("status", { overturned: true, can_call: true });
        assert.match(document.body.textContent, /nearby bystander/);
        await press("Call tow");
        await reply("call", { overturned: true, phase: "waiting", eta: 12 });
        assert.match(document.body.textContent, /Recovery in 12s/);
        assert.doesNotMatch(document.body.textContent, /Fallback to spawn/);
        assert.equal(requests.length, 0);
      } finally {
        window.setInterval = original;
        setSocialConnection(null);
      }
    });
    await t.test("hydraulics bind to the current driver, confirm poses and never replay a hop", async () => {
      const { HydraulicControls } = await load("ui/Cockpit/HydraulicControls.tsx");
      const { useVehicleTelemetryStore: telemetry } = await load("store/telemetry/vehicleTelemetryStore.ts");
      const { setSocialConnection, receiveSocialResult } = await load("net/socialClient.ts");
      const sent = [];
      const connect = () => setSocialConnection({ readyState: 1, send: raw => sent.push(JSON.parse(raw)) });
      const select = label => [...document.querySelectorAll("button")].find(b => b.textContent === label);
      const press = label => act(async () => select(label).click());
      const reading = (vehicleId, speedKph = 0, signal = "live") => act(async () =>
        telemetry.setState(s => ({ data: { ...s.data, vehicleId, signal, speedKph } })));
      const take = (vehicle, command) => {
        const next = sent.shift();
        assert.equal(next.action, "hydraulics");
        assert.deepEqual([next.world, next.vehicle, next.command], [9, vehicle, command]);
        return next.request_id;
      };
      const reply = (request_id, mode, cooldown = 0) => act(async () =>
        receiveSocialResult({ request_id, ok: true, data: { mode, cooldown } }));
      await act(async () => root.render(null));
      connect();
      network.setState({ connected: true, room_id: 9, playerId: "driver" });
      await reading("GT86");
      try {
        await act(async () => root.render(h(HydraulicControls)));
        assert.equal(sent.length, 0);
        for (const car of ["enforcer", "charger70", "ae86", "timecar", "stage-supra-1998"]) {
          await reading(car.toUpperCase());
          await reply(take(car, "status"), "level");
          assert.equal(select("Front hop"), undefined);
          await press("Lean right");
          await reply(take(car, "right"), "right");
          assert.equal(select("Lean right").getAttribute("aria-pressed"), "true");
          assert.equal(sent.length, 0);
        }
        for (const car of ["mini", "cx30", "fortuner", "landcruiser", "sierra", "supra", "skyline34", "interceptor"]) {
          await reading(car.toUpperCase());
          await reply(take(car, "status"), "level");
          assert.equal(select("Front hop").disabled, false);
          await press("Lean left");
          await reply(take(car, "left"), "left");
          assert.equal(select("Front hop").disabled, true);
        }
        await reading("BRZ");
        await reply(take("brz", "status"), null);
        assert.equal(select("Front hop"), undefined);
        await reading("CAMARO");
        await reply(take("camaro", "status"), "front");
        assert.ok(select("Front hop").disabled);
        await press("Lean right");
        assert.equal(select("Front up").getAttribute("aria-pressed"), "true");
        await reply(take("camaro", "right"), "right");
        await reading("CAMARO", 30);
        assert.ok(select("Level").disabled);
        await reading("CAMARO", 0, "stale");
        assert.ok(select("Level").disabled);
        await reading("CAMARO");
        await press("Level");
        await reply(take("camaro", "level"), "level");
        await act(async () => { select("Front hop").click(); select("Front hop").click(); });
        await reply(take("camaro", "hop"), "level", 2);
        assert.ok(select("Front hop").disabled);
        assert.equal(sent.length, 0);
        await press("Rear up");
        const old = take("camaro", "rear");
        await reading("BRZ");
        await reply(take("brz", "status"), "level");
        await reply(old, "rear");
        assert.equal(select("Level").getAttribute("aria-pressed"), "true");
        await press("Front hop");
        const pending = take("brz", "hop");
        await act(async () => { network.setState({ connected: false }); setSocialConnection(null); });
        assert.equal(select("Front hop"), undefined);
        connect();
        await act(async () => network.setState({ connected: true, playerId: "rebound" }));
        await reply(take("brz", "status"), "left");
        await reply(pending, "level", 2);
        assert.equal(select("Lean left").getAttribute("aria-pressed"), "true");
        await press("Level");
        await act(async () => receiveSocialResult({ request_id: take("brz", "level"), ok: false, message: "Stop first" }));
        assert.match(document.body.textContent, /Stop first/);
        await press("Refresh");
        await reply(take("brz", "status"), "invalid");
        assert.ok(select("Front hop").disabled);
        assert.equal(sent.length, 0);
      } finally {
        await act(async () => root.render(null));
        setSocialConnection(null);
      }
    });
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
