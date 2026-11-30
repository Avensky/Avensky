import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

test("garage animation starts the saved voice with subtitles off and stops on navigation", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost", pretendToBeVisual: true });
  const starts = [];
  const loaded = [];
  let stops = 0;
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {}, setTargetAtTime() {} });
  const node = properties => ({ connect: destination => destination, disconnect() {}, ...properties });
  dom.window.AudioContext = class {
    state = "running";
    destination = node();
    createGain() { return node({ gain: param() }); }
    createDynamicsCompressor() {
      return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    }
    createBufferSource() { return node({ start() { starts.push(this.buffer); }, stop() { stops++; } }); }
    async decodeAudioData(bytes) { return { bytes, duration: 1.9 }; }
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
    const { dialogueDirector, notifyGarageIdleAnimation } = await load("game/dialogue/garageDialogueRuntime.ts");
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
    usePreferencesStore.getState().update({ dialogueSubtitles: false, ambientDialogue: true });
    useSocialStore.setState({
      view: { profile: { id: "player", name: "Driver", active_character_id: "active",
        characters: [{ id: "active", name: "Driver", voice_profile: "bright", appearance: { id: "rook" } }] } },
    });
    useUIStore.setState({ screen: "main", overlay: null });
    shared.unlockVehicleAudio();
    await act(async () => root.render(createElement(GarageDialogueLayer, { workshopReady: true })));

    await act(async () => notifyGarageIdleAnimation("002"));
    assert.equal(dialogueDirector.getSnapshot(), null);
    clock += 13000;
    await act(async () => notifyGarageIdleAnimation("010"));
    assert.equal(dialogueDirector.getSnapshot(), null);
    await act(async () => notifyGarageIdleAnimation("005"));
    assert.equal(dialogueDirector.getSnapshot()?.emoteCue, "idle.admire_car");
    assert.equal(document.querySelector(".dialogue-subtitle"), null);
    assert.equal(loaded.length, 3);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].bytes, loaded.find(take => take.url.includes("bright-idle.solo.004.mp3")).bytes);

    await act(async () => useUIStore.setState({ overlay: "pause" }));
    assert.equal(stops, 1);
    assert.equal(dialogueDirector.getSnapshot(), null);
    clock += 120000;
    await act(async () => notifyGarageIdleAnimation("002"));
    assert.equal(starts.length, 1);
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
