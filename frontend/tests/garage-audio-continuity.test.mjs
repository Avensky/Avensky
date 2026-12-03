import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { DEFAULT_VEHICLE_AUDIO } from "../src/audio/audioSettings.ts";

function store(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    getState: () => value,
    setState(next) { const previous = value; value = { ...value, ...next }; for (const notify of listeners) notify(value, previous); },
    subscribe(notify) { listeners.add(notify); return () => listeners.delete(notify); },
  };
}
function audioRuntime(fixture) {
  const sources = [], buffers = [];
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; } });
  const node = () => ({ connections: [], connect(next) { this.connections.push(next); return next; }, disconnect() { this.connections = []; } });
  const spatial = () => Object.fromEntries(["positionX", "positionY", "positionZ", "forwardX", "forwardY", "forwardZ", "upX", "upY", "upZ"].map(key => [key, param()]));
  const source = () => {
    const events = new EventTarget();
    const value = { ...node(), playbackRate: param(), frequency: param(), starts: 0, stops: 0,
      start() { this.starts++; }, stop() { this.stops++; this.onended?.(); events.dispatchEvent(new Event("ended")); },
      addEventListener: events.addEventListener.bind(events) };
    sources.push(value); return value;
  };
  const context = {
    state: "running", currentTime: 1, listener: spatial(),
    createGain: () => ({ ...node(), gain: param() }), createBufferSource: source, createOscillator: source,
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createPanner: () => ({ ...node(), ...spatial() }), createDelay: () => ({ ...node(), delayTime: param() }),
    createBuffer: () => ({ copyToChannel() {} }),
    async decodeAudioData(data) {
      buffers.push(data);
      if (fixture.hold.has(data.clip)) await new Promise(resolve => fixture.decodes.push(resolve));
      return data;
    },
  };
  return { context, output: context.createGain(), sources, buffers };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const snapshot = () => ({ received_at_ms: performance.now(), entities: [{ id: "driver", room_id: 7, vehicle_id: "brz",
  position: [0, 0, 0], rotation: [0, 0, 0, 1], vehicle_mask: 1, rpm: 900, speed: 0,
  wheels: [], health: { defeated: false, stats: { respawns: 0 } } }] });
const identity = { accountId: "account", characterId: "career", playerId: "driver", roomId: 7, vehicleId: "brz", respawns: 0 };

test("real garage audio modules share the decode and transfer only a confirmed fresh career", { timeout: 10000 }, async t => {
  const originalDocument = globalThis.document, originalFetch = globalThis.fetch;
  const document = new EventTarget(); document.hidden = false; globalThis.document = document;
  const fixture = {
    hold: new Set(), decodes: [], requests: [], release: "verified", missing: new Set(),
    game: store({ sound: true }), settings: store({ ...DEFAULT_VEHICLE_AUDIO }),
    social: store({ view: { profile: { id: "account", active_character_id: "career" } } }),
    network: store({ connected: true, playerId: "driver", room_id: 7, snapshot: snapshot() }),
    ui: store({ screen: "main", overlay: null, isModeLoading: false }),
  };
  fixture.runtime = audioRuntime(fixture); globalThis.__garageAudioFixture = fixture;
  globalThis.fetch = async url => {
    fixture.requests.push(url);
    return { ok: true, arrayBuffer: async () => ({ clip: url.split("/").at(-1).replace(/\.bin$/, ""), url }) };
  };
  const virtual = "\0garage-audio-fixture:";
  const mocks = {
    runtimeAssets: `export const stagingAssetsEnabled=true; export const assetAvailable=path=>!globalThis.__garageAudioFixture.missing.has(path); export const assetUrl=path=>'/release/'+globalThis.__garageAudioFixture.release+path;`,
    sharedAudio: `const fixture=globalThis.__garageAudioFixture; export const peekVehicleAudio=()=>fixture.runtime; export const unlockVehicleAudio=peekVehicleAudio;
      export const smoothAudioParam=(param,value,now)=>{param.cancelScheduledValues(0);param.setValueAtTime(param.value,now);param.setTargetAtTime(value,now,.06);};`,
    vehicleAudioSettings: "export const useVehicleAudioSettings=globalThis.__garageAudioFixture.settings;",
    gameStore: "export const useGameStore=globalThis.__garageAudioFixture.game;",
    socialStore: "export const useSocialStore=globalThis.__garageAudioFixture.social;",
    networkStore: "export const useNetworkStore=globalThis.__garageAudioFixture.network;",
    uiStore: "export const useUIStore=globalThis.__garageAudioFixture.ui;",
  };
  const server = await createServer({
    configFile: false, root: fileURLToPath(new URL("..", import.meta.url)), appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{ name: "garage-audio-fixture", enforce: "pre",
      resolveId(id) { const name = id.split("/").at(-1).replace(/\.ts$/, ""); if (Object.hasOwn(mocks, name)) return virtual + name; },
      load(id) { if (id.startsWith(virtual)) return mocks[id.slice(virtual.length)]; },
    }],
  });
  try {
    const { startGarageDepartureAudio } = await server.ssrLoadModule("/src/game/preview/garageDepartureAudio.ts");
    const { updateRecordedVehicleEngine, silenceRecordedVehicleEngine } = await server.ssrLoadModule("/src/audio/recordedVehicleEngine.ts");
    const { projectVehicleSound } = await server.ssrLoadModule("/src/audio/vehicleSoundModel.ts");
    const { createVehicleAudioEngine } = await server.ssrLoadModule("/src/audio/vehicleAudioEngine.ts");
    const { loadGarageAudioClip } = await server.ssrLoadModule("/src/audio/garageAudioClips.ts");
    // Use the actual input mask rather than assume a protocol bit number.
    const { VehicleFlags } = await server.ssrLoadModule("/src/store/input/protocol/inputMasks.ts");
    const freshSnapshot = () => { const value = snapshot(); value.entities[0].vehicle_mask = VehicleFlags.ENGINE_ON; return value; };
    const reset = () => {
      silenceRecordedVehicleEngine(); fixture.runtime = audioRuntime(fixture); fixture.hold.clear(); fixture.decodes = [];
      fixture.settings.setState({ ...DEFAULT_VEHICLE_AUDIO }); fixture.game.setState({ sound: true });
      fixture.social.setState({ view: { profile: { id: "account", active_character_id: "career" } } });
      fixture.network.setState({ connected: true, room_id: 7, snapshot: freshSnapshot() });
      fixture.ui.setState({ screen: "main", overlay: null, isModeLoading: false }); document.hidden = false;
    };
    const boarded = async () => {
      const abort = new AbortController(), audio = startGarageDepartureAudio(abort.signal, "brz");
      await settle(); audio.buckle(); return { abort, audio };
    };
    const reveal = audio => {
      audio.apron(); fixture.ui.setState({ screen: "sandbox", isModeLoading: false });
      fixture.network.setState({ snapshot: freshSnapshot() }); audio.handoff();
    };

    await t.test("apron, painted-world handoff and garage abort preserve one engine source", async () => {
      reset(); const { audio, abort } = await boarded(), runtime = fixture.runtime;
      const idle = runtime.sources.find(source => source.buffer?.clip === "engine-idle");
      assert.equal(runtime.buffers.some(buffer => buffer.clip === "harbor"), false, "only the scene mixer loads Harbor ambience");
      audio.move(4);
      const pull = runtime.sources.find(source => source.buffer?.clip === "engine-pull");
      assert.equal(pull.loop, false, "acceleration recording is never a permanent loop");
      reveal(audio); assert.equal(idle.stops, 0); abort.abort(); assert.equal(idle.stops, 0);
      const state = projectVehicleSound(fixture.network.getState().snapshot.entities[0]);
      const feed = updateRecordedVehicleEngine(identity, state, fixture.settings.getState());
      assert.ok(feed);
      const engine = createVehicleAudioEngine();
      engine.update([state], { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] }, DEFAULT_VEHICLE_AUDIO, .05, 0, { id: "driver", feed });
      assert.equal(runtime.sources.filter(source => source.buffer?.clip === "engine-idle").length, 1);
      assert.equal(idle.starts, 1); assert.equal(idle.stops, 0);
      assert.equal(runtime.buffers.filter(buffer => buffer.clip === "engine-idle").length, 1);
      engine.dispose(); silenceRecordedVehicleEngine(); assert.equal(idle.stops, 1);
    });

    await t.test("clip requests coalesce per context and release and failed availability stays optional", async () => {
      reset(); const first = loadGarageAudioClip("engine-idle", fixture.runtime.context), second = loadGarageAudioClip("engine-idle", fixture.runtime.context);
      assert.equal(first, second); await first; assert.equal(fixture.runtime.buffers.length, 1);
      fixture.release = "next-verified";
      await loadGarageAudioClip("engine-idle", fixture.runtime.context); assert.equal(fixture.runtime.buffers.length, 2);
      fixture.missing.add("/models/garage-departure/engine-pull.bin");
      assert.equal(await loadGarageAudioClip("engine-pull", fixture.runtime.context), null);
      fixture.missing.clear(); fixture.release = "verified";
    });

    await t.test("decode completion after departure cancellation cannot resurrect an engine", async () => {
      reset(); fixture.hold.add("engine-idle"); const { audio, abort } = await boarded();
      audio.apron(); abort.abort(); fixture.decodes.splice(0).forEach(resolve => resolve()); await settle();
      assert.equal(fixture.runtime.sources.filter(source => source.buffer?.clip === "engine-idle").length, 0);
    });

    await t.test("late world decode waits for another eligible world tick after silence", async () => {
      reset(); fixture.hold.add("engine-idle");
      const state = projectVehicleSound(freshSnapshot().entities[0]);
      assert.equal(updateRecordedVehicleEngine(identity, state, DEFAULT_VEHICLE_AUDIO), undefined);
      await settle(); silenceRecordedVehicleEngine(); fixture.decodes.splice(0).forEach(resolve => resolve()); await settle();
      assert.equal(fixture.runtime.sources.length, 0);
      updateRecordedVehicleEngine(identity, state, DEFAULT_VEHICLE_AUDIO); await settle();
      assert.equal(fixture.runtime.sources.length, 0, "ready buffers alone do not start playback");
      assert.ok(updateRecordedVehicleEngine(identity, state, DEFAULT_VEHICLE_AUDIO));
      silenceRecordedVehicleEngine();
    });

    await t.test("other road families never fetch or play the starter-coupe recording", async () => {
      reset(); const abort = new AbortController(), audio = startGarageDepartureAudio(abort.signal, "camaro");
      await settle(); audio.buckle(); await settle(); await settle();
      audio.move(4);
      assert.equal(fixture.runtime.buffers.some(buffer => buffer.clip === "engine-idle" || buffer.clip === "engine-pull"), false);
      assert.ok(fixture.runtime.sources.some(source => source.loop && !source.buffer?.clip), "normal family synthesis is available during departure");
      assert.equal(updateRecordedVehicleEngine({ ...identity, vehicleId: "camaro" },
        projectVehicleSound({ ...freshSnapshot().entities[0], vehicle_id: "camaro" }), DEFAULT_VEHICLE_AUDIO), undefined);
      abort.abort(); assert.ok(fixture.runtime.sources.every(source => source.stops > 0));
    });

    await t.test("identity changes, stale snapshots, loading and disconnect reject handoff", async () => {
      const changes = [
        () => fixture.social.setState({ view: { profile: { id: "account", active_character_id: "other-career" } } }),
        () => fixture.social.setState({ view: { profile: { id: "other-account", active_character_id: "career" } } }),
        () => { fixture.network.getState().snapshot.entities[0].vehicle_id = "camaro"; },
        () => { fixture.network.getState().snapshot.received_at_ms = performance.now() - 401; },
        () => fixture.network.setState({ room_id: 8 }),
        () => fixture.network.setState({ connected: false }),
        () => fixture.ui.setState({ isModeLoading: true }),
        () => fixture.ui.setState({ overlay: "pause" }),
      ];
      for (const change of changes) {
        reset(); const { audio, abort } = await boarded(); audio.apron();
        fixture.ui.setState({ screen: "sandbox" }); fixture.network.setState({ snapshot: freshSnapshot() }); change();
        const idle = fixture.runtime.sources.find(source => source.buffer?.clip === "engine-idle");
        audio.handoff(); abort.abort(); assert.equal(idle.stops, 1);
      }
    });

    await t.test("engine gain, master, game mute and visibility silence their owned sources", async () => {
      reset(); const { audio, abort } = await boarded(); audio.move(4);
      const idle = fixture.runtime.sources.find(source => source.buffer?.clip === "engine-idle");
      const pull = fixture.runtime.sources.find(source => source.buffer?.clip === "engine-pull");
      fixture.settings.setState({ engines: 0 }); assert.equal(idle.stops, 1);
      assert.equal(pull.connections[0].gain.value, 0);
      fixture.settings.setState({ engines: .8 });
      fixture.game.setState({ sound: false });
      assert.ok(fixture.runtime.sources.every(source => source.stops > 0));
      fixture.game.setState({ sound: true });
      document.hidden = true; document.dispatchEvent(new Event("visibilitychange"));
      assert.ok(fixture.runtime.sources.every(source => source.stops > 0));
      document.hidden = false; document.dispatchEvent(new Event("visibilitychange"));
      fixture.settings.setState({ master: 0 }); assert.ok(fixture.runtime.sources.every(source => source.stops > 0));
      abort.abort();
    });
  } finally {
    await server.close(); globalThis.document = originalDocument; globalThis.fetch = originalFetch; delete globalThis.__garageAudioFixture;
  }
});
