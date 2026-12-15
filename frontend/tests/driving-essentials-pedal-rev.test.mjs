import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { PerspectiveCamera } from "three";
import { audioRuntime } from "./helpers/vehicleAudioRuntime.mjs";
import { DEFAULT_VEHICLE_AUDIO } from "../src/audio/audioSettings.ts";
import { createPedalPress } from "../src/audio/pedalRev.ts";

test("a held pedal, trigger noise and negative throttle never count as a fresh gas press", () => {
  let count = 0;
  const observe = createPedalPress(1, () => count++);
  [1, .4, .8, 0, -.7, .03, .07, .12].forEach(observe);
  assert.equal(count, 0);
  [.16, .13, .17, .6, 1, 1, .08, .9].forEach(observe);
  assert.equal(count, 1);
  [.04, .75, 0, 1, 0].forEach(observe);
  assert.equal(count, 3);
});

test("the driving mixer retriggers the garage pull per gas tap without restarting the engine", async () => {
  const original = { document: globalThis.document, window: globalThis.window, fetch: globalThis.fetch };
  const driver = { id: "driver", vehicle_id: "frs", room_id: 7, speed: 0, rpm: 900, gear: 0, wheels: [],
    position: [0, 0, 0], rotation: [0, 0, 0, 1], health: { stats: { respawns: 0 } } };
  const snapshot = { received_at_ms: 0, entities: [driver] };
  const fixture = {
    camera: new PerspectiveCamera(), hold: new Set(), decodes: [],
    network: { connected: true, room_id: 7, playerId: driver.id, snapshot },
    ui: { screen: "sandbox", overlay: null, isModeLoading: false },
    settings: { ...DEFAULT_VEHICLE_AUDIO }, game: { sound: true },
    social: { view: { profile: { id: "account" } } },
  };
  fixture.runtime = audioRuntime(fixture);
  globalThis.__pedalTest = fixture;
  const mocks = {
    react: "export const useEffect=setup=>{f.cleanup=setup()}",
    fiber: "export const useThree=select=>select(f)",
    networkStore: "export const useNetworkStore={getState:()=>f.network}",
    uiStore: "export const useUIStore={getState:()=>f.ui}",
    gameStore: "export const useGameStore={getState:()=>f.game}",
    worldStore: "export const useWorldStore={getState:()=>({})}",
    socialStore: "export const useSocialStore={getState:()=>f.social}",
    garageParkingStore: "export const useGarageParking={getState:()=>({committingDeparture:false})}",
    audioEnvironment: "export const tunnelReverbAt=()=>0",
    vehicleAudioSettings: "export const useVehicleAudioSettings={getState:()=>f.settings}",
    runtimeAssets: "export const stagingAssetsEnabled=true,assetAvailable=()=>true,assetUrl=path=>path",
    sharedAudio: `export const peekVehicleAudio=()=>f.runtime,unlockVehicleAudio=peekVehicleAudio;
      export const smoothAudioParam=(param,value)=>{param.value=value}`,
  };
  const prefix = "\0pedal-fixture:";
  const server = await createServer({
    configFile: false, root: fileURLToPath(new URL("..", import.meta.url)), appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{ name: "pedal-fixture", enforce: "pre",
      resolveId(id) {
        const name = id.split("/").at(-1).replace(/\.ts$/, "");
        if (Object.hasOwn(mocks, name)) return prefix + name;
      },
      load(id) { if (id.startsWith(prefix)) return "const f=globalThis.__pedalTest;" + mocks[id.slice(prefix.length)]; },
    }],
  });
  try {
    const { VehicleAudioScene } = await server.ssrLoadModule("/src/audio/VehicleAudioScene.tsx");
    const { useInputStore } = await server.ssrLoadModule("/src/store/input/inputStore.ts");
    const { VehicleFlags } = await server.ssrLoadModule("/src/store/input/protocol/inputMasks.ts");
    driver.vehicle_mask = VehicleFlags.ENGINE_ON;
    let tick;
    globalThis.window = Object.assign(new EventTarget(), { setInterval(fn) { tick = fn; return 1; }, clearInterval() {} });
    globalThis.document = Object.assign(new EventTarget(), { hidden: false });
    globalThis.fetch = async url => ({ ok: true, arrayBuffer: async () => ({ clip: url.split("/").at(-1).split(".")[0] }) });
    const { sources, context, buffers } = fixture.runtime;
    const press = (source, throttle) => useInputStore.getState().setAnalogFromSource(source, { throttle });
    const taps = () => sources.filter(s => s.buffer?.clip === "engine-pull");
    const fresh = () => { snapshot.received_at_ms = performance.now(); };
    const settle = () => new Promise(resolve => setImmediate(resolve));
    VehicleAudioScene();
    fresh(); tick(); await settle(); fresh(); tick();
    const idle = sources.find(s => s.buffer?.clip === "engine-idle");
    assert.ok(idle);
    for (const source of ["keyboard", "gamepad", "touch-pedals", "touch-throttle"]) {
      context.currentTime += .09;
      const before = taps().length;
      press(source, 1); press(source, .7); press(source, 0);
      assert.equal(taps().length, before + 1, "even a complete tap between mixer ticks gets one rev");
      const latest = taps().at(-1);
      assert.equal(latest.loop, false);
      assert.deepEqual(latest.startArgs, [context.currentTime, .45, .43]);
      assert.equal(latest.connections[0].connections[0], idle.connections[0].connections[0], "same engine filter");
      if (before) assert.equal(taps().at(-2).stops, 1, "replace the previous tail");
    }
    press("keyboard", 1);
    for (let i = 0; i < 12; i++) { context.currentTime += .05; tick(); }
    press("keyboard", 0); press("gamepad", -1); press("gamepad", 0);
    assert.equal(taps().length, 5);
    assert.equal(buffers.filter(b => b.clip === "engine-pull").length, 1);
    assert.equal(idle.starts, 1); assert.equal(idle.stops, 0);
    driver.health.stats.respawns++; tick();
    assert.equal(taps().at(-1).stops, 1);
    const tap = () => { press("keyboard", 1); press("keyboard", 0); };
    fixture.ui.overlay = "pause"; tap(); fixture.ui.overlay = null;
    fixture.settings.engines = 0; tap(); fixture.settings.engines = 1;
    fixture.game.sound = false; tap(); fixture.game.sound = true;
    document.hidden = true; tap(); document.hidden = false;
    fixture.network.connected = false; tap(); fixture.network.connected = true;
    snapshot.received_at_ms = performance.now() - 500; tap(); fresh();
    driver.vehicle_mask = 0; tap(); driver.vehicle_mask = VehicleFlags.ENGINE_ON;
    driver.vehicle_id = "camaro";
    const firstFamilySource = sources.length;
    fresh(); tick();
    const family = sources[firstFamilySource], pitch = family.playbackRate.value;
    const exhaust = family.connections[0].connections[0].gain;
    const idleGain = exhaust.value;
    tap(); context.currentTime += .05; tick();
    assert.ok(exhaust.value > idleGain * 1.25, "the low engine tone carries a short tap even after release");
    assert.equal(family.playbackRate.value, pitch, "the server still controls engine pitch");
    for (let i = 0; i < 20; ++i) { context.currentTime += .05; tick(); }
    assert.ok(exhaust.value < idleGain * 1.01, "the accent settles back to idle");
    assert.equal(family.starts, 1);
    assert.equal(taps().length, 5, "muted, stale, parked and other engine families never play the coupe clip");

    fixture.runtime = audioRuntime(fixture);
    fixture.hold.add("engine-pull");
    driver.vehicle_id = "brz"; fresh(); tick(); await settle(); tick(); tap();
    fixture.decodes.splice(0).forEach(resolve => resolve()); await settle(); tick();
    const newTaps = () => fixture.runtime.sources.filter(s => s.buffer?.clip === "engine-pull");
    assert.equal(newTaps().length, 0, "a late decode cannot replay the missed tap");
    tap(); assert.equal(newTaps().length, 1);
    fixture.cleanup(); fixture.cleanup = undefined;
    assert.equal(newTaps()[0].stops, 1);
    tap(); assert.equal(newTaps().length, 1, "teardown releases the input subscription");
  } finally {
    fixture.cleanup?.();
    Object.assign(globalThis, original);
    delete globalThis.__pedalTest;
    await server.close();
  }
});
