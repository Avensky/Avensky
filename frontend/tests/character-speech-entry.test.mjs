import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";

test("one equipped voice owns speech through previews, delayed decoding and garage entry", async t => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const original = new Map(), starts = [], active = new Set(), pending = new Map();
  let maximum = 0, root, vite, shared, speech, audition;
  const began = source => { active.add(source); starts.push(source); maximum = Math.max(maximum, active.size); };
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {}, setTargetAtTime() {} });
  const node = properties => ({ connect(destination) { return destination; }, disconnect() {}, ...properties });
  dom.window.AudioContext = class extends dom.window.EventTarget {
    state = "running"; currentTime = 0; destination = node();
    async resume() { this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    async close() { this.state = "closed"; }
    createGain() { return node({ gain: param() }); }
    createDynamicsCompressor() { return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }); }
    createBufferSource() { return node({ start() { this.url = this.buffer.url; began(this); }, stop() { active.delete(this); } }); }
    async decodeAudioData(bytes) { return { url: new TextDecoder().decode(bytes), duration: 6 }; }
  };
  class AuditionAudio {
    constructor(url) { this.url = url; }
    async play() { began(this); }
    pause() { active.delete(this); }
    removeAttribute() {}
    load() {}
  }
  const response = url => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer });
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    Audio: AuditionAudio, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async url => pending.has(url) ? new Promise(resolve => { pending.set(url, resolve); }) : response(url),
  })) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  // Opt-in baseline replay is a diagnostic only; it never edits runtime files.
  const before = process.env.AVENSKY_SPEECH_BASELINE === "1";
  const historical = new Set(["characterVoices.ts", "GarageDialogueLayer.tsx", "useGarageDialogueAudio.ts", "useWorldDialogueAudio.ts", "useRecordedVoice.ts"]);
  try {
    vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error",
      optimizeDeps: { noDiscovery: true, include: [] }, plugins: before ? [{ name: "speech-baseline", enforce: "pre",
        transform(_code, id) {
          const relative = id.split("/frontend/")[1];
          if (!relative?.startsWith("src/game/dialogue/") || !historical.has(relative.split("/").at(-1))) return;
          return execFileSync("git", ["show", `1191f88:frontend/${relative}`], { encoding: "utf8" });
        },
      }] : [] });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const garage = await load("game/dialogue/useGarageDialogueAudio.ts");
    const world = await load("game/dialogue/useWorldDialogueAudio.ts");
    const preview = await load("game/dialogue/useRecordedVoice.ts");
    const voices = await load("game/dialogue/characterVoices.ts");
    shared = await load("audio/sharedAudio.ts");
    speech = (await load("game/dialogue/characterSpeech.ts")).characterSpeech;
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useGarageParking: parking } = await load("game/preview/garageParkingStore.ts");
    shared.unlockVehicleAudio();
    root = createRoot(document.getElementById("root"));
    function Hero({ voice = "bright", line, scene = "garage" }) { garage.useGarageDialogueAudio(true, true, scene, voice, line); return null; }
    function Npc({ line }) { world.useWorldDialogueAudio(true, line); return null; }
    function Audition() { audition = preview.useRecordedVoice(); return null; }
    let counter = 0;
    const line = () => ({ entryId: "garage.enter.001", speakerId: "account:career", triggerId: "garage.enter", expiresAt: performance.now() + 100000 + counter++ });
    const render = element => act(async () => root.render(element));
    const clear = async () => { await render(null); speech.stop(); starts.length = 0; assert.equal(active.size, 0); };
    const scenario = (name, run) => t.test(name, { skip: before && !name.startsWith("NPC speech") }, run);

    await scenario("an explicitly equipped voice survives a model/category change", () => {
      assert.equal(voices.equippedCharacterVoice("male", "stoic", "bright"), "bright");
      assert.equal(voices.equippedCharacterVoice("female", "playful", "grounded"), "grounded");
      assert.equal(voices.equippedCharacterVoice("female", "neutral", "warm"), "warm");
      assert.equal(voices.equippedCharacterVoice("female", "neutral", "unknown"), "clear");
    });

    await scenario("an audition interrupts the hero and late ambient lines cannot speak over it", async () => {
      const first = line();
      const children = cue => h(Fragment, null, h(Hero, { line: cue }), h(Audition));
      await render(children(first));
      assert.equal(active.size, 1); assert.match(starts[0].url, /bright-garage.enter.001/);
      await act(async () => audition.toggle("/fixture/grounded-preview.mp3"));
      assert.equal(active.size, 1, "the explicit male audition replaces rather than layers over the equipped female voice");
      await render(children(line()));
      assert.equal(active.size, 1);
      assert.match([...active][0].url, /grounded-preview/);
      await act(async () => audition.stop());
      await render(children(line()));
      assert.equal(active.size, 1); assert.match([...active][0].url, /bright-garage.enter.001/);
      await clear();
    });

    await scenario("a delayed old voice cannot start after the equipped voice changes", async () => {
      const { recordedVoiceUrl } = await load("game/dialogue/voiceAudition.ts");
      const url = recordedVoiceUrl("grounded", "garage.enter.001");
      pending.set(url, null);
      const cue = line();
      await render(h(Hero, { voice: "grounded", line: cue }));
      assert.equal(starts.length, 0);
      await render(h(Hero, { voice: "bright", line: cue }));
      assert.equal(starts.length, 1); assert.match(starts[0].url, /bright-garage.enter.001/);
      await act(async () => { pending.get(url)(response(url)); pending.delete(url); });
      assert.equal(starts.length, 1); assert.equal(active.size, 1);
      await render(h(Hero, { voice: "bright", line: { ...cue } }));
      assert.equal(starts.length, 1, "rerendering the same cue cannot restart it");
      await clear();
    });

    await scenario("NPC speech waits for the world reveal and cannot replay through a menu", async () => {
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: true });
      parking.setState({ departurePhase: "outside", committingDeparture: true });
      const cue = { id: "uri-test", url: "/fixture/uri-male.mp3", expiresAt: performance.now() + 100000 };
      await render(h(Npc, { line: cue }));
      assert.equal(starts.length, 0, "the hidden world must not add a male NPC voice during garage entry");
      await act(async () => ui.setState({ isModeLoading: false }));
      assert.equal(starts.length, 0, "the held garage frame still owns presentation");
      await act(async () => parking.setState({ departurePhase: null, committingDeparture: false }));
      assert.equal(starts.length, 1); assert.equal(active.size, 1);
      await render(h(Npc, { line: { ...cue } }));
      assert.equal(starts.length, 1);
      await act(async () => ui.setState({ screen: "main" }));
      assert.equal(active.size, 0);
      await act(async () => ui.setState({ screen: "sandbox" }));
      assert.equal(starts.length, 1, "a consumed NPC line never restarts after returning");
      await clear();
    });

    await scenario("pending account identity stays quiet and boarding stops audition speech", async () => {
      const { GarageDialogueLayer } = await load("game/dialogue/GarageDialogueLayer.tsx");
      const { useSocialStore: social } = await load("store/social/socialStore.ts");
      const { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
      const dialogue = await load("game/dialogue/garageDialogueRuntime.ts");
      ui.setState({ screen: "main", overlay: null, isModeLoading: false, mainWorldJoining: false });
      parking.setState({ driving: false, departurePhase: null, committingDeparture: false });
      prefs.getState().update({ characterVoices: true, dialogueSubtitles: true, ambientDialogue: true });
      social.setState({ view: null, profileOwner: "account", cachedCharacterSlot: "career", stagingSignIn: true,
        cachedCosmetics: { character: { id: "jules-okafor", outfit: "night-run" } } });
      await render(h(Fragment, null, h(GarageDialogueLayer, { workshopReady: true }), h(Audition)));
      await act(async () => dialogue.emitGarageDialogue("garage.enter", { transitionComplete: true }));
      assert.equal(starts.length, 0, "cached appearance is insufficient to guess the missing saved voice");
      await act(async () => social.setState({ view: { profile: { id: "account", active_character_id: "career",
        characters: [{ id: "career", name: "Driver", voice_profile: "bright", appearance: { id: "jules-okafor", outfit: "night-run" } }] } } }));
      await act(async () => dialogue.emitGarageDialogue("garage.enter", { transitionComplete: true }));
      assert.equal(starts.length, 1); assert.match(starts[0].url, /bright-/);
      await act(async () => audition.toggle("/fixture/grounded-preview.mp3"));
      assert.equal(active.size, 1);
      await act(async () => parking.setState({ departurePhase: "boarding" }));
      assert.equal(active.size, 0, "Enter World cancels an old preview before boarding");
      await clear();
      parking.setState({ departurePhase: null });
    });
    assert.equal(maximum, 1, "all speech sources share one active owner");
  } finally {
    if (root) await act(async () => root.unmount());
    speech?.stop(); shared?.disposeSharedVehicleAudio();
    await vite?.close(); dom.window.close();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  }
});
