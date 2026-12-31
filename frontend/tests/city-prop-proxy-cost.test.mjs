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

test("city-prop delivery and mounted proxy geometry",async suite=>{
  const bench=stagingScenery.find(d=>d.id==="stage-prop-166");
  const path=bench.urls[0];
  const release={id:"city-prop-failure-test",paths:{[path]:true}};
  const reported=[];
  const dom=new JSDOM("<canvas></canvas>",{url:"http://localhost/",pretendToBeVisual:true});
  const previous=new Map();
  let vite,renderer;
  try {
    for (const [key,value] of Object.entries({window:dom.window,document:dom.window.document,
      localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,
      fetch:()=>{throw Error("Unexpected asset request");},reportError:error=>reported.push(error),
      Request:class extends Request {
        constructor(input,init) { super(typeof input==="string"?new URL(input,dom.window.location.href):input,init); }
      }})) {
      previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    }
    vite=await createServer({
      root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify(release)},esbuild:{jsx:"automatic"},
      appType:"custom",logLevel:"error",optimizeDeps:{noDiscovery:true,include:[]},
      server:{middlewareMode:true,hmr:false,ws:false},
    });
    const {StagingSceneryPlacements}=await vite.ssrLoadModule("/src/worldBuilder/props/StagingSceneryMeshes.tsx");
    const canvas=document.querySelector("canvas");
    extend(THREE);
    renderer=createRoot(canvas);
    await renderer.configure({frameloop:"never",size:{width:640,height:360,top:0,left:0},
      gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){},getPixelRatio:()=>1}});
    // Count mounted Three meshes and their buffers without drawing a GPU frame.
    await suite.test("every saved city prop has local proxy geometry at the distance-limited low tier",async t=>{
      let requests=0,store;
      const totals={placements:0,meshes:0,triangles:0,instanceMatrixBytes:0};
      t.mock.method(globalThis,"fetch",()=>{requests++;throw Error("Unexpected asset request");});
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
      assert.equal(totals.placements,95);
      assert.equal(requests,0);
      assert.equal(reported.length,0);
      t.diagnostic(JSON.stringify(totals));
    });

    await suite.test("all three bench designs retain their fitted proxies through a shared file failure and tier changes",async t=>{
      // Bring two saved silhouettes into one synthetic camera neighborhood.
      const benches=savedLayouts().flatMap(map=>map.authored_layout.objects).filter(item=>item.piece===bench.id);
      const items=["aster-duck-pond-bench-0","sd-museum-bench-0"].map((id,i)=>{
        const item=benches.find(bench=>bench.id===id);
        assert.ok(item,id);
        return {...item,position:[i*5,0,0]};
      });
      for (const piece of ["stage-prop-224","stage-prop-225"]) {
        const design=stagingScenery.find(prop=>prop.id===piece);
        assert.equal(design.urls[0],path);
        items.push({...items[0],id:piece,piece,size:design.size,parts:design.parts,position:[0,0,items.length*3]});
      }
      const requests=[];
      let failRequest;
      t.mock.method(globalThis,"fetch",request=>{
        requests.push(new URL(request.url).pathname);
        return new Promise((_,reject)=>{failRequest=()=>reject(Error("offline synthetic city-prop failure"));});
      });
      const {AssetBoundary}=await vite.ssrLoadModule("/src/components/debugger/AssetBoundary.tsx");
      const caught=t.mock.method(AssetBoundary.prototype,"componentDidCatch");
      let store;
      const render=low=>act(async()=>{
        store=renderer.render(h(StagingSceneryPlacements,{items,low,live:true,limitCityScenery:true,
          renderFallback:()=>{throw Error("Expected a fitted city proxy");}}));
      });
      const frame=time=>act(async()=>{store.getState().advance(time,false);});
      function visibleTriangles() {
        return store.getState().scene.children[0].children.map(group=>{
          let triangles=0;
          group.traverseVisible(mesh=>{
            if (mesh.isMesh) triangles+=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3
              *(mesh.isInstancedMesh?mesh.count:1);
          });
          return triangles;
        });
      }

      await render(true);
      const baseline=visibleTriangles();
      assert.deepEqual(baseline,[240,240,228,300]);
      assert.deepEqual(requests,[]);
      await render(false);
      await frame(1);
      const expectedPath="/__staging-assets/"+release.id+path;
      assert.deepEqual(requests,[expectedPath]);
      assert.deepEqual(visibleTriangles(),baseline,"all benches have proxies during the pending load");
      await act(async()=>{failRequest();});
      assert.equal(caught.mock.callCount(),items.length);
      for (const call of caught.mock.calls) assert.match(call.arguments[0].message,/offline synthetic city-prop failure/);
      assert.deepEqual(visibleTriangles(),baseline,"all boundaries retain fitted geometry");
      await render(true);
      await frame(2);
      assert.deepEqual(visibleTriangles(),baseline);
      await render(false);
      await frame(3);
      assert.deepEqual(visibleTriangles(),baseline);
      assert.deepEqual(requests,[expectedPath],"a tier change must not start a retry loop");
      assert.equal(caught.mock.callCount(),items.length*2,"all remounted boundaries handle the cached failure");
      assert.equal(reported.length,items.length*2);
      for (const error of reported) assert.match(error.message,/offline synthetic city-prop failure/);
      t.diagnostic(JSON.stringify({proxyTriangles:baseline,requests:requests.length,boundaryCatches:caught.mock.callCount()}));
    });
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
