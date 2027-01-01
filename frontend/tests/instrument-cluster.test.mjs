import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";

test("instrument scales, confirmed warning lamps and display power states", async (t) => {
  // Rendering fixtures stay live independently of host CPU/compilation time.
  // Explicit-time projection checks still cover the real 500ms stale boundary.
  t.mock.method(performance, "now", () => 1000);
  const dom = new JSDOM('<div id="root"></div>', {
    url: "http://localhost/",
    pretendToBeVisual: true,
  });
  const previous = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Event: dom.window.Event,
    localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule(`/src/${path}`);
    const geometry = await load("ui/Dashboard/gaugeGeometry.ts");
    const {
      MPH_TICKS,
      KPH_TICKS,
      MPH_TO_KPH,
      SPEED_START,
      SPEED_SWEEP,
      speedAngle,
    } = geometry;
    await t.test(
      "every 20 MPH interval has exactly four identical five-MPH divisions, including zero to twenty",
      () => {
        assert.equal(MPH_TICKS.length, 33);
        assert.deepEqual(
          MPH_TICKS.filter((t) => t.major).map((t) => t.value),
          [0, 20, 40, 60, 80, 100, 120, 140, 160],
        );
        for (let group = 0; group < 8; group++)
          assert.equal(
            MPH_TICKS.filter(
              (t) => t.value > group * 20 && t.value <= (group + 1) * 20,
            ).length,
            4,
          );
        const step = MPH_TICKS[1].angle - MPH_TICKS[0].angle;
        for (let i = 1; i < MPH_TICKS.length; i++)
          assert.ok(
            Math.abs(MPH_TICKS[i].angle - MPH_TICKS[i - 1].angle - step) <
              1e-12,
          );
      },
    );
    await t.test(
      "km/h is a rebuilt open zero-to-260 arc with uniform five-km/h ticks and no duplicate endpoints",
      () => {
        assert.equal(KPH_TICKS.length, 53);
        assert.deepEqual(
          KPH_TICKS.filter((t) => t.major).map((t) => t.value),
          Array.from({ length: 14 }, (_, i) => i * 20),
        );
        const step = KPH_TICKS[1].angle - KPH_TICKS[0].angle;
        for (let i = 1; i < KPH_TICKS.length; i++)
          assert.ok(
            Math.abs(KPH_TICKS[i].angle - KPH_TICKS[i - 1].angle - step) <
              1e-12,
          );
        assert.equal(KPH_TICKS[0].angle, SPEED_START);
        assert.ok(
          Math.abs(KPH_TICKS.at(-1).angle - SPEED_START - SPEED_SWEEP) < 1e-12,
        );
        assert.ok(SPEED_SWEEP < 2 * Math.PI);
        assert.ok(SPEED_SWEEP <= (4 * Math.PI) / 3);
        assert.equal(
          new Set(KPH_TICKS.map((t) => t.value)).size,
          KPH_TICKS.length,
        );
      },
    );
    await t.test(
      "both scales refer to the same needle speed rather than treating 160 MPH as exactly 260 km/h",
      () => {
        for (const tick of MPH_TICKS)
          assert.ok(
            Math.abs(tick.angle - speedAngle(tick.value * MPH_TO_KPH)) < 1e-12,
          );
        assert.ok(MPH_TICKS.at(-1).angle < KPH_TICKS.at(-1).angle);
        assert.ok(Math.abs(160 * MPH_TO_KPH - 257.49504) < 1e-9);
      },
    );
    const { displayPower } = await load("ui/Dashboard/dashboardModel.ts");
    await t.test(
      "cranking is driven by confirmed start telemetry, with no stale or offline amber displays",
      () => {
        assert.equal(
          displayPower({ signal: "live", engineOn: false, resourceMask: 0 }),
          "off",
        );
        assert.equal(
          displayPower({ signal: "live", engineOn: false, resourceMask: 1 }),
          "cranking",
        );
        assert.equal(
          displayPower({ signal: "live", engineOn: true, resourceMask: 0 }),
          "running",
        );
        assert.equal(
          displayPower({
            signal: "live",
            engineOn: false,
            resourceMask: 0,
            cabinMask: 16384 | (2 << 10),
          }),
          "on",
        );
        assert.equal(
          displayPower({
            signal: "live",
            engineOn: false,
            resourceMask: 0,
            cabinMask: 16384 | (1 << 10),
          }),
          "off",
        );
        for (const signal of ["waiting", "offline", "stale"])
          assert.equal(
            displayPower({ signal, engineOn: true, resourceMask: 1 }),
            "unavailable",
          );
      },
    );
    const { useNetworkStore: network } = await load(
      "store/session/networkStore.ts",
    );
    const { useVehicleConfigStore: configs, parseGaugeConfig } = await load(
      "store/session/vehicleConfigStore.ts",
    );
    await t.test(
      "key and dashboard agree that confirmed running wins over a leftover startup bit",
      async () => {
        const { engineDisplayState, syncStarterPulse } = await load(
          "ui/engineDisplayState.ts",
        );
        const data = { signal: "live", engineOn: true, resourceMask: 1 };
        assert.equal(engineDisplayState(data), "running");
        assert.equal(displayPower(data), "running");
        const a = document.createElement("div"),
          b = document.createElement("div");
        syncStarterPulse(a, 1000);
        syncStarterPulse(b, 1000);
        assert.equal(
          a.style.getPropertyValue("--starter-phase"),
          b.style.getPropertyValue("--starter-phase"),
        );
        assert.equal(a.style.getPropertyValue("--starter-period"), "230ms");
      },
    );
    const {
      useVehicleTelemetryStore: telemetry,
      updateVehicleTelemetry,
      projectVehicleTelemetry,
    } = await load("store/telemetry/vehicleTelemetryStore.ts");
    const { ClusterFlags } = await load("store/telemetry/clusterMasks.ts");
    const { default: Dashboard } = await load("ui/Dashboard/Dashboard.tsx");
    const { useInputStore: inputs } = await load("store/input/inputStore.ts");
    const { usePreferencesStore: prefs } = await load(
      "store/preferences/preferencesStore.ts",
    );
    const base = {
      id: "me",
      vehicle_id: "brz",
      speed: 0,
      rpm: 0,
      gear: 0,
      fuel: 25,
      temp: 85,
      condition: 1,
      boost_fraction: 1,
      vehicle_mask: 97,
      player_mask: 0,
      resource_mask: 0,
    };
    const calibrated = {
      max_speed: 80,
      hud: {
        telemetry_mask: 63,
        cockpit_controls: true,
        cluster_fields: 8191,
        max_rpm: 9000,
        redline_rpm: 7500,
        fuel_capacity_liters: 50,
        min_temp_c: 40,
        overheat_c: 110,
        critical_c: 130,
      },
    };
    await t.test(
      "unsupported, invalid and stale warning data is unavailable instead of an invented fault",
      () => {
        const config = parseGaugeConfig(calibrated);
        for (const cluster_mask of [undefined, -1, 1.25, NaN, Infinity, 65536])
          assert.equal(
            projectVehicleTelemetry(
              { ...base, cluster_mask },
              true,
              1000,
              1001,
              config,
            ).clusterMask,
            null,
          );
        assert.equal(
          projectVehicleTelemetry(
            { ...base, cluster_mask: 0 },
            true,
            1000,
            1001,
            config,
          ).clusterMask,
          0,
        );
        assert.equal(
          projectVehicleTelemetry(
            { ...base, cluster_mask: 65535 },
            true,
            1000,
            1501,
            config,
          ).clusterMask,
          null,
        );
      },
    );
    network.getState().setConnected(true);
    network.getState().setPlayerId("me");
    configs.getState().receive("me", calibrated);
    let tick = 0;
    const publish = async (overrides) =>
      act(async () => {
        network
          .getState()
          .setSnapshot(
            { tick: ++tick, entities: [{ ...base, ...overrides }] },
            performance.now(),
          );
        updateVehicleTelemetry();
      });
    await publish({});
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Dashboard)));
    const displays = () => document.querySelector(".gauge-displays");
    await t.test("the speed needle moves between LCD digits and units switch at the current speed", async () => {
      const originalUnit = prefs.getState().speedUnit;
      const lcd = () => document.querySelector('[data-readout="speed"]').textContent;
      const pointer = () => document.querySelector(".speedometer-wrapper .gauge-needle").style.transform;
      try {
        await act(async () => prefs.setState({ speedUnit: "mph" }));
        await publish({ speed: 26.70, rpm: 4400 });
        const before = pointer();
        assert.equal(lcd(), "60MPH");
        await publish({ speed: 26.74, rpm: 4400 });
        assert.notEqual(pointer(), before);
        assert.equal(lcd(), "60MPH");
        const needle = pointer();
        await act(async () => prefs.setState({ speedUnit: "kmh" }));
        assert.equal(lcd(), "96KM/H");
        assert.equal(pointer(), needle);
        await publish({ speed: 27.1, rpm: 4400 });
        assert.equal(lcd(), "98KM/H");
      } finally {
        await act(async () => prefs.setState({ speedUnit: originalUnit }));
        await publish({});
      }
    });

    await t.test(
      "the steering lamp accepts independent front suspension and EPS warnings",
      async () => {
        const { FRONT_SUSPENSION: front, REAR_SUSPENSION: rear, EPS_WARNING: eps } = ClusterFlags;
        assert.equal(front, 1 << 14);
        assert.equal(rear, 1 << 15);
        const gauges = (cluster_fields) =>
          parseGaugeConfig({ ...calibrated, hud: { ...calibrated.hud, cluster_fields } });
        assert.equal(gauges(8191 | front | rear).clusterFields, 8191 | front | rear);
        assert.equal(gauges(65536 | front).clusterFields, 0);
        const { ResourceLights } = await load("ui/Dashboard/InstrumentLights.tsx");
        const steering = async (cluster_mask, fields, now = 1001) => {
          const data = projectVehicleTelemetry({ ...base, cluster_mask }, true, 1000, now, gauges(fields));
          await act(async () => root.render(h(ResourceLights, {
            mask: data.clusterMask, fields: data.config.clusterFields, live: data.signal === "live",
            power: "running", absEnabled: true, tcsEnabled: true, cockpitMask: 0, resourceMask: 0,
          })));
          return document.querySelector('[data-lamp="Steering warning"]').getAttribute("aria-label");
        };
        try {
          assert.equal(await steering(front, front | rear), "Steering warning: on");
          assert.equal(await steering(0, front | rear), "Steering warning: off");
          assert.equal(await steering(rear, front | rear), "Steering warning: off");
          assert.equal(await steering(front, eps), "Steering warning: off");
          assert.equal(await steering(eps, eps), "Steering warning: on");
          assert.equal(await steering(front, front, 1501), "Steering warning: unavailable");
        } finally {
          await act(async () => root.render(h(Dashboard)));
        }
      },
    );
    await t.test(
      "FR-S launch icon, latched TRAC OFF and Sport are separate fuel/temp telltales",
      async () => {
        const beam = document.querySelector('[data-lamp="High beam"]');
        assert.equal(beam.style.left, "77%");
        assert.equal(beam.style.top, "54%");
        assert.equal(beam.style.color, "rgb(0, 107, 255)");
        const { ResourceLights } = await load(
          "ui/Dashboard/InstrumentLights.tsx",
        );
        const props = {
          mask: 0,
          fields: 8191,
          resourceMask: 0,
          power: "running",
          absEnabled: true,
          tcsEnabled: false,
          live: true,
        };
        const style = document.createElement("style");
        style.textContent = (await load("ui/Dashboard/dashboard.css?inline")).default;
        document.head.append(style);
        const sport = () => document.querySelector('.resource-lights [data-lamp="VSC mode"]');
        try {
          await act(async () =>
            root.render(
              h(ResourceLights, { ...props, cockpitMask: 16 | (1 << 14) }),
            ),
          );
          assert.equal(
            document.querySelector('[data-lamp="Launch traction off"]').dataset
              .active,
            "true",
          );
          assert.equal(
            document.querySelector('[data-lamp="TRAC OFF"]').dataset.active,
            "false",
          );
          assert.equal(sport().dataset.active, "true");
          assert.equal(window.getComputedStyle(sport()).color, "rgb(84, 245, 142)");
          assert.equal(window.getComputedStyle(sport()).opacity, "1");
          await act(async () =>
            root.render(
              h(ResourceLights, { ...props, cockpitMask: 16 | (1 << 15) }),
            ),
          );
          assert.equal(
            document.querySelector('[data-lamp="TRAC OFF"]').dataset.active,
            "true",
          );
          assert.equal(
            document.querySelector('[data-lamp="Launch traction off"]').dataset
              .active,
            "true",
          );
          assert.equal(
            document
              .querySelector('[data-lamp="TRAC OFF"]')
              .querySelectorAll("br").length,
            1,
          );
          assert.equal(sport().dataset.active, "true");
          for (const [cockpitMask, power, lit] of [
            [16, "on", true],
            [16, "cranking", true],
            [16, "running", true],
            [16, "off", false],
            [16, "unavailable", false],
            [null, "running", false],
            [0, "running", false],
            [32, "running", false],
            [48, "running", false],
          ]) {
            await act(async () =>
              root.render(h(ResourceLights, { ...props, tcsEnabled: true, cockpitMask, power })),
            );
            assert.equal(sport().getAttribute("aria-label"), `VSC SPORT: ${lit ? "on" : "off"}`);
            assert.equal(window.getComputedStyle(sport()).opacity, lit ? "1" : "0");
          }
          await act(async () =>
            root.render(
              h(ResourceLights, {
                ...props,
                tcsEnabled: true,
                live: false,
                cockpitMask: 16 | (1 << 15),
              }),
            ),
          );
          for (const name of ["TRAC OFF", "Launch traction off", "VSC mode"])
            assert.equal(
              document.querySelector(`[data-lamp="${name}"]`).dataset.active,
              "false",
            );
        } finally {
          style.remove();
          await act(async () => root.render(h(Dashboard)));
        }
      },
    );
    await t.test(
      "RPM has the lowered label and a wider lower speed display in place of the odometer",
      () => {
        assert.equal(
          document.querySelector(".gauge-rpm-unit").textContent,
          "RPMx1000",
        );
        const gear = document.querySelector('[data-readout="gear"] rect'),
          speed = document.querySelector('[data-readout="speed"] rect');
        assert.ok(
          +speed.getAttribute("y") >
            +gear.getAttribute("y") + +gear.getAttribute("height"),
        );
        assert.ok(+gear.getAttribute("width") < +speed.getAttribute("width"));
        assert.equal(
          document.querySelector(
            '.dashboard-speed [aria-label="Vehicle condition"]',
          ) !== null,
          true,
        );
        assert.equal(
          document.querySelector(".dashboard-heading button"),
          null,
          "assists are in Drive, not on the instruments",
        );
      },
    );
    await t.test(
      "the DOM contains the exact mathematical scale and a two-door icon following the adjacent RPM rim",
      () => {
        assert.equal(
          document.querySelectorAll('[data-scale="mph"] [data-tick]').length,
          Math.floor(parseGaugeConfig(calibrated).speedMaxKph / 1.609344 / 5) + 1,
        );
        assert.equal(
          document.querySelectorAll('[data-scale="kmh"] [data-tick]').length,
          parseGaugeConfig(calibrated).speedMaxKph / 5 + 1,
        );
        assert.equal(
          document.querySelector('[data-scale="kmh"] circle'),
          null,
          "no complete kilometer circle",
        );
        const door = document.querySelector('[data-lamp="Two-door open"]');
        assert.match(
          door.style.getPropertyValue("--lamp-icon"),
          /door-open-coupe\.svg/,
        );
        for (const lamp of document.querySelectorAll(
          ".speedometer-lights .instrument-lamp",
        ))
          assert.ok(
            parseFloat(lamp.style.left) > 75,
            "lamps follow the neighboring RPM rim, away from the speed hub",
          );
      },
    );
    await t.test(
      "only confirmed engine power illuminates displays, and crank/running/off transitions are reversible",
      async () => {
        assert.equal(displays().dataset.power, "running");
        assert.equal(
          document.querySelector('[data-readout="gear"] text:last-child')
            .textContent,
          "N",
        );
        await publish({ vehicle_mask: 96 });
        assert.equal(displays().dataset.power, "off");
        assert.equal(
          document.querySelector(".gauge-lcd-illumination").textContent,
          "",
        );
        await act(async () => inputs.getState().setInput({ vehicleMask: 97 }));
        assert.equal(
          displays().dataset.power,
          "off",
          "a requested engine bit does not confirm a running engine",
        );
        await publish({ vehicle_mask: 96, resource_mask: 1 });
        assert.equal(displays().dataset.power, "cranking");
        await publish({
          vehicle_mask: 97,
          resource_mask: 0,
          gear: 2,
          speed: 10,
        });
        assert.equal(displays().dataset.power, "running");
        assert.equal(
          document.querySelector('[data-readout="gear"] text:last-child')
            .textContent,
          "2",
        );
        await act(async () => network.getState().setConnected(false));
        await act(async () => updateVehicleTelemetry());
        assert.equal(displays().dataset.power, "unavailable");
        assert.equal(
          document.querySelector(".gauge-lcd-illumination").textContent,
          "",
        );
        network.getState().setConnected(true);
        network.getState().setPlayerId("me");
        configs.getState().receive("me", calibrated);
      },
    );
    await t.test(
      "dashboard uses saved brightness during cranking and returns to steady running even with a trailing STARTING bit",
      async () => {
        await act(async () =>
          prefs.getState().update({ dashboardBrightness: 0.65 }),
        );
        await publish({ vehicle_mask: 96, resource_mask: 1 });
        const dashboard = document.querySelector(".driving-dashboard");
        const gain = () =>
          Number(
            document
              .querySelector(".dashboard-cluster")
              .style.filter.match(/brightness\(([^)]+)\)/)[1],
          );
        assert.equal(dashboard.dataset.power, "cranking");
        assert.equal(gain(), 0.65);
        await publish({ vehicle_mask: 97, resource_mask: 1 });
        assert.equal(dashboard.dataset.power, "running");
        assert.equal(gain(), 0.65);
        await publish({ vehicle_mask: 96, resource_mask: 0 });
        assert.equal(dashboard.dataset.power, "off");
        assert.ok(Math.abs(gain() - 0.273) < 1e-12);
        await act(async () =>
          prefs.getState().update({ dashboardBrightness: 1 }),
        );
        await publish({});
        assert.equal(dashboard.dataset.power, "running");
        assert.equal(
          document.querySelector(".dashboard-cluster").style.filter,
          "none",
        );
      },
    );
    await t.test(
      "confirmed lamp bits change indicators independently, without changing the input mask",
      async () => {
        const before = inputs.getState().input.vehicleMask;
        await publish({
          cluster_mask:
            ClusterFlags.DOOR_OPEN |
            ClusterFlags.TIRE_PRESSURE_LOW |
            ClusterFlags.HIGH_BEAM,
        });
        for (const name of ["Two-door open", "Low tire pressure", "High beam"])
          assert.equal(
            document.querySelector(`[data-lamp="${name}"]`).dataset.active,
            "true",
          );
        assert.equal(
          document.querySelector('[data-lamp="Cruise control"]').dataset.active,
          "false",
        );
        assert.equal(inputs.getState().input.vehicleMask, before);
        await publish({ cluster_mask: ClusterFlags.CRUISE_ON });
        assert.equal(
          document.querySelector('[data-lamp="Two-door open"]').dataset.active,
          "false",
        );
        assert.equal(
          document.querySelector('[data-lamp="Cruise control"]').dataset.active,
          "true",
        );
      },
    );
    await t.test(
      "engine-off needle parking does not overwrite fuel or coolant telemetry, and both hubs remain symmetric inside the rim",
      async () => {
        const fuel = () => document.querySelector('[aria-label="Fuel"]'),
          temp = () =>
            document.querySelector('[aria-label="Coolant temperature"]');
        await publish({
          vehicle_mask: 96,
          resource_mask: 0,
          fuel: 25,
          temp: 100,
        });
        assert.equal(fuel().getAttribute("aria-valuenow"), "25");
        assert.equal(temp().getAttribute("aria-valuenow"), "212", "100 °C is displayed as 212 °F");
        assert.ok(
          parseFloat(
            fuel()
              .querySelector(".gauge-needle")
              .style.transform.match(/rotate\(([^d]+)/)[1],
          ) > 0,
          "fuel parks below E",
        );
        assert.equal(
          temp().querySelector(".gauge-needle").style.transform,
          "rotate(45deg)",
        );
        const hubF = fuel().querySelector(".gauge-hub"),
          hubT = temp().querySelector(".gauge-hub");
        assert.equal(hubF.getAttribute("cx"), hubT.getAttribute("cx"));
        assert.equal(+hubF.getAttribute("cy") + +hubT.getAttribute("cy"), 200);
        assert.equal(
          200 - +hubF.getAttribute("cx"),
          +hubF.getAttribute("cy"),
          "fuel pivot has equal top/right inset",
        );
        await publish({ vehicle_mask: 97, fuel: 50, temp: 40 });
        assert.equal(
          fuel().querySelector(".gauge-needle").style.transform,
          "rotate(-90deg)",
        );
        assert.equal(
          temp().querySelector(".gauge-needle").style.transform,
          "rotate(90deg)",
        );
      },
    );
    await t.test(
      "ultimate charge requires advertised server damage telemetry and never falls back to NOS or own condition loss",
      async () => {
        const config = parseGaugeConfig(calibrated);
        const data = {
          ...base,
          condition: 0.2,
          boost_fraction: 0.72,
          ultimate_fraction: 0.37,
        };
        assert.equal(
          projectVehicleTelemetry(data, true, 1000, 1001, config)
            .ultimateFraction,
          null,
        );
        const capable = { ...config, telemetryMask: 127 };
        for (const value of [undefined, NaN, Infinity])
          assert.equal(
            projectVehicleTelemetry(
              { ...data, ultimate_fraction: value },
              true,
              1000,
              1001,
              capable,
            ).ultimateFraction,
            null,
          );
        configs.getState().receive("me", {
          ...calibrated,
          hud: { ...calibrated.hud, telemetry_mask: 127 },
        });
        await publish(data);
        assert.equal(
          document
            .querySelector('[aria-label="Ultimate charge"]')
            .getAttribute("aria-valuenow"),
          "37",
        );
        assert.equal(
          document
            .querySelector(".resource-ring-hero .resource-ring-fill")
            .getAttribute("stroke-dashoffset"),
          "63",
        );
        assert.equal(
          document
            .querySelector('.dashboard-rpm [aria-label="NOS reserve"]')
            .getAttribute("aria-valuenow"),
          "72",
        );
        assert.equal(
          document
            .querySelector('.dashboard-speed [aria-label="Vehicle condition"]')
            .getAttribute("aria-valuenow"),
          "20",
        );
        assert.ok(
          document.querySelector(".fuel-temp-wrapper .resource-ring-hero"),
        );
        assert.equal(document.querySelector(".gauge-lcd-clock"), null);
        await publish({ ...data, condition: 0.1 });
        assert.equal(
          document
            .querySelector('[aria-label="Ultimate charge"]')
            .getAttribute("aria-valuenow"),
          "37",
        );
        configs.getState().receive("me", calibrated);
      },
    );
    await t.test(
      "frequent speed/RPM updates never mutate or rebuild the static scale faces",
      async () => {
        let changes = 0;
        const observer = new dom.window.MutationObserver(
          (records) => (changes += records.length),
        );
        for (const selector of [
          ".speedometer-face",
          ".revolutions-face",
          ".fuel-face",
          ".temperature-face",
        ])
          observer.observe(document.querySelector(selector), {
            attributes: true,
            childList: true,
            subtree: true,
            characterData: true,
          });
        try {
          for (let i = 0; i < 20; i++)
            await publish({ speed: i, rpm: 1000 + i * 100 });
          await Promise.resolve();
          assert.equal(changes, 0);
          assert.equal(telemetry.getState().data.rpm, 2900);
        } finally {
          observer.disconnect();
        }
      },
    );
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
