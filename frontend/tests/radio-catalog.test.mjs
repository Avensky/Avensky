import test from "node:test";
import assert from "node:assert/strict";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";
import { JSDOM } from "jsdom";
import stations from "../src/store/radio/stations.json" with { type: "json" };
import media from "../scripts/radio-media.json" with { type: "json" };

test("full collections share the player and browse without loading Discovery or changing the tuned song", async () => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost" });
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
    Audio: class {
      paused = true;
      async play() { this.paused = false; this.onplay?.(); }
      pause() { this.paused = true; this.onpause?.(); }
      removeAttribute() { this.src = ""; }
      load() {}
    },
  };
  const previous = new Map();
  let server, root;
  try {
    for (const [key, value] of Object.entries(globals)) {
      previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    let previewLoads = 0;
    server = await createServer({
      plugins: [{ name: "count-review-loads", enforce: "pre", load(id) {
        if (id.split("?")[0].endsWith("/store/radio/previews.json")) previewLoads++;
      } }],
      mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
    });
    const load = path => server.ssrLoadModule("/src/" + path);
    const api = await load("store/radio/radioStore.ts");
    const { RadioCatalog } = await load("ui/Cockpit/RadioCatalog.tsx");
    const { catalogTrack, trackCategory } = await load("store/radio/lineup.ts");
    const state = api.useRadioStore.getState;
    const all = api.fullCollections.flatMap(s => s.tracks);
    assert.equal(api.fullCollections.length, 11);
    assert.equal(all.length, 90);
    assert.equal(new Set(all.map(t => t.id)).size, 90);
    assert.deepEqual(all.map(t => t.file).sort(), media.map(t => t.file).sort());
    for (const source of stations) {
      const group = api.fullCollections.find(s => s.label === source.label);
      assert.deepEqual(group.tracks.map(t => t.id), source.tracks.map(t => t.id));
      for (const song of group.tracks) {
        assert.equal(catalogTrack(song.id), song);
        assert.equal(trackCategory(song), source.label);
      }
      await api.playRadioStation(group.id);
      assert.equal(state().trackCount, group.tracks.length);
      for (let i = 0; i < group.tracks.length + 1; i++) {
        assert.ok(group.tracks.includes(state().credits));
        await api.nextRadioTrack();
      }
    }
    const before = state().credits;
    root = createRoot(document.querySelector("main"));
    await act(async () => root.render(h(RadioCatalog)));
    const button = text => [...document.querySelectorAll("button")].find(el => el.textContent === text);
    const click = element => act(async () => element.click());
    const status = () => document.querySelector(".catalog-pager [role=status]").textContent;
    const chooseGroup = async id => {
      const select = document.querySelector("select");
      select.value = id;
      await act(async () => select.dispatchEvent(new window.Event("change", {bubbles: true})));
    };
    assert.equal(status(), "1–24 of 90");
    assert.equal(document.querySelectorAll(".catalog-rows button").length, 24);
    assert.ok(button("Full tracks").matches(".menu-secondary-tabs [aria-selected=true]"));
    await click(button("Next"));
    assert.equal(status(), "25–48 of 90");
    const japan = api.fullCollections.find(s => s.label === "Japan");
    await chooseGroup(japan.id);
    assert.equal(status(), "1–15 of 15");
    assert.ok([...document.querySelectorAll(".catalog-rows small")].every(el => el.textContent.endsWith(" · Japan")));
    assert.equal(before, state().credits);
    const last = document.querySelector(".catalog-rows button:last-child");
    await click(last);
    assert.equal(state().credits, japan.tracks.at(-1));
    assert.equal(state().stationId, japan.id);
    assert.equal(state().previews, "idle");
    assert.equal(previewLoads, 0, "full tracks stay independent of the preview module");
    await act(async () => {
      button("Previews").click();
      await api.ensureRadioPreviews();
    });
    assert.equal(previewLoads, 1, "the first preview view loads the deferred metadata once");
    assert.equal(status(), "1–24 of 896");
    await click(button("Stations"));
    assert.equal(status(), "1–24 of 986");
    assert.equal(state().credits, japan.tracks.at(-1));
    for (const t of api.radioStations.flatMap(s => s.tracks)) assert.equal(catalogTrack(t.id), t);
    await click(button("Full tracks"));
    assert.equal(status(), "1–24 of 90");
    assert.equal(previewLoads, 1, "station and collection tabs reuse the catalog");
    await act(async () => api.setRadioPower(false));
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
