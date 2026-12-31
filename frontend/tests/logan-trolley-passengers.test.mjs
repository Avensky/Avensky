import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";
import { railPoint } from "../src/world/loganTrolley.ts";

// Observe the real shuttle and hero loader. No private meshes are needed.
const boundary = {
  name: "logan-cabin", enforce: "pre",
  resolveId(id, from) {
    if (from?.endsWith("/LoganShuttle.tsx") && id.endsWith("/RegionalTransit")) return "\0shell";
    if (id === "virtual:tram" || from?.endsWith("/TrolleySection.tsx") &&
      (id.endsWith("/runtimeAssets") || id.endsWith("/useAssetGLTF"))) return "\0tram";
    if (id === "virtual:riders" || from?.endsWith("/LoganPassengers.tsx") && id.endsWith("/HubCharacter")) return "\0riders";
    if (from?.endsWith("/HubCharacter.tsx") && id.endsWith("/useAssetGLTF")) return "\0missing";
  },
  load(id) {
    if (id === "\0shell") return "export const Boxes=()=>null,TrolleyShell=()=>null";
    if (id === "\0missing") return "export const useAssetGLTF=()=>({scene:null});useAssetGLTF.clear=()=>{}";
    if (id === "\0tram") return `
      import { Group, Mesh, MeshStandardMaterial, Texture } from "three";
      export const scene = new Group(), state = { available:false };
      export const glass = new MeshStandardMaterial({ name:"Glass", map:new Texture(), transparent:true });
      export const trim = new MeshStandardMaterial({ name:"Trim" });
      for (const name of ["Front","Rear"]) {
        const mesh = new Mesh(undefined,[glass, trim]);
        mesh.name = name;
        scene.add(mesh);
      }
      export const stagingAssetsEnabled = true, assetAvailable = () => state.available;
      export const useAssetGLTF = () => ({scene});
    `;
    if (id === "\0riders") return `
      import { createElement } from "react";
      import { HubCharacter as Real } from "/src/game/hub/HubCharacter.tsx";
      export const requests = new Map();
      export function HubCharacter(props) {
        requests.set(props.actorId, props);
        return createElement(Real,props);
      }
    `;
  },
};

test("Logan carries dressed hero variants on the fitted car only and releases them at distance", async t => {
  const dom = new JSDOM("", { url:"http://localhost/", pretendToBeVisual:true });
  const old = new Map();
  for (const [key,value] of Object.entries({ window:dom.window, document:dom.window.document,
    localStorage:dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT:true })) {
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
    Object.defineProperty(globalThis,key,{ value, configurable:true, writable:true });
  }
  let vite, root;
  t.after(async () => {
    if (root) await act(async () => root.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key,descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  });
  vite = await createServer({ root:fileURLToPath(new URL("..",import.meta.url)),
    server:{ middlewareMode:true, hmr:false, ws:false }, appType:"custom",
    logLevel:"error", optimizeDeps:{ noDiscovery:true, include:[] }, plugins:[boundary],
    define:{ __VILLAGER_MODEL_URL__:"null", __VILLAGER_PORTRAIT_URL__:"null",
      __ROOK_MODEL_URL__:"null", __ROOK_PORTRAIT_URL__:"null" } });
  const load = path => vite.ssrLoadModule(path);
  const { LoganShuttle } = await load("/src/world/LoganShuttle.tsx");
  const { useNetworkStore } = await load("/src/store/session/networkStore.ts");
  const { heroVariant } = await load("/src/game/characters/heroVariants.ts");
  const { prepareBusHero } = await load("/src/vehicles/bus/busHero.ts");
  const { requests } = await load("virtual:riders");
  const { state, glass, trim } = await load("virtual:tram");
  extend(THREE);
  root = createRoot(new EventTarget());
  await root.configure({ frameloop:"never", size:{ width:640, height:360, top:0, left:0 },
    gl:{ render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio:() => 1 } });
  let store, tick = 0;
  const render = () => act(async () => { store = root.render(createElement(LoganShuttle,{ manifest:{} })); });
  await render();
  const { camera, advance, scene } = store.getState();
  const frame = async (distance, side) => {
    const p = railPoint(distance,side);
    camera.position.set(p.x,14.5,p.z);
    useNetworkStore.setState({ snapshot:{ tick:++tick, entities:[], simulation_time_s:distance / 10,
      logan_trolley:{ start:0, outbound:true } } });
    await act(async () => advance(tick,false));
  };
  await frame(0,10);
  await frame(0,10);
  assert.ok(!scene.getObjectByName("logan-trolley-cabin"));
  assert.equal(requests.size,0);
  state.available = true;
  await render();
  await frame(0,10);
  const cabin = scene.getObjectByName("logan-trolley-cabin");
  const [front, frontTrim] = scene.getObjectByName("Front").material;
  assert.notEqual(front,glass);
  assert.equal(front.map,glass.map);
  assert.equal(front.depthWrite,false);
  assert.equal(frontTrim,trim);
  assert.equal(scene.getObjectByName("Rear").material[0],glass);
  assert.equal(glass.opacity,1);
  assert.ok((1 - 140 / 255 * front.opacity) ** 2 > .5 && front.opacity > .4);
  let disposed = 0;
  front.addEventListener("dispose",() => disposed++);
  const riders = [...requests.values()];
  assert.equal(riders.length,2);
  assert.deepEqual(riders.map(p => p.look.character.id),["mara-vega","jules-okafor"]);
  assert.deepEqual(riders.map(p => p.bus.position),[[.948,.98,.8],[.948,.977,1.53]]);
  cabin.traverse(node => assert.ok(!node.isMesh, "missing hero assets keep the seat empty"));
  for (const [i,props] of riders.entries()) {
    assert.equal(props.heroOnly,true);
    assert.equal(props.look,heroVariant(i+1));
    assert.ok(!props.allowLocalAssetFiles);
    assert.deepEqual(cabin.children[i].position.toArray(),props.bus.position);
    const body = props.look.female ? "female" : "male";
    const rig = await readFile(new URL("./fixtures/villager-" + body + "-rig.json",import.meta.url),"utf8");
    const { scene:hero } = await new GLTFLoader().parseAsync(rig,"");
    const seat = cabin.children[i];
    seat.add(hero);
    const at = name => cabin.worldToLocal(hero.getObjectByName(name).getWorldPosition(new THREE.Vector3()));
    const ankle = at("foot_l").y - seat.position.y;
    const pose = prepareBusHero(hero,props.bus);
    assert.ok(pose);
    for (const distance of [0,250,500]) {
      await frame(distance,10);
      const p = railPoint(distance + 1.335 + seat.position.z,seat.position.x);
      assert.ok(seat.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(p.x,13 + seat.position.y,p.z)) < .001);
      assert.ok(Math.abs(at("pelvis").y - seat.position.y - .1) < .001);
      for (const foot of ["foot_l","foot_r"]) assert.ok(Math.abs(at(foot).y - ankle - .455) < .009);
    }
    pose.stop();
    seat.remove(hero);
  }
  await frame(500,65);
  assert.equal(cabin.children.length,0);
  await frame(500,50);
  assert.equal(cabin.children.length,0);
  await frame(500,35);
  assert.equal(cabin.children.length,2);
  await frame(500,160);
  assert.ok(!scene.getObjectByName("logan-trolley-cabin"));
  assert.equal(disposed,1);
});
