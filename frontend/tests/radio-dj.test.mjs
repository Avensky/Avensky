import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import shows from "../src/store/radio/harborShows.json" with { type: "json" };
import pack from "../src/store/radio/djPack.json" with { type: "json" };

test("Spanish radio serials and confirmed results", async t => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map();
  for (const [key, value] of Object.entries({
    window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  let server, root;
  try {
    server = await createServer({
      mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
    });
    const load = path => server.ssrLoadModule("/src/" + path);
    const { djProgram, commercial } = await load("store/radio/djProgram.ts");
    const { useRadioStore: radio, radioStations } = await load("store/radio/radioStore.ts");
    const { useMissionRadioStore: notices } = await load("store/missions/missionRadioStore.ts");
    const { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { RadioDjCaptions } = await load("game/dialogue/RadioDjCaptions.tsx");

    await t.test("a station remembers only fully aired episodes and wraps in story order", () => {
      for (const [station, script] of Object.entries(pack)) {
        assert.ok(radioStations.find(s => s.id === station)?.tracks.length >= 2);
        const start = () => {
          const show = djProgram(station);
          assert.ok(show.next().value.text);
          assert.equal(show.next().value.text, "");
          return show;
        };
        for (const call of script.calls) {
          assert.equal(start().next().value.segment, call.title);
          const show = start();
          for (const [speaker, text] of call.lines) {
            const line = show.next().value;
            assert.deepEqual([line.speaker, line.text], [speaker, text]);
          }
          assert.equal(start().next().value.segment, call.title);
          assert.equal(show.next().value.text, "");
          const showLine = show.next().value.text;
          assert.ok(script.breaks.some(([first]) => first[1] === showLine));
        }
        assert.equal(start().next().value.segment, script.calls[0].title);
      }
    });

    await t.test("all new episodes, casts and sponsor spots play in order without early repeats", () => {
      const ads = Array.from({ length: 500 }, (_, i) => commercial(i));
      assert.equal(new Set(ads.map(a => a.text)).size, 500);
      assert.equal(new Set(ads.map(a => a.speaker)).size, 50);
      assert.deepEqual(commercial(500), ads[0]);
      for (const [station, { series }] of Object.entries(shows)) {
        assert.equal(radioStations.find(s => s.id === station).tracks.length, 2);
        const program = djProgram(station, "test-" + station);
        const next = () => program.next().value;
        assert.ok(next().text);
        assert.equal(next().text, "");
        for (let i = 0; i < 25; i++) {
          if (i < 4) {
            assert.equal(next().segment, "Harbor news");
            assert.equal(next().text, "");
          }
          const slot = series[i % 5];
          for (const [j, line] of slot.episodes[Math.floor(i / 5)].entries()) {
            const item = next();
            assert.equal(item.speaker, j === 1 ? slot.guest : slot.host);
            assert.equal(item.text, line);
          }
          assert.equal(next().text, "");
          assert.deepEqual(next(), ads[i]);
          assert.equal(next().text, "");
        }
        assert.equal(next().text, series[0].episodes[0][0]);
      }
    });

    await t.test("talk uses installed voices only and releases speech on interruption", async () => {
      const { readBroadcast } = await load("game/dialogue/talkRadio.ts");
      const line = commercial(0);
      const spoken = [];
      let cancelled = 0;
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      const synth = window.speechSynthesis = {
        getVoices: () => [{ lang: "en-US", localService: false }],
        speak: speech => spoken.push(speech), cancel: () => cancelled++,
      };
      assert.equal(readBroadcast(line, .3, () => {}), undefined);
      synth.getVoices = () => [{ lang: "en-GB", localService: true }];
      const stop = readBroadcast(line, .3, () => {});
      assert.equal(spoken[0].volume, .3);
      assert.ok(spoken[0].text.includes(line.speaker));
      stop();
      assert.equal(cancelled, 1);
      synth.speaking = true;
      assert.equal(readBroadcast(line, .3, () => {}), undefined);
      delete window.speechSynthesis;
      delete window.SpeechSynthesisUtterance;
    });

    await t.test("a shared call yields to menus and results, resumes, and stops on retune", async () => {
      const timers = new Map();
      let id = 0;
      window.setTimeout = fn => { timers.set(++id, fn); return id; };
      window.clearTimeout = key => timers.delete(key);
      const advance = async () => {
        assert.equal(timers.size, 1);
        const [[key, fn]] = timers;
        timers.delete(key);
        await act(async () => fn());
      };
      const tune = stationId => radio.setState({ stationId, station: radioStations.find(s => s.id === stationId)?.name ?? "Local",
        powered: true, muted: false, playing: true, volume: 0.6 });
      const text = () => document.querySelector(".dialogue-subtitle-text")?.textContent;
      const publish = (id, raceResult, kind = "complete") => act(async () => {
        notices.getState().publish({ id, kind, title: "Harbor", message: "Update", raceResult });
      });
      tune("perreo");
      prefs.setState({ dialogueSubtitles: true, ambientDialogue: true });
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
      await publish("old");
      root = createRoot(document.querySelector("main"));
      await act(async () => root.render(createElement(RadioDjCaptions)));
      await advance();
      assert.ok(pack.perreo.signOn.some(line => line[1] === text()));
      await advance();
      assert.equal(text(), undefined);
      for (const [speaker, words] of pack.perreo.calls[0].lines.slice(0, 3)) {
        await advance();
        assert.equal(text(), words);
        assert.ok(document.querySelector(".dialogue-subtitle-speaker").textContent.endsWith(speaker));
      }
      const caller = text();
      for (const [store, key, off, on] of [
        [radio, "muted", true, false], [radio, "playing", false, true], [radio, "volume", 0, 0.6],
        [prefs, "dialogueSubtitles", false, true], [ui, "overlay", "missions", null],
      ]) {
        await act(async () => store.setState({ [key]: off }));
        assert.equal(text(), undefined);
        assert.equal(timers.size, 0);
        await act(async () => store.setState({ [key]: on }));
        assert.equal(text(), caller);
      }
      await publish("brief", "win", "briefing");
      assert.equal(text(), caller);
      for (const [kind, choices] of Object.entries(pack.perreo.reactions)) {
        await publish(kind, kind === "mission" ? undefined : kind);
        assert.ok(choices.some(line => line[1] === text()));
        await advance();
        assert.equal(text(), caller);
        await publish(kind, "win");
        assert.equal(text(), caller);
      }
      await advance();
      assert.equal(text(), pack.perreo.calls[0].lines[3][1]);
      await act(async () => tune("la-desvelada"));
      assert.equal(text(), undefined);
      await advance();
      assert.ok(pack["la-desvelada"].signOn.some(line => line[1] === text()));
      await act(async () => tune(null));
      assert.equal(text(), undefined);
      assert.equal(timers.size, 0);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await server?.close();
    dom.window.close();
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
