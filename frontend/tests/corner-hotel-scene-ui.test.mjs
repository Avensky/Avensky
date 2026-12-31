import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

async function withScene(mode, run) {
  const dom = new JSDOM('<div id="root"></div>',{url:"http://localhost/",pretendToBeVisual:true});
  const requests=[], release=mode==="absent"?null:{id:"corner-hotel-local-fixture",paths:{}};
  let payload;
  const globals={window:dom.window,document:dom.window.document,navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement,Element:dom.window.Element,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,
    localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,__STAGING_ASSET_RELEASE__:release,
    fetch:async(url,options)=>{requests.push({url:String(url),credentials:options.credentials});
      assert.match(String(url),/corner-hotel-collision\.v1\.bin/); return new Response(payload);}};
  const old=new Map(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const [key,value] of Object.entries(globals))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  dom.window.HTMLCanvasElement.prototype.getContext=()=>null;
  const vite=await createServer({root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,
    esbuild:{jsx:"automatic"},optimizeDeps:{noDiscovery:true},appType:"custom",logLevel:"error",
    plugins:[{name:"corner-controls-without-css",enforce:"pre",load:id=>id.endsWith(".css")?"":undefined}],
    server:{middlewareMode:true,hmr:false,ws:false}});
  let root, descriptor, previous;
  try {
    const load=file=>vite.ssrLoadModule("/src/worldBuilder/"+file);
    const catalog=await load("models/cornerHotelAccess.ts");
    descriptor=catalog.cornerHotelDescriptor; previous={ready:descriptor.ready,collision:descriptor.collision};
    const fixture={format:"avensky-corner-hotel-access-collision",version:1,
      assets:descriptor.assets.map(asset=>({...structuredClone(asset),
        colliders:[{role:"walls",vertices:[[0,0,0],[.5,0,0],[0,.5,.5]],indices:[[0,1,2]]}]}))};
    payload=new TextEncoder().encode(JSON.stringify(fixture));
    descriptor.collision={...descriptor.collision,size:payload.length,
      sha256:Buffer.from(await crypto.subtle.digest("SHA-256",payload)).toString("hex")};
    descriptor.ready=mode!=="inactive";
    if(release)for(const url of [descriptor.collision.url,...catalog.cornerHotelRequiredModels.map(asset=>asset.lods[0].url)])release.paths[url]=true;
    if(mode==="incomplete")delete release.paths[catalog.cornerHotelAccessAssets[1].lods[0].url];
    const art=await load("models/cornerHotelAccessArt.ts");
    const {emptyLayout,layoutJSON,parseLayoutText}=await load("document/layoutDocument.ts");
    const {placeSceneKit}=await load("generation/sceneKits.ts");
    const {useLayoutStore:store,layoutStorageKey}=await load("state/layoutStore.ts");
    const {useBuilderStore}=await load("state/builderStore.ts");
    const placed=placeSceneKit(emptyLayout("corner_hotel_ui_review"),catalog.CORNER_HOTEL_ACCESS,null,[0,0,0]);
    const base=placed.layout,copy="group:"+placed.groupId;
    store.setState({doc:base,saved:null,projectId:null,past:[],future:[],cursor:[0,0,0],placementYaw:0});
    useBuilderStore.setState({doc:{map_id:base.map_id}});
    const {SceneKitPlacement}=await load("panels/SceneKitPlacement.tsx");
    const {applyEditorDraft}=await vite.ssrLoadModule("/src/game/alpha/applyEditorDraft.ts");
    const {prefabPortrait}=await load("components/prefabPortraits.ts");
    const {pieceById}=await load("document/layoutDocument.ts");
    root=createRoot(document.getElementById("root"));
    const render=()=>act(async()=>root.render(h(SceneKitPlacement,{base:store.getState().doc,parentId:null,enter:()=>{}})));
    const choose=id=>act(async()=>{const select=document.querySelector("select");select.value=id;select.dispatchEvent(new Event("change",{bubbles:true}));});
    const button=text=>[...document.querySelectorAll('[role="button"]')].find(item=>item.textContent===text);
    await run({catalog,art,requests,store,base,copy,render,choose,button,applyEditorDraft,prefabPortrait,pieceById,
      layoutStorageKey,parseLayoutText,layoutJSON});
  } finally {
    if(root)await act(async()=>root.unmount());
    if(descriptor&&previous)Object.assign(descriptor,previous);
    await vite.close();dom.window.close();
    for(const [key,value] of old){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
}

for(const mode of ["absent","inactive","incomplete"])test(`a ${mode} release blocks Corner Hotel kits, copies, generic placements and testing`,async()=>{
  await withScene(mode,async({catalog,art,requests,store,base,copy,render,choose,button,applyEditorDraft,prefabPortrait,pieceById})=>{
    await render();
    assert.equal(art.cornerHotelAccessDelivered(),false);
    assert.equal(document.querySelector(`option[value="${catalog.CORNER_HOTEL_ACCESS}"]`).disabled,true);
    assert.equal(document.querySelector(`option[value="${copy}"]`).disabled,true);
    assert.equal(button("Preview on plan").getAttribute("aria-disabled"),"false","ordinary kits stay usable");
    for(const id of [catalog.CORNER_HOTEL_ACCESS,copy]){
      await choose(id);assert.equal(button("Preview on plan").getAttribute("aria-disabled"),"true");
      await act(async()=>button("Preview on plan").click());assert.equal(store.getState().doc,base);
    }
    for(const asset of catalog.cornerHotelAccessAssets){
      store.setState({placing:"prefab-"+asset.id});
      assert.throws(()=>store.getState().place([0,0,0]),/Corner Hotel.*not ready/);
      assert.equal(prefabPortrait(pieceById("prefab-"+asset.id)),null);
    }
    store.setState({selected:base.objects.find(item=>item.model.asset===catalog.CORNER_HOTEL_ASSET_IDS[0]).id});
    assert.throws(()=>store.getState().duplicate(),/Corner Hotel.*not ready/);
    await assert.rejects(applyEditorDraft(),/Corner Hotel.*not ready/);
    assert.equal(requests.length,0,"unavailable metadata never fetches private geometry or art");
  });
});

test("an explicit complete review release waits for verified private collision, then places and persists the full kit",async()=>{
  await withScene("complete",async({catalog,art,requests,store,base,render,choose,button,layoutStorageKey,parseLayoutText})=>{
    await render();assert.equal(art.cornerHotelAccessDelivered(),true);assert.equal(art.cornerHotelAccessAvailable(),false);
    await choose(catalog.CORNER_HOTEL_ACCESS);
    for(let i=0;i<30&&!art.cornerHotelAccessAvailable();i++)await act(async()=>new Promise(resolve=>setImmediate(resolve)));
    assert.equal(art.cornerHotelAccessAvailable(),true);
    assert.ok(catalog.cornerHotelAccessAssets.every(asset=>asset.colliders.length===1));
    assert.equal(requests.length,1);assert.equal(requests[0].credentials,"same-origin");
    assert.equal(button("Preview on plan").getAttribute("aria-disabled"),"false");
    await act(async()=>button("Preview on plan").click());
    await act(async()=>button("Place scene").click());
    assert.equal(store.getState().doc.objects.length,44);
    const sofa=store.getState().doc.objects.find(item=>item.id.endsWith("loft13-sofa-a"));
    store.getState().select(sofa.id);store.getState().update({position:[18,8,12],yaw:35});
    const edited=structuredClone(store.getState().doc);
    assert.equal(await store.getState().save(),true);
    assert.deepEqual(parseLayoutText(localStorage.getItem(layoutStorageKey(base.map_id))),edited);
    store.setState({doc:null,saved:null,selected:null});await store.getState().initialize(base.map_id,base);
    assert.deepEqual(store.getState().doc,edited);
  });
});
