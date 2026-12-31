import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import shows from "../src/store/radio/harborShows.json" with { type: "json" };
import pack from "../src/store/radio/djPack.json" with { type: "json" };

test("Harbor contacts, radio serials and confirmed results", async t => {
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

    await t.test("Mara rotates reflections and twelve signs, callers use the active bond only", () => {
      const program = djProgram("soft-landing", "advice");
      const lines = Array.from({ length: 130 }, () => program.next().value).filter(line => line.text);
      assert.ok(lines.every(line => line.speaker === "Mara" && !line.long));
      const signs = lines.filter(line => line.segment === "Horoscope");
      assert.equal(new Set(signs.slice(0, 12).map(line => line.text)).size, 12);
      assert.ok(["Self-love", "Affirmation", "Hard truths"].every(s => lines.some(l => l.segment === s)));
      const contacts = { ren: { romance: "dating", name: "Private Driver" } };
      const calls = djProgram("open-line", "one", () => [], () => contacts);
      const episode = Array.from({ length: 6 }, () => calls.next().value).slice(2);
      assert.deepEqual(episode.map(l => l.speaker), ["Bea", "Ren", "Bea", "Ren"]);
      assert.ok(episode.every(l => l.long && !l.text.includes("Private Driver")));
      assert.ok(episode[2].pause >= 750 && episode[3].pause >= 1200);
      const next = djProgram("open-line", "two", () => [], () => ({ ren: { romance: "ex" } }));
      assert.equal(Array.from({ length: 4 }, () => next.next().value).at(-1).speaker, "Inez");
      localStorage.clear();
    });

    await t.test("Open Line 888 spaces features and keeps short dialogue over music", () => {
      assert.equal(radioStations.find(s => s.id === "open-line").name, "Open Line 888");
      const show = djProgram("open-line");
      const next = () => show.next().value;
      assert.ok(next().text);
      assert.ok(next().ms >= 8000);
      const turns = [next(), next(), next()];
      assert.ok(turns.every(line => line.text && !line.long));
      assert.deepEqual(turns.map(line => line.pause), [650, 1100, 1500]);
      assert.ok(next().ms >= 10000);
      assert.equal(next().segment, "Sponsor");
      assert.ok(next().ms >= 10000);
      localStorage.clear();
    });

    await t.test("music ducks, holds through a caller and never resumes after power off", async () => {
      const transport = await load("store/radio/radioStore.ts");
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      let music;
      const original = globalThis.Audio;
      globalThis.Audio = class {
        constructor() { music = this; this.currentTime = 42; this.paused = true; }
        async play() { this.paused = false; this.onplay?.(); }
        pause() { this.paused = true; this.onpause?.(); }
      };
      try {
        await transport.tuneRadioStation("soft-landing", radioStations.find(s => s.id === "soft-landing").tracks[0].id);
        assert.ok(radio.getState().songNotice.includes(radio.getState().artist));
        const finish = transport.reserveSongBreak("soft-landing");
        const song = radio.getState().credits.id;
        assert.equal(radio.getState().atBreak, false);
        music.ended = true;
        music.onended();
        assert.equal(radio.getState().atBreak, true);
        assert.equal(radio.getState().credits.id, song);
        finish();
        assert.equal(radio.getState().atBreak, false);
        assert.notEqual(radio.getState().credits.id, song);
        // Retune to a full recording regardless of which excerpt was next.
        await transport.tuneRadioStation("soft-landing", song);
        music.ended = false;
        const short = transport.beginBroadcast(false);
        await wait(350);
        assert.ok(!music.paused && Math.abs(music.volume - .6 * .58) < .001);
        transport.setRadioVolume(.4);
        assert.ok(Math.abs(music.volume - .4 * .58) < .001);
        short();
        await wait(150);
        const second = transport.beginBroadcast(false);
        await wait(350);
        assert.ok(!music.paused && Math.abs(music.volume - .4 * .58) < .001);
        second();
        await wait(850);
        assert.ok(music.volume > .4 * .58 && music.volume < .4);
        await wait(900);
        assert.equal(music.volume, .4);
        const first = transport.beginBroadcast(true);
        await wait(350);
        assert.equal(music.paused, true);
        assert.equal(radio.getState().playing, true);
        first();
        const last = transport.beginBroadcast(true);
        await wait(160);
        assert.equal(music.paused, true);
        last();
        await wait(1750);
        assert.equal(music.currentTime, 42);
        assert.equal(music.paused, false);
        assert.equal(music.volume, .4);
        const end = transport.beginBroadcast(true);
        await wait(350);
        await transport.setRadioPower(false);
        end();
        await wait(160);
        assert.equal(music.paused, true);
        assert.equal(radio.getState().playing, false);
      } finally {
        globalThis.Audio = original;
        localStorage.clear();
      }
    });

    await t.test("public gossip is bilingual and never uses private player details", () => {
      for (const station of ["perreo", "la-desvelada", "open-line", "velvet", "midnight-pass", "neon-seoul"]) {
        const rumor = { resident: "inez", kind: "split", retold: false, at: 1, name: "Private Driver" };
        const program = djProgram(station, "", () => [rumor]);
        program.next();
        program.next();
        const item = program.next().value;
        assert.equal(item.segment, "Harbor gossip");
        assert.match(item.text, /Inez/);
        assert.doesNotMatch(item.text, /Private Driver/);
        const next = Array.from({ length: 20 }, () => program.next().value);
        assert.ok(!next.some(v => v.segment === "Harbor gossip"));
      }
      localStorage.clear();
    });

    await t.test("Contacts archives device dates, waits for acceptance and respects career scope", async () => {
      const { ContactsPage } = await load("game/social/ContactsPage.tsx");
      const { useSocialStore: social } = await load("store/social/socialStore.ts");
      const blank = { rapport: 0, rivalry: 0, romance: "none", reciprocated: false, taken: false, mood: "none", left: null, lastAction: null };
      const book = { career: "a", revision: 8, preference: "exclusive", news: [],
        contacts: { inez: { ...blank, rapport: 75, reciprocated: true }, dev: blank, sol: blank, ren: blank } };
      const key = 'avensky-relationships-v1:["owner","a"]';
      localStorage.setItem(key, JSON.stringify({ ...book, version: 1, contacts: { inez: { ...blank, romance: "dating" } } }));
      social.setState({ view: { profile: { id: "owner", active_character_id: "a" }, relationships: book } });
      let result = null;
      const calls = [];
      const command = async (name, fields) => { calls.push([name, fields]); return result; };
      const container = document.createElement("div");
      document.body.appendChild(container);
      const panel = createRoot(container);
      const click = label => act(async () => {
        const button = [...container.querySelectorAll('[role="button"]')].find(el => el.textContent === label);
        assert.ok(button, label);
        button.click();
      });
      try {
        await act(async () => panel.render(createElement(ContactsPage, { slot: "a", owner: "owner", speaker: "Driver", command, busy: false })));
        assert.match(container.textContent, /Earlier device journal/);
        await click("Ask out");
        assert.deepEqual(calls[0], ["harbor_contact", { career: "a", revision: 8, resident: "inez", intent: "date" }]);
        assert.doesNotMatch(container.textContent, /Stop dating/);
        const dating = { ...book.contacts.inez, romance: "dating", until: 2000000000, mood: "reconsidering" };
        result = { outcome: "ok", relationships: { ...book, revision: 9, contacts: { ...book.contacts, inez: dating } } };
        await click("Ask out");
        assert.match(container.textContent, /I’ve met someone/);
        assert.match(container.textContent, /Stop dating/);
        result = { relationships: { ...book, revision: 10, career: "b" } };
        await click("I’ll be away");
        assert.equal(social.getState().view.relationships.revision, 9);
        assert.equal(JSON.parse(localStorage.getItem(key)).contacts.inez.romance, "dating");
      } finally {
        await act(async () => panel.unmount());
        container.remove();
        social.setState({ view: null });
        localStorage.clear();
      }
    });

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
        assert.equal(radioStations.find(s => s.id === station).tracks.filter(t => !t.id.startsWith("review-")).length,
          ({ "midnight-pass": 7, "neon-seoul": 7 })[station] ?? 6);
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
      const queued = readBroadcast(line, .3, () => {});
      synth.pending = true;
      radio.setState({ inRange: false });
      assert.equal(cancelled, 2, "leaving the radio cancels queued speech");
      queued();
      assert.equal(cancelled, 2, "cleanup cannot cancel another voice");
      synth.pending = false;
      assert.equal(readBroadcast(line, .3, () => {}), undefined);
      radio.setState({ inRange: true });
      synth.speaking = true;
      assert.equal(readBroadcast(line, .3, () => {}), undefined);
      delete window.speechSynthesis;
      delete window.SpeechSynthesisUtterance;
    });

    await t.test("a recorded presenter stops the moment the listener walks away", async () => {
      const previous = Object.getOwnPropertyDescriptor(globalThis, "Audio");
      const { readBroadcast } = await load("game/dialogue/talkRadio.ts");
      let clip;
      try {
        globalThis.Audio = class {
          constructor() { clip = this; }
          async play() { this.paused = false; }
          pause() { this.paused = true; }
        };
        const line = { speaker: "Lola", text: pack.perreo.signOn[0][1] };
        const release = readBroadcast(line, .4, () => {});
        assert.equal(clip.paused, false);
        radio.setState({ inRange: false });
        assert.equal(clip.paused, true);
        release();
        assert.equal(readBroadcast(line, .4, () => {}), undefined);
      } finally {
        radio.setState({ inRange: true });
        if (previous) Object.defineProperty(globalThis, "Audio", previous);
        else delete globalThis.Audio;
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
      prefs.setState({ dialogueSubtitles: true, ambientDialogue: true, characterVoices: false });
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
        [radio, "inRange", false, true], [radio, "muted", true, false], [radio, "playing", false, true], [radio, "volume", 0, 0.6],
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

    await t.test("Ruido requests follow the live career and stop on skip or breakup", async () => {
      const { useSocialStore: social } = await load("store/social/socialStore.ts");
      const timers = new Map();
      let key = 0;
      window.setTimeout = (fn, ms) => { timers.set(++key, { fn, ms }); return key; };
      window.clearTimeout = id => timers.delete(id);
      const tick = async () => {
        const [id, task] = [...timers].sort((a, b) => a[1].ms - b[1].ms)[0];
        timers.delete(id);
        await act(async () => task.fn());
      };
      const setBond = (career, romance) => social.setState({ view: {
        profile: { id: "listener", active_character_id: career },
        relationships: { career, contacts: { ren: { romance, mood: "close" } } },
      } });
      const [first, second] = radioStations.find(s => s.id === "ruido").tracks;
      for (const slot of ["skip", "split"]) {
        await act(async () => {
          setBond(slot, "dating");
          radio.setState({ stationId: "ruido", station: "Ruido", credits: first, playing: true });
        });
        await tick();
        await tick();
        await tick();
        assert.match(document.querySelector("main").textContent, /Ren ♫ Veneno.*Esta va para ti/);
        await act(async () => {
          if (slot === "skip") radio.setState({ credits: second });
          else setBond(slot, "ex");
        });
        assert.equal(document.querySelector(".dialogue-subtitle-text"), null);
      }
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
