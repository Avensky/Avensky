import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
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
    const { djProgram } = await load("store/radio/djProgram.ts");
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
