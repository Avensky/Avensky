import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { createServer } from "vite";

test("Street junctions previews all seven circles and saves a five-arm placement as one undoable edit", async () => {
  const dom = new JSDOM('<div id="root"></div>', { url:"http://localhost/", pretendToBeVisual:true });
  const globals = { window:dom.window, document:dom.window.document, navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement, Element:dom.window.Element, Event:dom.window.Event,
    CustomEvent:dom.window.CustomEvent, localStorage:dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT:true };
  const previous = new Map(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for (const [key,value] of Object.entries(globals)) Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  dom.window.HTMLCanvasElement.prototype.getContext=()=>null;
  let root, vite;
  try {
    vite=await createServer({root:fileURLToPath(new URL("../",import.meta.url)),configFile:false,
      esbuild:{jsx:"automatic"},optimizeDeps:{noDiscovery:true},appType:"custom",logLevel:"error",
      plugins:[{name:"strip-test-css",enforce:"pre",load:id=>id.endsWith(".css")?"":undefined}],
      server:{middlewareMode:true,hmr:false,ws:false}});
    const load=file=>vite.ssrLoadModule("/src/worldBuilder/"+file);
    const {emptyLayout,layoutJSON,parseLayoutText}=await load("document/layoutDocument.ts");
    const {useLayoutStore:store,layoutStorageKey}=await load("state/layoutStore.ts");
    const {useBuilderStore}=await load("state/builderStore.ts");
    const {useValleyPreview}=await load("state/excavationPreview.ts");
    const {SceneKitPlacement}=await load("panels/SceneKitPlacement.tsx");
    const base=emptyLayout("binational_practice");
    store.setState({doc:base,saved:null,projectId:null,past:[],future:[],cursor:[15,7,31],placementYaw:37});
    useBuilderStore.setState({doc:{map_id:base.map_id}});
    root=createRoot(document.getElementById("root"));
    let selected;
    await act(async()=>root.render(h(SceneKitPlacement,{base,parentId:null,enter:id=>{selected=id;}})));
    const group=document.querySelector('optgroup[label="Street junctions"]');
    const ids=[...group.querySelectorAll("option")].map(option=>option.value);
    assert.deepEqual(ids,["street-block","roundabout","cul-de-sac","circle-1","circle-2","circle-3","circle-t","circle-y","circle-skew","circle-five"]);
    const click=label=>act(async()=>{
      const target=[...document.querySelectorAll('[role="button"]')].find(element=>element.textContent===label);
      assert.ok(target,label);
      target.click();
    });
    for (const id of ids.filter(item=>item.startsWith("circle-"))) {
      await act(async()=>{
        group.parentElement.value=id;
        group.parentElement.dispatchEvent(new Event("change",{bubbles:true}));
      });
      await click("Preview on plan");
      const preview=useValleyPreview.getState().preview;
      assert.equal(preview.groupId,"scene-"+id+"-1");
      assert.equal(store.getState().doc,base);
      if (id!=="circle-five") await click("Adjust placement");
    }
    await click("Place scene");
    assert.equal(selected,"scene-circle-five-1");
    const edit=store.getState().doc;
    assert.equal(edit.objects.filter(obj=>obj.piece==="section-street-4").length,5);
    assert.equal(await store.getState().save(),true);
    const saved=parseLayoutText(localStorage.getItem(layoutStorageKey(base.map_id)));
    assert.equal(layoutJSON(saved),layoutJSON(edit));
    store.getState().undo();
    assert.deepEqual(store.getState().doc,base);
    const installed=JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json",import.meta.url))).authored_layout;
    const x=Math.max(...installed.objects.map(o=>o.position[0]+o.size[0]+o.size[2]))+200;
    store.setState({doc:installed,cursor:[x,0,0]});
    await act(async()=>root.render(h(SceneKitPlacement,{key:"installed",base:installed,parentId:null,enter:()=>assert.fail("blocked placement")})));
    const select=document.querySelector("select");
    await act(async()=>{
      select.value="circle-five";
      select.dispatchEvent(new Event("change",{bubbles:true}));
    });
    await click("Preview on plan");
    const overlay=useValleyPreview.getState().preview;
    assert.equal(overlay.doc,installed);
    assert.equal(overlay.addedPieces.length,edit.objects.length);
    assert.match(document.body.textContent,/Plan preview only.*collision shapes/);
    await click("Place scene");
    assert.equal(store.getState().doc,installed);
    await click("Adjust placement");
    assert.equal(useValleyPreview.getState().preview,null);
  } finally {
    if(root) await act(async()=>root.unmount());
    await vite?.close();
    dom.window.close();
    for(const [key,descriptor] of previous) {
      if(descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
