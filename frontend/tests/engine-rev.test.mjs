import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";
import { PerspectiveCamera } from "three";
import { audioRuntime } from "./helpers/vehicleAudioRuntime.mjs";
import { DEFAULT_VEHICLE_AUDIO as mix } from "../src/audio/audioSettings.ts";
import { vehicleAudioProfile } from "../src/audio/audioProfiles.ts";
import { createVehicleAudioEngine } from "../src/audio/vehicleAudioEngine.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";

const ear = { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] };
const level = source => source.connections[0].connections[0].gain.value;
test("kit response follows stage, RPM and lift on the recorded and procedural paths", () => {
  function listen(kit, stage = 1, vehicleId = "ae86", external = false) {
    const runtime = audioRuntime(), engine = createVehicleAudioEngine(() => runtime);
    const feed = external ? { id: "local", feed: { route() {} } } : undefined;
    const state = {
      id: "local", vehicleId, profile: vehicleAudioProfile(vehicleId), position: [0, 0, -1], running: true,
      rpm: 6000, load: 1, speed: 0, slip: 0, rolling: 0, gear: 0, boost: false, respawns: 0,
      engineSetup: { kit, stages: { turbo: kit === "factory" ? 0 : stage } },
    };
    const tick = (settings = mix) => {
      runtime.context.currentTime += .05;
      engine.update([state], ear, settings, .05, 0, feed);
    };
    tick();
    const tone = runtime.sources.at(-2), air = runtime.sources.at(-1);
    const attack = level(tone);
    for (let i = 0; i < 30; i++) tick();
    const full = level(tone), pitch = tone.frequency.value;
    state.load = 0;
    tick();
    const release = level(air), coasting = tone.frequency.value;
    tick({ ...mix, turbo: 0 });
    assert.equal(level(tone) + level(air), 0);
    assert.equal(runtime.sources.length, external ? 3 : 4);
    engine.dispose();
    return { attack, full, pitch, release, coasting };
  }
  const single = listen("single"), twin = listen("twin"), blower = listen("blower", 1, "brz", true);
  assert.equal(listen("factory").full, 0);
  assert.ok(listen("factory", 0, "skyline34").release > 0);
  assert.ok(twin.attack > single.attack && twin.pitch > single.pitch);
  assert.ok(single.release > 0 && twin.release > 0);
  assert.ok(listen("single", 3).full > single.full);
  assert.ok(blower.full > 0);
  assert.equal(blower.release, 0);
  assert.equal(blower.pitch, blower.coasting);
});

test("Engine Shop auditions a draft and Compare, then driving uses only the installed local kit", { timeout: 15000 }, async t => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost/", pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
  const { context, sources } = audioRuntime();
  context.createDynamicsCompressor = () => ({
    ...context.createGain(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {},
  });
  window.AudioContext = function () { return context; };
  const timers = new Set();
  window.setInterval = fn => { timers.add(fn); return fn; };
  window.clearInterval = fn => timers.delete(fn);
  const entity = id => ({ id, vehicle_id: "ae86", vehicle_mask: VehicleFlags.ENGINE_ON,
    position: [0, 0, -1], rpm: 6000, engine_torque: 550, rotation: [0, 0, 0, 1] });
  globalThis.engineTestFleet = [entity("driver"), entity("other")];
  const mocks = {
    networkStore: "export const useNetworkStore={getState:()=>({connected:true, playerId:'driver', room_id:1, snapshot:{received_at_ms:performance.now(),entities:globalThis.engineTestFleet}})}",
    inputStore: "export const inputRef={current:{throttle:1}},useInputStore={subscribe:()=>()=>{}}",
    uiStore: "export const useUIStore={getState:()=>({screen:'sandbox',overlay:null})}",
    garageParkingStore: "export const useGarageParking={getState:()=>({})}",
    socialStore: "export const useSocialStore={getState:()=>({})}",
    worldStore: "export const useWorldStore={getState:()=>({})}",
    recordedVehicleEngine: "export function silenceRecordedVehicleEngine(){} export function updateRecordedVehicleEngine(){}",
  };
  const vite = await createServer({
    configFile: false, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    plugins: [{ name: "local-driver", enforce: "pre",
      resolveId(id) { const name = id.split("/").at(-1); if (Object.hasOwn(mocks, name)) return "\0" + name; },
      load(id) { if (id.startsWith("\0")) return mocks[id.slice(1)]; } }],
  });
  const root = createRoot(document.querySelector("main"));
  t.after(async () => {
    await act(async () => root.unmount());
    await vite.close();
    dom.window.close();
    for (const key of ["window", "document", "localStorage", "IS_REACT_ACT_ENVIRONMENT", "engineTestFleet"]) delete globalThis[key];
  });
  const { EngineShop } = await vite.ssrLoadModule("/src/game/heroes/EngineShop.tsx");
  const { useGameStore } = await vite.ssrLoadModule("/src/store/presentation/gameStore.ts");
  const { installEngine, installedEngine } = await vite.ssrLoadModule("/src/vehicles/engine/engineBuild.ts");
  const { startVehicleAudioMixer } = await vite.ssrLoadModule("/src/audio/vehicleAudioMixer.ts");
  const click = selector => act(async () => document.querySelector(selector).click());
  const tick = () => { context.currentTime += .05; for (const fn of timers) fn(); };
  const rev = async () => {
    await click("[data-engine-rev]");
    await t.waitFor(() => assert.equal(timers.size, 1));
    for (let i = 0; i < 24; i++) tick();
    return level(sources.at(-2));
  };
  await act(async () => root.render(createElement(EngineShop, { vehicle: "ae86", view() {}, reduced: true })));
  assert.equal(document.querySelector("[data-engine-spin]"), null);
  await click("[data-kit=blower]");
  assert.ok(await rev() > 0);
  assert.equal(installedEngine("ae86").kit, "factory");
  await click("[data-engine-compare]");
  assert.equal(timers.size, 0);
  assert.equal(await rev(), 0);
  for (let i = 0; i < 30; i++) tick();
  assert.equal(timers.size, 0);
  await click("[data-engine-compare]");
  await click("[data-engine-apply]");
  assert.equal(installedEngine("ae86").kit, "blower");
  await rev();
  await rev();
  assert.equal(sources.filter(s => !s.stops).length, 4);
  await act(async () => useGameStore.setState({ sound: false }));
  assert.equal(timers.size, 0);
  assert.ok(document.querySelector("[data-engine-rev]").disabled);
  await act(async () => useGameStore.setState({ sound: true }));
  await rev();
  document.dispatchEvent(new window.Event("visibilitychange"));
  assert.equal(timers.size, 0);
  await rev();
  await act(async () => root.render(null));
  assert.equal(timers.size, 0);
  assert.ok(sources.every(s => s.stops === 1));

  const stop = startVehicleAudioMixer(new PerspectiveCamera());
  tick();
  assert.ok(level(sources.at(-6)) > 0, "installed blower on local AE86");
  assert.equal(level(sources.at(-2)), 0, "another player's AE86 stays naturally aspirated");
  installEngine("ae86", { kit: "factory", stages: {} });
  tick();
  assert.equal(level(sources.at(-6)), 0);
  stop();
  assert.ok(sources.every(s => s.stops === 1));
});
