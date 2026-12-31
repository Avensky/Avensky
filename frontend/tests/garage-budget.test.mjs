import test from "node:test";
import assert from "node:assert/strict";
import {softwareGarage,softwareDpr} from "../src/game/preview/garageBudget.ts";
import {collectGarageFixtures} from "../src/game/preview/garageFixtures.ts";
import {BoxGeometry,Group,Mesh,MeshStandardMaterial} from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {createServer} from "vite";

test("only software renderers use the bounded drawing buffer",()=>{
  for(const [name,limited] of [["ANGLE (Google, Vulkan SwiftShader Device)",true],["llvmpipe",true],["AMD Radeon",false],["WebGL",false]]){
    let calls=0;
    const renderer={getContext(){calls++;return {getExtension:()=>null,getParameter:()=>name}}};
    assert.equal(softwareGarage(renderer),limited);
    assert.equal(softwareGarage(renderer),limited);
    assert.equal(calls,1);
  }
  assert.equal(softwareDpr(640,480),1);
  assert.ok(softwareDpr(2048,1009)**2*2048*1009<=900001);
});
test("a 12-bulb bank keeps all glow quads and only one light on software",()=>{
  const root=new Group();root.name="Cube.001";
  const boxes=Array.from({length:12},(_,i)=>new BoxGeometry(.1,.1,.1).translate(i,1,2));
  const mesh=new Mesh(mergeGeometries(boxes),new MeshStandardMaterial({name:"LIGHT",emissive:0xffffff}));
  root.add(mesh);
  for(const limited of [true,false]){
    const fixtures=collectGarageFixtures(root,limited);
    assert.equal(fixtures.lights.children.filter(c=>c.isPointLight).length,limited?1:12);
    assert.equal(fixtures.lights.children.find(c=>c.isInstancedMesh).count,12);
    fixtures.dispose();
  }
  mesh.geometry.dispose();mesh.material.dispose();boxes.forEach(g=>g.dispose());
});

import {garageContextAvailable} from "../src/game/preview/garageBudget.ts";
test("the garage rejects missing, blocked and lost WebGL before renderer setup",()=>{
  for(const getContext of [()=>null,()=>{throw Error("blocked")},()=>({isContextLost:()=>true})])
    assert.equal(garageContextAvailable({getContext}),false);
  assert.equal(garageContextAvailable({getContext:type=>type==="webgl2"&&{isContextLost:()=>false}}),true);
});

test("a terminated staging renderer gets a single lightweight retry before creating WebGL",async t=>{
  const vite=await createServer({
    configFile:false, logLevel:"silent", appType:"custom",
    define:{"import.meta.env.VITE_PRIVATE_REGIONAL_SURFACE_SHA256":JSON.stringify("a".repeat(64))},
    server:{middlewareMode:true,hmr:false,ws:false}, optimizeDeps:{noDiscovery:true,include:[]},
  });
  t.after(async()=>{delete globalThis.location;delete globalThis.window;await vite.close();});
  const {recoverInterruptedGarage,garageContextAvailable:available}=await vite.ssrLoadModule("/src/game/preview/garageBudget.ts");
  let now=500000;
  t.mock.method(Date,"now",()=>now);
  const data=new Map();
  const storage={getItem:key=>data.get(key)??null,setItem:(key,val)=>data.set(key,val),removeItem:key=>data.delete(key)};
  let timeout;
  const freshPage=()=>{globalThis.window=Object.assign(new EventTarget(),{
    sessionStorage:storage, setTimeout:(f,ms)=>{assert.equal(ms,30000);timeout=f;return 1;},clearTimeout:()=>{},
  });};
  const canvas={getContext:(_,options)=>options.failIfMajorPerformanceCaveat?null:{isContextLost:()=>false}};
  freshPage();
  globalThis.location=new URL("https://example.org/");
  assert.equal(recoverInterruptedGarage(),false);
  assert.equal(data.size,0);
  assert.equal(available(canvas),true);
  globalThis.location=new URL("https://staging.avensky.com/");
  assert.equal(available(canvas),false);
  assert.equal(recoverInterruptedGarage(),false);
  assert.equal(data.size,1);
  freshPage(); // no pagehide when the renderer dies
  now+=5000;
  assert.equal(recoverInterruptedGarage(),true);
  assert.equal(data.size,0);
  freshPage();
  assert.equal(recoverInterruptedGarage(),false);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(data.size,0);
  freshPage();
  assert.equal(recoverInterruptedGarage(),false);
  timeout();
  assert.equal(data.size,0);
  freshPage();
  assert.equal(recoverInterruptedGarage(),false);
  now+=121000;
  freshPage();
  assert.equal(recoverInterruptedGarage(),false,"a stale timestamp must expire");
  freshPage();
  location.search="?garage-3d";
  assert.equal(recoverInterruptedGarage(),false);
  assert.equal(available(canvas),true);
  location.search="";
  Object.defineProperty(window,"sessionStorage",{get:()=>{throw Error("storage unavailable");}});
  assert.equal(recoverInterruptedGarage(),false);
});
