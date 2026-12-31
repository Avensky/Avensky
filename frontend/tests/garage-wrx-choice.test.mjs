import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import {
  WRX_STI, factoryRally, fullRally, rallyKey, rallyParts, readRally, saveRally,
} from "../src/vehicles/cosmetics/wrxRallyChoice.ts";

const specC = "review-wrx-sti-spec-c";

test("WRX options are tied to one owner and donor, and corrupt settings leave the car stock", t => {
  assert.equal(rallyKey(specC, "a"), "");
  assert.equal(rallyKey(WRX_STI, null), "");
  const key = rallyKey(WRX_STI, "a");
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    setItem: storage.set.bind(storage), getItem: storage.get.bind(storage), removeItem: storage.delete.bind(storage),
  } });
  t.after(() => previous ? Object.defineProperty(globalThis, "localStorage", previous) : delete globalThis.localStorage);
  for (const invalid of ["{", "false", '{"lamps":true}', JSON.stringify({ ...fullRally, wheels: "false" })]) {
    storage.set(key, invalid);
    assert.deepEqual(readRally(key), factoryRally);
  }
  for (let mask = 0; mask < 32; mask++) {
    const choice = Object.fromEntries(rallyParts.map((part, i) => [part, !!(mask & (1 << i))]));
    saveRally(key, choice);
    assert.deepEqual(readRally(key), choice);
    assert.deepEqual(readRally(rallyKey(WRX_STI, "b")), factoryRally);
  }
  saveRally(key, factoryRally);
  assert.equal(storage.size, 0);
});

test("the Rally and patrol inspector updates the local car and portrait without resetting paint or tint", async () => {
  const dom = new JSDOM('<main></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const { window } = dom;
  const original = new Map();
  let vite, root;
  try {
    const globals = { window, IS_REACT_ACT_ENVIRONMENT: true };
    for (const key of ["document", "navigator", "HTMLElement", "HTMLSelectElement", "Event",
      "CustomEvent", "localStorage", "requestAnimationFrame", "cancelAnimationFrame"]) globals[key] = window[key];
    for (const [key, value] of Object.entries(globals)) {
      original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
    }
    const { createRoot } = await import("react-dom/client");
    vite = await createServer({ define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "review", paths: {} }) }, appType: "custom", logLevel: "error", cacheDir: "node_modules/.vite-wrx-choice",
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { useSocialStore } = await load("store/social/socialStore.ts");
    const { TrialPaint } = await load("vehicles/cosmetics/TrialPaint.tsx");
    const { useTrialPortraitKey } = await load("vehicles/cosmetics/useTrialPaint.ts");
    const { useWrxRallyChoice } = await load("vehicles/cosmetics/useWrxRally.ts");
    const { roadMetadata } = await load("vehicles/stagingTestVehicles.ts");
    const key = rallyKey(WRX_STI, "owner");
    const saved = { ...factoryRally, lamps: true };
    saveRally(key, saved);
    function Inspector({ id }) {
      const portrait = useTrialPortraitKey(id);
      const { choice } = useWrxRallyChoice(id);
      const remote = useWrxRallyChoice("");
      return h("section", null, h(TrialPaint, { id }),
        h("output", { "data-portrait": portrait }, JSON.stringify([choice, remote.choice])));
    }
    const get = selector => document.querySelector(selector);
    root = createRoot(get("main"));
    const show = (owner, id = WRX_STI) => act(async () => {
      useSocialStore.setState({ view: null, profileOwner: owner });
      root.render(h(Inspector, { id }));
    });
    const preset = text => act(async () => {
      [...document.querySelectorAll('[role="button"]')].find(el => el.textContent === text).click();
    });
    const checkCards = (label, count) => {
      const grid = get('[aria-label="'+label+'"]');
      assert.equal(grid.dataset.controllerColumns,"2");
      assert.equal(grid.childElementCount,count);
      for (const card of grid.children) {
        assert.ok(card.matches(".hero-portrait-card.kit-card[aria-pressed]"));
        assert.ok(card.querySelector(".vehicle-choice-art svg"));
      }
    };
    const options = () => JSON.parse(get("output").textContent);
    const portrait = () => get("output").dataset.portrait;
    const summary = () => get("summary");
    const select = (name, value) => act(async () => {
      const control = get('select[aria-label="' + name + '"]');
      control.value = value;
      control.dispatchEvent(new Event("change", { bubbles: true }));
    });

    window.history.replaceState({}, "", "/?vehicle-review=" + WRX_STI + "&rally=full");
    await show(null);
    assert.equal(summary()?.textContent,"Body paint");
    assert.equal(get("[data-rally-part]"),null);
    await select("Paint finish", "Matte");
    assert.equal(JSON.parse(localStorage.getItem("avensky.trialPaint.preview."+WRX_STI)).finish,"Matte");
    assert.equal(localStorage.getItem("avensky.trialPaint.1.owner."+WRX_STI),null);
    assert.deepEqual(options(), [fullRally, factoryRally]);
    assert.deepEqual(readRally(key), saved);
    assert.ok(portrait().includes("spoiler"));
    const { useGarageDiagnostics } = await load("game/preview/garageDiagnosticsStore.ts");
    const lights = () => useGarageDiagnostics.getState().tests[WRX_STI];
    const lampLayer = [...document.querySelectorAll("summary")].find(el => el.textContent.trim() === "Lights");
    const toggle = () => act(async () => {
      lampLayer.click();
      await new Promise(resolve => window.setTimeout(resolve, 10));
    });
    const beforeLights = portrait();
    await toggle();
    assert.equal(lights()?.lights, "low");
    for (const label of ["Brake lights", "Reverse lights", "Left"]) {
      await act(async () => [...document.querySelectorAll(".garage-diagnostics button")]
        .find(el => el.textContent === label).click());
    }
    assert.deepEqual([lights().brake, lights().reverse, lights().signal], [true, true, "left"]);
    assert.equal(portrait(), beforeLights);
    await toggle();
    assert.equal(lights(), undefined);
    assert.deepEqual(readRally(key), saved);
    await toggle();
    assert.equal(lights().reverse, false);
    await show("owner");
    assert.equal(lights(), undefined);
    assert.deepEqual(options(), [saved, factoryRally]);
    window.history.replaceState({}, "", "/");
    await show(null);
    assert.deepEqual(options(), [factoryRally, factoryRally]);
    await show("owner", specC);
    assert.equal(get("[data-rally-part]"), null);
    assert.deepEqual(options(), [factoryRally, factoryRally]);
    // All three sedans reuse this inspector. The preview belongs to
    // the current owner and must never be written into a saved finish.
    for (const id of ["review-camry-xv70-hybrid", "review-model-3-standard-source", "review-model-3-realistic-graphics"]) {
      await show("owner", id);
      const layer = [...document.querySelectorAll("summary")].find(el => el.textContent.trim() === "Lights");
      const look = portrait();
      await act(async () => {
        layer.click();
        await new Promise(resolve => window.setTimeout(resolve, 10));
      });
      const state = () => useGarageDiagnostics.getState().tests[id];
      assert.equal(state()?.lights, "low");
      for (const label of ["High beam", "Reverse lights", "Right", "Brake lights"]) {
        await act(async () => [...document.querySelectorAll(".garage-diagnostics button")]
          .find(el => el.textContent === label).click());
      }
      assert.deepEqual([state().lights, state().reverse, state().signal, state().brake], ["high", true, "right", true]);
      assert.equal(portrait(), look);
      await show("other", id);
      assert.equal(state(), undefined);
    }
    await show("owner", specC);
    const row = roadMetadata.get(WRX_STI);
    roadMetadata.set(WRX_STI, { ...row, sha256: "changed-export" });
    await show("owner");
    assert.equal(get("[data-rally-part]"), null);
    assert.deepEqual(options(), [factoryRally, factoryRally]);
    roadMetadata.set(WRX_STI, row);
    await show("owner");
    assert.deepEqual(options(), [saved, factoryRally]);
    await select("Paint finish", "Metallic");
    await select("Window tint", "bronze");
    const initial = portrait();
    await act(async () => summary().click());
    checkCards("Avensky Rally",2+rallyParts.length);
    await preset("Full kit");
    assert.deepEqual(options(), [fullRally, factoryRally]);
    assert.notEqual(portrait(), initial);
    const full = portrait();
    for (const part of rallyParts) {
      const toggle = get('[data-rally-part="' + part + '"]');
      assert.equal(toggle.getAttribute("aria-pressed"), "true");
      await act(async () => toggle.click());
      assert.deepEqual(readRally(key), { ...fullRally, [part]: false });
      assert.notEqual(portrait(), full);
      await act(async () => toggle.click());
      assert.equal(portrait(), full);
    }
    await show("other");
    assert.deepEqual(options(), [factoryRally, factoryRally]);
    await show("owner");
    assert.equal(portrait(), full);
    await preset("Factory");
    assert.deepEqual(options(), [factoryRally, factoryRally]);
    assert.equal(localStorage.getItem(key), null);
    assert.equal(get('[aria-label="Paint finish"]').value, "Metallic");
    assert.equal(get('[aria-label="Window tint"]').value, "bronze");
    // The two marked variants share the road inspector and portrait cache.
    // Neither switching owners nor scrolling between cars copies a kit.
    const sedan="review-camry-xv70-hybrid", suv="review-fortuner-sigma4";
    window.history.replaceState({}, "", "/?vehicle-review="+sedan+"&patrol=1");
    await show(null,sedan);
    assert.ok(portrait().includes("patrol"));
    await show("owner",sedan);
    assert.equal(summary().textContent,"Body kits");
    checkCards("Patrol equipment",2);
    assert.ok(!portrait().includes("patrol"));
    window.history.replaceState({}, "", "/");
    await show("owner",sedan);
    await select("Paint finish","Satin");
    const plain=portrait();
    await preset("City patrol");
    assert.ok(portrait().includes("patrol"));
    await show("owner",suv);
    assert.ok(!portrait().includes("patrol"));
    await preset("Patrol SUV");
    assert.ok(portrait().includes("patrol"));
    await show("other",suv);
    assert.ok(!portrait().includes("patrol"));
    await show("owner",sedan);
    assert.ok(portrait().includes("patrol"));
    await preset("Factory");
    assert.equal(plain,portrait());
    await show("owner",suv);
    assert.ok(portrait().includes("patrol"));
    await preset("Factory");
    globalThis.localStorage = undefined;
    await show("session");
    await preset("Full kit");
    await show("other");
    assert.deepEqual(options(), [factoryRally, factoryRally]);
    await show("session");
    assert.deepEqual(options(), [fullRally, factoryRally]);
  } finally {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key, old] of original) {
      if (old) Object.defineProperty(globalThis, key, old);
      else delete globalThis[key];
    }
  }
});

test("only a verified pair of replacements retires Spec C from normal menus", async () => {
  const { default: catalog } = await import("../scripts/pending-fleet.json", { with: { type: "json" } });
  const { default: [detail] } = await import("../scripts/staging-baja-detail.json", { with: { type: "json" } });
  const urls = [specC, WRX_STI, "review-tacoma-baja"].map(id => catalog.find(row => row.id === id).url);
  for (const omit of [null, detail.url, urls[1]]) {
    const paths = Object.fromEntries([...urls, detail.url].filter(url => url !== omit).map(url => [url, true]));
    const vite = await createServer({ configFile: false, logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: "review", paths }) } });
    try {
      const { showFleetChoice, availableFleet } = await vite.ssrLoadModule("/src/game/social/stagingFleet.ts");
      assert.ok(availableFleet().some(v => v.id === specC));
      assert.equal(showFleetChoice(specC), !!omit);
      assert.ok(showFleetChoice(specC, specC));
      for (const id of [WRX_STI, "review-tacoma-baja", "review-tacoma-trd-pro-2024"]) assert.ok(showFleetChoice(id));
    } finally { await vite.close(); }
  }
});
