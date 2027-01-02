import test from "node:test";
import { audioRuntime } from "./helpers/vehicleAudioRuntime.mjs";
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
const settle = () => new Promise(resolve => setImmediate(resolve));
const snapshot = () => ({ received_at_ms: performance.now(), entities: [{ id: "driver", room_id: 7, vehicle_id: "brz",
  position: [0, 0, 0], rotation: [0, 0, 0, 1], vehicle_mask: 1, rpm: 900, speed: 0,
  wheels: [], health: { defeated: false, stats: { respawns: 0 } } }] });
const identity = { accountId: "account", characterId: "career", playerId: "driver", roomId: 7, vehicleId: "brz", respawns: 0 };

test("only the live world owns recorded engines and shared clip decoding", { timeout: 10000 }, async t => {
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
    const { updateRecordedVehicleEngine, silenceRecordedVehicleEngine } = await server.ssrLoadModule("/src/audio/recordedVehicleEngine.ts");
    const { projectVehicleSound } = await server.ssrLoadModule("/src/audio/vehicleSoundModel.ts");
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
    await t.test("clip requests coalesce per context and release and failed availability stays optional", async () => {
      reset(); const first = loadGarageAudioClip("engine-idle", fixture.runtime.context), second = loadGarageAudioClip("engine-idle", fixture.runtime.context);
      assert.equal(first, second); await first; assert.equal(fixture.runtime.buffers.length, 1);
      fixture.release = "next-verified";
      await loadGarageAudioClip("engine-idle", fixture.runtime.context); assert.equal(fixture.runtime.buffers.length, 2);
      fixture.missing.add("/models/garage-departure/engine-pull.bin");
      assert.equal(await loadGarageAudioClip("engine-pull", fixture.runtime.context), null);
      fixture.missing.clear(); fixture.release = "verified";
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
      reset();
      assert.equal(updateRecordedVehicleEngine({ ...identity, vehicleId: "camaro" },
        projectVehicleSound({ ...freshSnapshot().entities[0], vehicle_id: "camaro" }), DEFAULT_VEHICLE_AUDIO), undefined);
      await settle();
      assert.equal(fixture.runtime.sources.length, 0);
    });

    await t.test("one engine mix per identity survives repeated updates and releases on mute", async () => {
      reset();
      const state = projectVehicleSound(freshSnapshot().entities[0]);
      const update = (owner, settings = DEFAULT_VEHICLE_AUDIO) => updateRecordedVehicleEngine(owner, state, settings);
      for (const owner of [identity, { ...identity, characterId: "another" }, { ...identity, roomId: 19 }]) {
        const previous = fixture.runtime.sources.slice();
        update(owner);
        assert.ok(previous.every(source => source.stops === 1), "the previous engine released every layer once");
        await settle();
        const feed = update(owner);
        assert.ok(feed);
        const layers = fixture.runtime.sources.filter(source => source.loop && !source.stops);
        assert.equal(layers.length, 3, "one recorded idle, mid and high mix");
        for (let i = 0; i < 5; i++) assert.equal(update(owner), feed);
        assert.deepEqual(fixture.runtime.sources.filter(source => source.loop && !source.stops), layers);
      }
      update(identity, { ...DEFAULT_VEHICLE_AUDIO, engines: 0 });
      assert.ok(fixture.runtime.sources.every(source => source.stops > 0));
      silenceRecordedVehicleEngine();
    });
  } finally {
    await server.close(); globalThis.document = originalDocument; globalThis.fetch = originalFetch; delete globalThis.__garageAudioFixture;
  }
});
