import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

test("recorded garage captions recover on audio unlock, idle cues play with subtitles off, and navigation stops speech", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost", pretendToBeVisual: true });
  const starts = [];
  const loaded = [];
  let stops = 0;
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {}, setTargetAtTime() {} });
  const node = properties => ({ connect: destination => destination, disconnect() {}, ...properties });
  dom.window.AudioContext = class extends dom.window.EventTarget {
    state = "suspended";
    async resume() {}
    activate() {
      this.state = "running";
      this.dispatchEvent(new dom.window.Event("statechange"));
    }
    destination = node();
    createGain() { return node({ gain: param() }); }
    createDynamicsCompressor() {
      return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    }
    createBufferSource() { return node({ start() { starts.push(this.buffer); }, stop() { stops++; } }); }
    async decodeAudioData(bytes) { return { bytes, duration: 6 }; }
    async close() { this.state = "closed"; }
  };
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  const bindings = Object.entries({
    window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const descriptors = bindings.map(([key]) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  for (const [key, value] of bindings) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const root = createRoot(document.getElementById("root"));
  const load = path => vite.ssrLoadModule("/src/" + path);
  let disposeAudio;
  const originalFetch = globalThis.fetch;
  let realNow;
  try {
    const { GarageDialogueLayer } = await load("game/dialogue/GarageDialogueLayer.tsx");
    const { dialogueDirector, emitGarageDialogue, notifyGarageIdleAnimation } = await load("game/dialogue/garageDialogueRuntime.ts");
    const { usePreferencesStore } = await load("store/preferences/preferencesStore.ts");
    const { useSocialStore } = await load("store/social/socialStore.ts");
    const { useUIStore } = await load("store/menus/uiStore.ts");
    const shared = await load("audio/sharedAudio.ts");
    disposeAudio = shared.disposeSharedVehicleAudio;
    globalThis.fetch = async url => {
      const bytes = new ArrayBuffer(8);
      loaded.push({ url, bytes });
      return { ok: true, async arrayBuffer() { return bytes; } };
    };
    realNow = Object.getOwnPropertyDescriptor(performance, "now");
    let clock = performance.now();
    Object.defineProperty(performance, "now", { configurable: true, value: () => clock });
    usePreferencesStore.getState().update({ dialogueSubtitles: true, ambientDialogue: true });
    useSocialStore.setState({
      view: { profile: { id: "player", name: "Driver", active_character_id: "active",
        characters: [{ id: "active", name: "Driver", voice_profile: "bright", appearance: { id: "rook" } }] } },
    });
    useUIStore.setState({ screen: "main", overlay: null });
    const audio = shared.unlockVehicleAudio().context;
    await act(async () => root.render(createElement(GarageDialogueLayer, { workshopReady: true })));

    await act(async () => emitGarageDialogue("garage.enter", { transitionComplete: true }));
    const greeting = dialogueDirector.getSnapshot();
    assert.equal(greeting.entryId, "garage.enter.001");
    assert.match(document.querySelector(".dialogue-subtitle").textContent, /what are we doing today/i);
    assert.match(document.querySelector(".dialogue-audio-hint").textContent, /hear your character/i);
    assert.equal(starts.length, 0);
    await act(async () => audio.activate());
    assert.equal(document.querySelector(".dialogue-audio-hint"), null);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].bytes, loaded.find(take => take.url.includes("bright-garage.enter.001.mp3")).bytes);

    clock = greeting.expiresAt + 1;
    await act(async () => dialogueDirector.tick(clock));
    assert.equal(document.querySelector(".dialogue-subtitle"), null);
    assert.equal(stops, 0, "a longer recording finishes after its caption");
    await act(async () => usePreferencesStore.getState().update({ dialogueSubtitles: false }));
    await act(async () => notifyGarageIdleAnimation("002"));
    assert.equal(dialogueDirector.getSnapshot(), null);
    clock += 13000;
    await act(async () => notifyGarageIdleAnimation("010"));
    assert.equal(dialogueDirector.getSnapshot(), null);
    await act(async () => notifyGarageIdleAnimation("005"));
    assert.equal(dialogueDirector.getSnapshot()?.emoteCue, "idle.admire_car");
    assert.equal(document.querySelector(".dialogue-subtitle"), null);
    assert.equal(starts.length, 2);
    assert.equal(starts[1].bytes, loaded.find(take => take.url.includes("bright-idle.solo.004.mp3")).bytes);
    assert.equal(stops, 1, "the next line interrupts the active recording");

    await act(async () => useUIStore.setState({ overlay: "pause" }));
    assert.equal(stops, 2);
    assert.equal(dialogueDirector.getSnapshot(), null);
    clock += 120000;
    await act(async () => notifyGarageIdleAnimation("002"));
    assert.equal(starts.length, 2);

    await act(async () => useUIStore.setState({ screen: "heroes", overlay: null }));
    await act(async () => emitGarageDialogue("garage.hero", { station: "heroes", transitionComplete: true }));
    assert.equal(dialogueDirector.getSnapshot()?.entryId, "garage.hero.001");
    assert.equal(starts.length, 3);
    assert.equal(starts[2].bytes, loaded.find(take => take.url.includes("bright-garage.hero.001.mp3")).bytes);
    await act(async () => usePreferencesStore.getState().update({ characterVoices: false }));
    assert.equal(stops, 3, "muting character voices stops a playing line");
  } finally {
    await act(async () => root.unmount());
    disposeAudio?.();
    globalThis.fetch = originalFetch;
    if (realNow) Object.defineProperty(performance, "now", realNow);
    else delete performance.now;
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    dom.window.close();
    await vite.close();
  }
});
