import test from "node:test";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {act,createElement as h} from "react";
import {createRoot,extend} from "@react-three/fiber";
import {JSDOM} from "jsdom";
import {createServer} from "vite";
import * as THREE from "three";
import {savedLayouts} from "../../scripts/assets/authored_tunnels.mjs";
import {stagingScenery} from "../src/worldBuilder/props/stagingScenery.ts";

// Count mounted Three meshes and their buffers without drawing a GPU frame.
test("every saved city prop has local proxy geometry at the distance-limited low tier",async t=>{
  const dom=new JSDOM("<canvas></canvas>",{url:"http://localhost/",pretendToBeVisual:true});
  const previous=new Map();
  let vite,renderer,store,requests=0;
  const totals={placements:0,meshes:0,triangles:0,instanceMatrixBytes:0};
  try {
    for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,
      localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,
      fetch:()=>{requests++;throw Error("Unexpected asset request");}})) {
      previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    }
    vite=await createServer({root:fileURLToPath(new URL("../",import.meta.url)),appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
      server:{middlewareMode:true,hmr:false,ws:false}});
    const {StagingSceneryPlacements}=await vite.ssrLoadModule("/src/worldBuilder/props/StagingSceneryMeshes.tsx");
    const canvas=document.querySelector("canvas");
    extend(THREE);
    renderer=createRoot(canvas);
    await renderer.configure({frameloop:"never",size:{width:640,height:360,top:0,left:0},
      gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){},getPixelRatio:()=>1}});
    const props=new Set(stagingScenery.filter(d=>d.kind==="prop").map(d=>d.id));
    for (const map of savedLayouts()) {
      const items=map.authored_layout.objects.filter(o=>props.has(o.piece));
      if (!items.length) continue;
      await act(async()=>{
        store=renderer.render(h(StagingSceneryPlacements,{items,live:true,low:true,limitCityScenery:true,
          renderFallback:()=>{throw Error("Expected a fitted city proxy");}}));
      });
      const placements=store.getState().scene.children[0].children;
      assert.equal(placements.length,items.length);
      for (const [i,group] of placements.entries()) {
        let triangles=0;
        group.traverseVisible(mesh=>{
          if (!mesh.isMesh) return;
          const geometry=mesh.geometry,instances=mesh.isInstancedMesh?mesh.count:1;
          triangles+=(geometry.index?.count??geometry.attributes.position.count)/3*instances;
          totals.meshes++;
          if (mesh.isInstancedMesh) totals.instanceMatrixBytes+=mesh.instanceMatrix.array.byteLength;
        });
        assert.ok(triangles>0,map.map_id+" / "+items[i].id);
        totals.placements++;
        totals.triangles+=triangles;
      }
    }
    assert.equal(totals.placements,70);
    assert.equal(requests,0);
    t.diagnostic(JSON.stringify(totals));
  } finally {
    if (renderer) await act(async()=>renderer.unmount());
    await vite?.close();
    dom.window.close();
    for (const [key,descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
