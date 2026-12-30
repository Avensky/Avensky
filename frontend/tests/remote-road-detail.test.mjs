import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { act, createElement } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { vehicleModelUrl, vehicleLodUrl } from "../src/vehicles/assetCatalog.ts";
import { remoteRoadDetail } from "../src/vehicles/damage/remoteRoadDetail.ts";
import { vehicleAsset } from "../src/worldBuilder/vehicles/vehicleCatalog.ts";

const a = { id: "a", vehicle_id: "camaro" }, b = { id: "b", vehicle_id: "brz" };
const pose = road_parts => ({ health: { road_parts } });

test("only visible, close production pilots with persistent damage use a full rig", () => {
  for (const vehicle_id of ["brz", "camaro", "ae86", "supra"]) {
    const car = { id: "guest", vehicle_id };
    for (let shift = 0; shift <= 12; shift += 2) {
      for (const state of [2, 3]) {
        const mask = state << shift;
        const selection = remoteRoadDetail(false, undefined, () => pose(mask));
        selection.consider(car, "near", 10, mask);
        assert.equal(selection.selected, car);
      }
    }
  }
  // The A80 uses the staging rig directly. It has no instanced fleet tier.
  assert.equal(vehicleAsset("stage-supra-1998"), undefined);
  const noPoseRead = () => assert.fail("ineligible cars must not request a pose");
  const skipped = remoteRoadDetail(false, undefined, noPoseRead);
  for (const mask of [undefined, 0, 0x1555, -1, 0x4002, 2.5]) skipped.consider(a, "near", 1, mask);
  for (const level of [null, "far", "medium"]) skipped.consider(a, level, 1, 3);
  skipped.consider(a, "near", 30, 3);
  skipped.consider({ ...a, vehicle_id: "tank" }, "near", 1, 3);
  assert.equal(skipped.selected, undefined);
  const low = remoteRoadDetail(true, a, noPoseRead);
  low.consider(a, "near", 1, 3);
  assert.equal(low.selected, undefined);
});

test("a single winner waits for visible damage and resists brief distance changes", () => {
  const delayed = remoteRoadDetail(false, undefined, () => pose(0));
  delayed.consider(a, "near", 3, 3);
  assert.equal(delayed.selected, undefined);
  function pick(current, first, second) {
    const selector = remoteRoadDetail(false, current, () => pose(3));
    selector.consider(a, "near", first, 3);
    selector.consider(b, "near", second, 3);
    return selector.selected;
  }
  assert.equal(pick(undefined, 7, 6), b);
  assert.equal(pick(b, 5, 6), b);
  assert.equal(pick(b, 3, 6), a);
  assert.equal(pick(a, 14, 12), a);
  assert.equal(pick(a, 14.01, 12), undefined);
});

test("the roster hands off exactly one exterior through loading, damage, low detail and repair", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("camaro"), import.meta.url));
  if (bytes.toString("ascii", 0, 4) !== "glTF" && process.env.REQUIRE_GARAGE_GLB !== "1") return t.skip("Hydrate Camaro");
  const full = await loadVehicleGeometry(bytes);
  const near = await loadVehicleGeometry(await readFile(new URL("../public" + vehicleLodUrl("camaro", "near"), import.meta.url)));
  t.mock.method(GLTFLoader.prototype, "loadAsync", async () => near);
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost", pretendToBeVisual: true });
  const previous = new Map();
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: dom.window.requestAnimationFrame, cancelAnimationFrame: dom.window.cancelAnimationFrame })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  let vite, renderer, root;
  try {
    // Delay only the asset hook. The fleet, full rig, network store, frame
    // callbacks and Three scene are real. No WebGL submission is required.
    vite = await createServer({ configFile: false, appType: "custom", logLevel: "error",
      esbuild: { jsx: "automatic" }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] }, plugins: [{ name: "delay-full-vehicle",
        load(id) {
          // These two Camaros never mount a BRZ cockpit. Its map would
          // otherwise import the entire city construction asset catalog.
          if (id.endsWith("/BrzDriverCockpit.tsx")) return "export const BrzDriverCockpit = () => null;";
          if (id.endsWith("/src/assets/useAssetGLTF.ts")) return `
            let loaded, release;
            const pending = new Promise(resolve => release = resolve);
            export const complete = model => { loaded = model; release(); };
            export const useAssetGLTF = () => { if (!loaded) throw pending; return loaded; };
            useAssetGLTF.preload = () => {};
          `;
        },
      }] });
    const load = path => vite.ssrLoadModule("/src/" + path);
    const { VehicleRoster } = await load("vehicles/VehicleRoster.tsx");
    const { complete } = await load("assets/useAssetGLTF.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useRenderSettingsStore: settings } = await load("store/presentation/renderSettingsStore.ts");
    (await load("store/presentation/debugViewStore.ts")).useDebugViewStore.setState({ interpolationEnabled: false });
    (await load("store/world/worldStore.ts")).useWorldStore.setState({ mode: "glb" });
    (await load("store/menus/uiStore.ts")).useUIStore.setState({ screen: "sandbox", overlay: null });
    settings.setState({ lowDetail: false });
    const {initialWheels,editWheels}=await load("game/heroes/wheelStudio.ts");
    const setups=["#a10000","#0000b2"].map(face=>editWheels(initialWheels("camaro"),"both",{face}));
    let tick = 0, time = 0;
    const send = (one, two) => network.setState({ connected: true, playerId: "viewer", snapshot: {
      tick: ++tick, entities: [one, two].map((mask, i) => ({ ...pose(mask), id: i ? "b" : "a",
        appearance: {wheels:structuredClone(setups[i])},
        vehicle_id: "camaro", kind: "car", position: [0, 0, -3*i], rotation: [0, 0, 0, 1] })),
    } });
    send(0, 0);
    const canvas = document.querySelector("canvas");
    extend(THREE);
    renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    await act(async () => { root = renderer.render(createElement(VehicleRoster)); });
    const frame = () => act(async () => root.getState().advance(time += .12, false));
    const scene = root.getState().scene;
    function check(expected, measure = false) {
      const batch = [], detailed = [];
      let meshes = 0, triangles = 0;
      scene.traverseVisible(node => {
        if (node.isInstancedMesh && node.name.endsWith("-paint")) {
          assert.equal(node.count, node.userData.cameraVehicleRoster.length);
          batch.push(...node.userData.cameraVehicleRoster.map(car => car.id));
        }
        if (node.name.startsWith("vehicle-presentation-")) detailed.push(node.name.slice("vehicle-presentation-".length));
        if (measure && node.isMesh && (!node.isInstancedMesh || node.count)) {
          meshes++;
          triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3 *
            (node.isInstancedMesh ? node.count : 1);
        }
      });
      assert.deepEqual([...batch, ...detailed].sort(), ["a", "b"]);
      assert.deepEqual(detailed, expected ? [expected] : []);
      const rims=scene.getObjectsByProperty("name","Garage rim");
      assert.equal(rims.length,expected?4:0);
      for(const rim of rims)assert.equal(rim.material[0].color.getHexString(),expected==="a"?"a10000":"0000b2");
      if (measure) t.diagnostic(`${expected ? "One promoted Camaro" : "Two instanced Camaros"}: ${meshes} visible meshes, ${triangles} triangles before GPU culling`);
    }
    await frame(); await frame(); check(undefined, true);
    const lostHood = 3 << 12;
    await act(async () => send(lostHood, lostHood));
    await frame(); await frame(); check(); // The fallback is the sole exterior during loading.
    await act(async () => complete(full));
    await frame(); check("a", true);
    const original=scene.getObjectByName("Garage rim").geometry;
    for(let i=0;i<8;i++) {
      await act(async () => send(lostHood, lostHood));
      await frame(); check("a");
      assert.equal(scene.getObjectByName("Garage rim").geometry,original);
    }
    const hood = () => scene.getObjectsByProperty("name", "HOOD").find(node => node.isMesh);
    assert.equal(hood().visible, false);
    assert.equal(scene.getObjectByName("road-debris-hood"), undefined);
    await act(async () => send(lostHood | 3, lostHood));
    await frame(); check("a");
    assert.ok(scene.getObjectByName("road-debris-left"), "a new loss still releases a mirror");
    await act(async () => settings.setState({ lowDetail: true }));
    await frame(); check();
    await act(async () => settings.setState({ lowDetail: false }));
    await frame(); await frame(); check("a");
    assert.equal(hood().visible, false);
    assert.equal(scene.getObjectByName("road-debris-hood"), undefined);
    assert.equal(scene.getObjectByName("road-debris-left"), undefined);
    await act(async () => send(0, lostHood));
    await frame(); await frame(); check("b");
    await act(async () => send(0, 0));
    await frame(); await frame(); check();
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
    dom.window.close();
  }
});

test("a nearby upgraded coupe can reuse an idle rig but cannot displace visible damage", () => {
  for (const reverse of [false, true]) {
    const selector = remoteRoadDetail(false, b, id => pose(id === b.id ? 0 : 3));
    if (reverse) selector.consider(a, "near", 10, 3);
    selector.consider(b, "near", 2, 0, true);
    if (!reverse) {
      assert.equal(selector.selected, b);
      selector.consider(a, "near", 10, 3);
    }
    assert.equal(selector.selected, a);
  }
  const skip = () => assert.fail("no pose requested");
  for (const [low, level, d, car] of [[true, "near", 2, b], [false, "medium", 5, b],
    [false, "near", 11, b], [false, "near", 1, a]]) {
    const selector = remoteRoadDetail(low, undefined, skip);
    selector.consider(car, level, d, 0, true);
    assert.equal(selector.selected, undefined);
  }
});

test("a fitted AE86 uses one nearby detail slot and releases it on reset or damage to another car", () => {
  const car = { id:"trueno", vehicle_id:"ae86" };
  const noRead = () => assert.fail("ineligible AE86 must not request a pose");
  for (const [low, level, distance, fitted] of [[true,"near",2,true], [false,"medium",4,true],
    [false,"near",11,true], [false,"near",3,false]]) {
    const selector = remoteRoadDetail(low, undefined, noRead);
    selector.consider(car, level, distance, 0, fitted);
    assert.equal(selector.selected, undefined);
  }
  const select = (current, distance, fitted) => {
    const selector = remoteRoadDetail(false, current, () => pose(0));
    selector.consider(car, "near", distance, 0, fitted);
    return selector.selected;
  };
  assert.equal(select(undefined, 10, true), car);
  assert.equal(select(car, 14, true), car);
  assert.equal(select(car, 14.1, true), undefined);
  assert.equal(select(car, 2, false), undefined);
  for (const damageFirst of [true, false]) {
    const selector = remoteRoadDetail(false, car, id => pose(id === a.id ? 3 : 0));
    if (damageFirst) selector.consider(a, "near", 10, 3);
    selector.consider(car, "near", 1, 0, true);
    if (!damageFirst) selector.consider(a, "near", 10, 3);
    assert.equal(selector.selected, a);
  }
});
