import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { JSDOM } from "jsdom";
import { radioAudio } from "./helpers/radioAudio.mjs";

test("Discovery resumes, votes never reshuffle, and obsolete requests cannot play", async t => {
  const dom = new JSDOM("", { url: "http://localhost" });
  const saved = new Map();
  let element;
  const requests = [];
  const globals = {
    window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement,
    Audio: radioAudio(deck => { element = deck; }),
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
    assert.equal(state().previews, "idle");
    assert.equal(api.radioStations.flatMap(s => s.tracks).length, 90);
    // A power change invalidates even a pending metadata request.
    const abandoned = api.tuneRadioStation("review-896");
    assert.equal(state().previews, "loading");
    assert.equal(api.ensureRadioPreviews(), api.ensureRadioPreviews());
    await api.setRadioPower(false);
    await abandoned;
    assert.equal(requests.length, 0);
    assert.equal(state().trackCount, 0);
    assert.equal(state().previews, "ready");
    api.useRadioStore.setState({ powered: true });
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
    const stations = api.radioStations.filter(s => s !== discovery);
    assert.equal(stations.length,14);
    for (const station of stations) {
      assert.equal(station.tracks.filter(t => t.id.startsWith("review-")).length,64);
      assert.ok([70,71].includes(station.tracks.length));
    }
    const {automaticTrack} = await server.ssrLoadModule("/src/store/radio/lineup.ts");
    const spins = stations.flatMap(s=>s.tracks.filter(automaticTrack));
    assert.equal(spins.length,984);
    assert.equal(new Set(spins.map(t => [t.title,t.artist].join(" · "))).size,984);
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
    assert.match(element.src, /^\/__staging-assets\/[a-f0-9]{64}\/models\/radio\//);
    assert.ok(element.src.endsWith("/" + song.file + ".bin"));
    assert.equal(requests.length, 4);
    await t.test("a missing broadcast stops the old song and a new selection recovers", async () => {
      const previousPlayer = element;
      const missing = station.tracks[1];
      const original = missing.file;
      try {
        missing.file = "missing-from-partial-release.m4a";
        await api.tuneRadioStation(station.id, missing.id);
        assert.equal(state().credits.id, missing.id);
        assert.equal(state().powered, true);
        assert.equal(state().playing, false);
        assert.equal(state().message, "AUDIO SOURCE UNAVAILABLE");
        assert.ok(element.paused);
        assert.equal(element.src, "");
        assert.equal(element, previousPlayer);
        assert.equal(requests.length, 4, "no fallback fetch");
      } finally {
        missing.file = original;
      }
      await api.tuneRadioStation(station.id, missing.id);
      assert.equal(state().message, "");
      assert.equal(state().playing, true);
      assert.equal(element, previousPlayer);
    });
    assert.equal(state().credits.id, station.tracks[1].id);
    await api.tuneRadioStation(station.id, "missing-track");
    assert.equal(state().credits.id, station.tracks[1].id);
    const skip = api.nextRadioTrack();
    if (requests.length > 4) reply(4);
    await skip;
    assert.notEqual(state().credits.id, station.tracks[1].id);

    const assigned = api.radioStations.filter(s => s !== discovery)
      .flatMap(s => s.tracks.filter(t => t.id.startsWith("review-")).map(t => t.id));
    assert.deepEqual(assigned.sort(), discovery.tracks.map(t => t.id).sort());
    assert.equal(new Set(api.radioStations.flatMap(s => s.tracks.map(t => t.id))).size, 986);
    const perreo = api.radioStations.find(s => s.id === "perreo");
    const clip = perreo.tracks.find(t => t.title === "Velvet Perreo");
    const tune = api.tuneRadioStation(perreo.id, clip.id);
    assert.match(requests.at(-1).url, /radio-review/);
    reply(requests.length - 1);
    await tune;
    assert.equal(state().stationId, "perreo");
    assert.equal(state().credits.id, clip.id);
    assert.equal(localStorage.getItem("avensky.radio.review896.v1.driver"), "895");

    const start = api.tuneRadioStation(discovery.id, last.id);
    reply(requests.length - 1);
    await start;
    const old = element;
    old.duration = 45;
    old.currentTime = 37;
    old.ontimeupdate();
    const count = requests.length;
    reply(count - 1);
    await new Promise(r => setTimeout(r, 10));
    assert.notEqual(element, old);
    assert.equal(element.paused, true);
    old.currentTime = 42;
    old.ontimeupdate();
    await Promise.resolve();
    old.currentTime = 43.5;
    await new Promise(r => setTimeout(r, 60));
    assert.ok(Math.abs(old.volume - Math.SQRT1_2 * .6) < .001);
    assert.ok(Math.abs(element.volume - old.volume) < .001);
    api.toggleRadioMute();
    assert.equal(element.volume + old.volume, 0);
    api.toggleRadioMute();
    old.ended = old.paused = true;
    old.onpause();
    old.onended();
    assert.equal(state().credits.id, discovery.tracks[0].id);
    assert.equal(state().playing, true);
    assert.equal(requests.length, count);
    assert.equal(element.volume, .6);
    const live = element;
    live.duration = 45;
    live.currentTime = 43;
    live.ontimeupdate();
    reply(requests.length - 1);
    await new Promise(r => setTimeout(r, 10));
    assert.equal(element.paused, false);
    await api.setRadioPower(false);
    assert.ok(element.paused && live.paused);
    assert.equal(element.src, "");

    await t.test("walking away stops both decks and preserves the current song and listener settings", async () => {
      const { inputRef } = await server.ssrLoadModule("/src/store/input/inputStore.ts");
      const { PlayerFlags } = await server.ssrLoadModule("/src/store/input/protocol/inputMasks.ts");
      const onAir = () => Boolean(inputRef.current.playerMask & PlayerFlags.RADIO);
      await api.setRadioPower(true);
      api.setRadioVolume(.4);
      const track = state().credits.id;
      live.currentTime = 42.5;
      live.ontimeupdate();
      reply(requests.length - 1);
      await new Promise(resolve => setImmediate(resolve));
      const incoming = element;
      assert.ok(onAir() && !live.paused && !incoming.paused && incoming !== live);
      await api.setRadioInRange(false);
      assert.ok(live.paused && incoming.paused);
      assert.equal(incoming.src, "");
      assert.equal(onAir(), false);
      assert.equal(state().playing, false);
      assert.equal(state().powered, true);
      assert.equal(localStorage.getItem("avenlab.radio.powered.v1"), "true");
      api.toggleRadioMute();
      await api.setRadioInRange(true);
      assert.ok(onAir() && !live.paused && incoming.paused);
      assert.equal(state().credits.id, track);
      assert.equal(live.currentTime, 42.5);
      assert.equal(live.volume, 0);
      api.toggleRadioMute();
      assert.equal(live.volume, .4);
    });

    await t.test("an incoming deck that finishes starting after departure stays silent", async () => {
      live.ontimeupdate();
      const incoming = element, opening = Promise.withResolvers();
      let started = false;
      incoming.play = () => { started = true; return opening.promise; };
      reply(requests.length - 1);
      await new Promise(resolve => setImmediate(resolve));
      assert.ok(started);
      await api.setRadioInRange(false);
      incoming.paused = false;
      opening.resolve();
      await opening.promise;
      assert.ok(incoming.paused && live.paused);
      await api.setRadioInRange(true);
      assert.ok(incoming.paused && !live.paused);
    });

    await t.test("a range change respects manual pause, cancellation while away and power-off", async () => {
      await api.toggleRadio();
      await api.setRadioInRange(false);
      await api.setRadioInRange(true);
      assert.ok(live.paused && !state().playing);
      await api.toggleRadio();
      assert.ok(!live.paused);
      await api.setRadioInRange(false);
      await api.toggleRadio();
      assert.ok(live.paused);
      await api.setRadioInRange(true);
      assert.ok(live.paused && !state().playing);
      await api.toggleRadio();
      await api.setRadioInRange(false);
      await api.setRadioPower(false);
      await api.setRadioInRange(true);
      assert.ok(live.paused && !state().powered && !state().playing);
    });

    await t.test("a late play event and promise cannot leak music beyond radio range", async () => {
      const opening = Promise.withResolvers();
      live.play = () => opening.promise;
      const attempt = api.tuneRadioStation(station.id, song.id);
      await api.setRadioInRange(false);
      live.paused = false;
      live.onplay();
      opening.resolve();
      await attempt;
      assert.ok(live.paused && !state().playing);
      delete live.play;
      await api.setRadioInRange(true);
      assert.equal(state().credits.id, song.id);
      assert.ok(!live.paused && state().playing);
    });

    await t.test("a pending preview aborts on departure and retries the same selection on return", async () => {
      const index = requests.length;
      const pending = api.tuneRadioStation(discovery.id, last.id);
      await api.setRadioInRange(false);
      assert.ok(requests[index].signal.aborted);
      reply(index);
      await pending;
      assert.equal(requests.length, index + 1);
      assert.ok(live.paused && !state().playing);
      const resume = api.setRadioInRange(true);
      assert.equal(requests[index + 1].url, requests[index].url);
      reply(index + 1);
      await resume;
      assert.equal(state().credits.id, last.id);
      assert.ok(!live.paused && state().playing);
      await api.setRadioPower(false);
    });
  } finally {
    await server?.close();
    dom.window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
