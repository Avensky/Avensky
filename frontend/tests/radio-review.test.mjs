import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { JSDOM } from "jsdom";

test("Discovery resumes, votes never reshuffle, and obsolete requests cannot play", async () => {
  const dom = new JSDOM("", { url: "http://localhost" });
  const saved = new Map();
  let element;
  const requests = [];
  const globals = {
    window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement,
    Audio: class {
      constructor() { element = this; this.paused = true; }
      async play() { this.paused = false; this.onplay?.(); }
      pause() { this.paused = true; this.onpause?.(); }
    },
  };
  let server;
  try {
    for (const [key, value] of Object.entries(globals)) {
      saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    }
    server = await createServer({
      mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
    });
    const api = await server.ssrLoadModule("/src/store/radio/radioStore.ts");
    const { useSocialStore } = await server.ssrLoadModule("/src/store/social/socialStore.ts");
    saved.set("fetch", Object.getOwnPropertyDescriptor(globalThis, "fetch"));
    globalThis.fetch = (url, { signal }) => new Promise(resolve => requests.push({ url, signal, resolve }));
    const state = api.useRadioStore.getState;
    const reply = i => requests[i].resolve(new Response("preview"));
    localStorage.setItem("avensky.radio.review896.v1.guest", "895");
    const first = api.tuneRadioStation("review-896");
    assert.equal(state().trackIndex, 895);
    assert.equal(state().trackCount, 896);
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /^\/__staging-assets\/[^/]+\/models\/radio-review\/review-[a-f0-9]{16}\.bin$/);
    const second = api.nextRadioTrack();
    assert.ok(requests[0].signal.aborted);
    reply(1);
    await second;
    assert.equal(state().trackIndex, 0);
    const active = element.src;
    assert.match(active, /^blob:/);
    reply(0);
    await first;
    assert.equal(element.src, active);
    assert.equal(localStorage.getItem("avensky.radio.review896.v1.guest"), "0");
    useSocialStore.setState({ view: { profile: { id: "driver" }, radio_ratings: {} } });
    useSocialStore.setState({ view: { profile: { id: "driver" }, radio_ratings: { [state().credits.id]: { mine: 1 } } } });
    assert.equal(state().trackCount, 896);
    const third = api.nextRadioTrack();
    assert.equal(state().trackIndex, 1);
    await api.setRadioPower(false);
    assert.ok(requests[2].signal.aborted);
    reply(2);
    await third;
    assert.equal(element.paused, true);
    assert.equal(state().playing, false);

    const discovery = api.radioStations.find(s => s.id === "review-896");
    const last = discovery.tracks.at(-1);
    const direct = api.tuneRadioStation(discovery.id, last.id);
    assert.equal(state().powered, true);
    assert.equal(state().credits.id, last.id);
    assert.equal(state().trackIndex, 895);
    reply(3);
    await direct;
    assert.equal(state().playing, true);
    const station = api.radioStations[0];
    const song = station.tracks[3];
    await api.tuneRadioStation(station.id, song.id);
    assert.equal(state().credits.id, song.id);
    assert.equal(requests.length, 4);
    await api.tuneRadioStation(station.id, station.tracks[1].id);
    assert.equal(state().credits.id, station.tracks[1].id);
    await api.tuneRadioStation(station.id, last.id);
    assert.equal(state().credits.id, station.tracks[1].id);
    await api.nextRadioTrack();
    assert.notEqual(state().credits.id, station.tracks[1].id);
  } finally {
    await server?.close();
    dom.window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
