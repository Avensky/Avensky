import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, useRef } from "react";
import { createRoot } from "react-dom/client";

test("manual wiper controls preserve contact ownership and confirmed vehicle state", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', {
    url: "http://localhost/", pretendToBeVisual: true,
  });
  const old = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent,
    localStorage: dom.window.localStorage,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  // React's legacy input-event fallback is selected before the JSDOM globals.
  dom.window.HTMLElement.prototype.attachEvent = () => {};
  dom.window.HTMLElement.prototype.detachEvent = () => {};
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
  });
  let root;
  try {
    const load = (path) => server.ssrLoadModule("/src/" + path);
    const { useInputStore: input } = await load("store/input/inputStore.ts");
    const { useVehicleTelemetryStore: telemetry } = await load("store/telemetry/vehicleTelemetryStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { unpackCockpit } = await load("store/input/protocol/cockpitMasks.ts");
    const { useWiperMode: mode, selectWipers, setWiperInterval } = await load("ui/Cockpit/wiperMode.ts");
    const { WipersPanel } = await load("ui/Cockpit/panels/WipersPanel.tsx");
    const { ColumnStalks } = await load("ui/Cockpit/ColumnStalks.tsx");
    const { usePhysicalMenuPress, routePhysicalMenuPress } = await load("controls/physicalMenuPress.ts");
    const live = (patch = {}) => telemetry.setState({ data: {
      ...telemetry.getState().data, signal: "live", cockpitMask: 192, cabinMask: 0,
      config: { ...telemetry.getState().data.config, cockpitVersion: 7 }, ...patch,
    } });
    const request = () => unpackCockpit(input.getState().input.cockpit_mask);
    const by = (label) => document.querySelector(`[aria-label="${label}"]`);
    const render = async (Component, props) => act(async () => root.render(h(Component, props)));
    const click = async (label) => act(async () => by(label).click());
    const pointer = async (type, id = 4) => act(async () => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { pointerId: id, button: 0, clientX: 0, clientY: 0 });
      by("Hold to wash windshield").dispatchEvent(event);
    });
    const key = async (type, value, repeat = false) => act(async () => {
      by("Hold to wash windshield").dispatchEvent(new dom.window.KeyboardEvent(type, {
        key: value, code: value === " " ? "Space" : value, bubbles: true, cancelable: true, repeat,
      }));
    });
    root = createRoot(document.getElementById("root"));
    t.beforeEach(async () => act(async () => {
      root.render(null);
      input.getState().resetWorldControls();
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
      network.setState({ connected: true });
      mode.setState({ automatic: false, intervalSeconds: 3 });
      live();
    }));

    await t.test("intermittent delay is bounded and persists without a vehicle command or automatic-mode override", async () => {
      setWiperInterval(99);
      assert.equal(mode.getState().intervalSeconds, 10);
      setWiperInterval(-99);
      assert.equal(mode.getState().intervalSeconds, 2);
      setWiperInterval(NaN);
      assert.equal(mode.getState().intervalSeconds, 3);
      setWiperInterval(7.4);
      assert.equal(mode.getState().intervalSeconds, 7);
      assert.deepEqual(JSON.parse(localStorage.getItem("avensky:wipers")).state, { intervalSeconds: 7 });
      localStorage.setItem("avensky:wipers", JSON.stringify({ state: { intervalSeconds: "bad", automatic: true }, version: 0 }));
      await mode.persist.rehydrate();
      assert.equal(mode.getState().intervalSeconds, 3);
      assert.equal(mode.getState().automatic, false);
      assert.equal(input.getState().input.cockpit_mask, undefined);
    });

    await t.test("manual detents, rain assist and keyboard interval adjustment are separate", async () => {
      await render(WipersPanel);
      await click("Wipers intermittent");
      assert.equal(request().wipers, 1);
      assert.equal(mode.getState().automatic, false);
      assert.equal(by("Wipers intermittent").getAttribute("aria-pressed"), "true");
      assert.equal(document.querySelector(".wiper-window").dataset.speed, "0", "a request does not invent confirmation");
      const slider = by("Intermittent wiper pause");
      await act(async () => slider.focus());
      await act(async () => slider.dispatchEvent(new dom.window.KeyboardEvent("keydown", {
        key: "End", bubbles: true, cancelable: true,
      })));
      assert.equal(mode.getState().intervalSeconds, 10);
      await click("Automatic rain assist");
      assert.equal(mode.getState().automatic, true);
      assert.equal(request().wipers, 0);
      assert.equal(by("Intermittent wiper pause"), null);
      await click("Wipers low");
      assert.equal(mode.getState().automatic, false);
      assert.equal(request().wipers, 2);
    });

    await t.test("stalk up requests only MIST, down stops at HI, and the INT ring changes the delay", async () => {
      await render(ColumnStalks, { system: "wipers" });
      await click("Wiper and washer stalk up");
      assert.equal((input.getState().input.cockpit_mask >>> 24) & 15, 10);
      assert.equal(request().washer, false);
      assert.equal(request().wipers, 0);
      for (const expected of [1, 2, 3]) {
        await click("Wiper and washer stalk down");
        assert.equal(request().wipers, expected);
      }
      const high = input.getState().input.cockpit_mask;
      await click("Wiper and washer stalk down");
      assert.equal(input.getState().input.cockpit_mask, high, "HI must not wrap to OFF or emit a redundant request");
      await click("Wiper and washer stalk");
      assert.equal(ui.getState().cockpitTab, "wipers");
      assert.equal(ui.getState().overlay, "cockpit");
      await act(async () => selectWipers(1));
      const intermittent = input.getState().input.cockpit_mask;
      await click("Wiper and washer stalk");
      assert.equal(mode.getState().intervalSeconds, 4);
      assert.equal(input.getState().input.cockpit_mask, intermittent, "the interval ring is local tuning");
    });

    await t.test("washer hold ignores unrelated releases and clears on cancellation, keyup and blur", async () => {
      await render(WipersPanel);
      await pointer("pointerdown");
      assert.equal(request().washer, true);
      await pointer("pointerup", 99);
      assert.equal(request().washer, true);
      await pointer("pointercancel");
      assert.equal(request().washer, false);
      await key("keydown", " ");
      const held = input.getState().input.cockpit_mask;
      await key("keydown", " ", true);
      assert.equal(input.getState().input.cockpit_mask, held);
      await key("keyup", "Enter");
      assert.equal(request().washer, true);
      await key("keyup", " ");
      assert.equal(request().washer, false);
      await pointer("pointerdown");
      await act(async () => window.dispatchEvent(new Event("blur")));
      assert.equal(request().washer, false);
    });

    await t.test("stale capability, disconnect and page departure release the washer", async () => {
      await render(WipersPanel);
      await pointer("pointerdown");
      await act(async () => live({ signal: "stale" }));
      assert.equal(request().washer, false);
      assert.equal(by("Hold to wash windshield").disabled, true);
      await act(async () => live());
      await pointer("pointerdown");
      await act(async () => network.setState({ connected: false }));
      assert.equal(request().washer, false);
      await act(async () => network.setState({ connected: true }));
      await pointer("pointerdown");
      await act(async () => root.render(null));
      assert.equal(request().washer, false);
    });

    await t.test("controller A holds until release and assistive clicks have a bounded wash", async () => {
      function Rig() {
        const ref = useRef(null);
        usePhysicalMenuPress(ref);
        return h("section", { ref, "data-momentary-controls": true }, h(WipersPanel));
      }
      await render(Rig);
      await act(async () => by("Hold to wash windshield").focus());
      await act(async () => assert.equal(routePhysicalMenuPress(true), true));
      assert.equal(request().washer, true);
      await act(async () => routePhysicalMenuPress(false));
      assert.equal(request().washer, false);
      const later = window.setTimeout, clear = window.clearTimeout;
      const timers = new Map();
      let id = 0;
      window.setTimeout = (fn, ms) => { timers.set(++id, { fn, ms }); return id; };
      window.clearTimeout = (key) => timers.delete(key);
      try {
        await click("Hold to wash windshield");
        assert.equal(request().washer, true);
        const finish = [...timers.values()].find(timer => timer.ms === 400);
        assert.ok(finish, "an assistive click must not leave a latched washer");
        await act(async () => finish.fn());
        assert.equal(request().washer, false);
      } finally {
        window.setTimeout = later;
        window.clearTimeout = clear;
      }
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close();
    dom.window.close();
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
