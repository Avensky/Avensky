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
    const { dialogueDirector, emitGarageDialogue, notifyGarageIdleAnimation, notifyGarageIdle, notifyWardrobeCommitted, notifyGarageEdit, greetGarage } = await load("game/dialogue/garageDialogueRuntime.ts");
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
    assert.match(greeting.entryId, /^garage\.enter\.00[123]$/);
    assert.ok(document.querySelector(".dialogue-subtitle").textContent.includes(greeting.subtitle));
    assert.match(document.querySelector(".dialogue-audio-hint").textContent, /hear your character/i);
    assert.equal(starts.length, 0);
    await act(async () => audio.activate());
    assert.equal(document.querySelector(".dialogue-audio-hint"), null);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].bytes, loaded.find(take => take.url.includes(`bright-${greeting.entryId}`)).bytes);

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

    const { markNewGarageStory, storyMark } = await load("game/dialogue/garageStory.ts");
    const { useGarageEditor } = await load("worldBuilder/garage/garageEditorState.ts");
    const speaker = JSON.stringify(["player", "active"]);
    const advance = async (ms = 100000) => {
      clock += ms;
      await act(async () => dialogueDirector.tick(clock));
    };
    await act(async () => usePreferencesStore.getState().update({ dialogueSubtitles: true, characterVoices: true }));
    await act(async () => useUIStore.setState({ screen: "main" }));
    markNewGarageStory("player", "active");
    await advance();
    await act(async () => greetGarage());
    const opening = dialogueDirector.getSnapshot();
    assert.equal(opening?.entryId, "garage.origin.song");
    assert.equal(opening.subtitle, "♪ Sun goes down. The tide rolls in. ♪");
    assert.ok(opening.expiresAt - clock >= 6100, "the lyric stays up through the held final note");
    assert.ok(loaded.some(take => take.url.includes("song-bright-tide")), "opening uses the equipped singer");
    assert.equal(loaded.some(take => take.url.includes("garage.origin.shop")), false);
    const openingAt = clock;
    assert.equal(storyMark(speaker, "opening"), "told");
    assert.equal(storyMark(JSON.stringify(["player", "sibling"]), "opening"), undefined);
    await advance();
    await act(async () => greetGarage());
    assert.match(dialogueDirector.getSnapshot()?.entryId, /^garage\.enter\./);

    // The earlier animated idle used turn zero. News gets one successful turn per day.
    await advance();
    await act(async () => notifyGarageIdle());
    const bulletin = dialogueDirector.getSnapshot()?.entryId;
    assert.ok(["idle.story.ferry", "idle.story.luma", "idle.story.meet"].includes(bulletin));
    assert.ok(storyMark(speaker, "news"));
    const { useRadioStore } = await load("store/radio/radioStore.ts");
    const { characterSpeech } = await load("game/dialogue/characterSpeech.ts");
    const home = new Set();
    const reprises = [];
    await act(async () => useRadioStore.setState({ powered: true, inRange: true, playing: true, muted: false, volume: .6 }));
    for (let turn = 0; turn < 20; turn++) {
      if (turn === 7) {
        await act(async () => useRadioStore.setState({ playing: false }));
        await advance();
        let preview;
        await act(async () => { preview = characterSpeech.reserve("audition", "voice-test", () => {}); });
        await act(async () => notifyGarageIdle());
        assert.equal(dialogueDirector.getSnapshot(), null, "a voice preview keeps the foreground");
        await act(async () => preview.release());
      }
      await advance();
      await act(async () => notifyGarageIdle());
      const entry = dialogueDirector.getSnapshot()?.entryId;
      assert.ok(entry && entry !== bulletin && entry !== "idle.story.brother");
      assert.notEqual(entry, "idle.story.hum", "the old humming opportunity is retired");
      if (entry === "idle.story.song") {
        assert.ok(turn >= 7, "the reprise waits while radio audio is audible");
        reprises.push(clock);
      }
      else if (entry.startsWith("idle.story.")) home.add(entry);
    }
    assert.ok(home.size >= 4, "family and workshop stories still rotate");
    assert.ok(reprises.length >= 2);
    let previousSong = openingAt;
    for (const reprise of reprises) {
      assert.ok(reprise - previousSong >= 8 * 60_000, "singing has its own longer repeat interval");
      previousSong = reprise;
    }
    const beforeAmbientMute = stops;
    await act(async () => usePreferencesStore.getState().update({ ambientDialogue: false }));
    assert.equal(stops, beforeAmbientMute + 1, "muting ambient chatter also stops the active idle take");
    await advance();
    await act(async () => notifyGarageIdle());
    assert.equal(dialogueDirector.getSnapshot(), null);

    await act(async () => useUIStore.setState({ screen: "heroes", workshopEntry: "wardrobe" }));
    await act(async () => notifyWardrobeCommitted({ id: "mara-vega", outfit: "dockwear" }, { id: "mara-vega", outfit: "dockwear" }));
    assert.equal(dialogueDirector.getSnapshot(), null);
    await act(async () => notifyWardrobeCommitted({ id: "mara-vega", outfit: "dockwear" },
      { id: "mara-vega", outfit: "dockwear", appearance: { hair_color: "red" } }));
    assert.equal(dialogueDirector.getSnapshot()?.triggerId, "wardrobe.color");
    await act(async () => {
      useUIStore.setState({ screen: "main" });
      useGarageEditor.setState({ page: "room" });
    });
    await act(async () => notifyGarageEdit("neon"));
    assert.equal(dialogueDirector.getSnapshot()?.entryId, "garage.edit.neon");
    await advance();
    await act(async () => useGarageEditor.setState({ page: "projects" }));
    await act(async () => notifyGarageEdit("layout"));
    assert.equal(dialogueDirector.getSnapshot(), null);

    await act(async () => {
      useGarageEditor.setState({ page: null });
      usePreferencesStore.getState().update({ ambientDialogue: true });
    });
    for (const [voice, rig] of [["mio", "mara-vega"], ["ren", "jules-okafor"], ["irene", "mara-vega"], ["mateo", "jules-okafor"]]) {
      await act(async () => useSocialStore.setState({ view: { profile: {
        id: "player", active_character_id: voice,
        characters: [{ id: voice, name: "Driver", voice_profile: voice, appearance: { id: rig } }],
      } } }));
      let entry;
      for (let turn = 0; turn < 8 && entry !== "idle.story.brother"; turn++) {
        await advance();
        await act(async () => emitGarageDialogue("idle.story", {
          beat: "home", combatActive: false, speechChannelAvailable: true, idleEligible: true, alone: true,
        }));
        entry = dialogueDirector.getSnapshot()?.entryId;
      }
      assert.equal(entry, "idle.story.brother", voice + " can recall the window seat in the garage");
      assert.ok(loaded.at(-1).url.includes(voice + "-idle.story.brother"));
    }

    const newCareer = JSON.stringify(["player", "new-singer"]);
    markNewGarageStory("player", "new-singer");
    await act(async () => {
      audio.state = "suspended";
      audio.dispatchEvent(new dom.window.Event("statechange"));
      useSocialStore.setState({ view: { profile: {
        id: "player", active_character_id: "new-singer",
        characters: [{ id: "new-singer", name: "Singer", voice_profile: "ren", appearance: { id: "jules-okafor" } }],
      } } });
    });
    await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
    await advance(60000);
    await act(async () => notifyGarageIdle());
    assert.equal(storyMark(newCareer, "opening"), "pending", "browser autoplay cannot consume the first song");
    assert.equal(dialogueDirector.getSnapshot(), null);
    assert.ok(document.querySelector(".dialogue-audio-hint"));
    const beforeFirstSong = starts.length;
    await act(async () => { useRadioStore.setState({ playing: true }); audio.activate(); });
    await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
    assert.equal(storyMark(newCareer, "opening"), "pending", "the opening waits for an active radio");
    let preview;
    await act(async () => {
      preview = characterSpeech.reserve("audition", "opening-preview", () => {});
      useRadioStore.setState({ playing: false });
    });
    await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
    assert.equal(storyMark(newCareer, "opening"), "pending", "auditions keep ownership of the speech channel");
    await act(async () => preview.release());
    await act(async () => new Promise(resolve => setTimeout(resolve, 350)));
    assert.equal(dialogueDirector.getSnapshot()?.entryId, "garage.origin.song");
    assert.equal(storyMark(newCareer, "opening"), "told");
    assert.equal(starts.length, beforeFirstSong + 1);
    assert.equal(starts.at(-1).bytes, loaded.find(take => take.url.includes("song-ren-tide")).bytes);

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
