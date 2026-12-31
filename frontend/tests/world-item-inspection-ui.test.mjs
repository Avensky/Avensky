import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement, useState } from "react";
import { createServer } from "vite";

const read = async path => JSON.parse(await readFile(new URL(path,import.meta.url),"utf8"));
const mall = await read("../../avenlab-server/src/assets/models/shopping-mall.json");
const models = await read("../scripts/staging-world-models.json");
const bus = models.find(model=>model.label==="City bus");
const tree = models.filter(model=>model.label==="Acacia 1").sort((a,b)=>a.lod-b.lod);
function release(completeMall=true) {
  const paths = Object.fromEntries([...models, mall.collision, ...mall.assets[0].chunks, ...mall.assets[0].textures].map(object=>[object.url,true]));
  if (!completeMall) delete paths[mall.assets[0].textures[0].url];
  return {id:"public-inspection-control-test",paths};
}

async function withLibrary({installed=release(),initialPieceId,activeMall=true}={},run) {
  const dom = new JSDOM('<button id="opener">Inspect items</button><div id="root"></div>',{url:"http://localhost/",pretendToBeVisual:true});
  const requests=[];
  const globals={
    window:dom.window,document:dom.window.document,navigator:dom.window.navigator,
    HTMLElement:dom.window.HTMLElement,HTMLInputElement:dom.window.HTMLInputElement,
    Element:dom.window.Element,Event:dom.window.Event,CustomEvent:dom.window.CustomEvent,
    localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,
    requestAnimationFrame:dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame:dom.window.cancelAnimationFrame.bind(dom.window),
    __STAGING_ASSET_RELEASE__:installed,
    fetch:(url,options={})=>new Promise((resolve,reject)=>{
      const row={url:String(url),credentials:options.credentials,aborted:false,resolve};
      requests.push(row);
      options.signal?.addEventListener("abort",()=>{
        row.aborted=true; reject(new DOMException("Aborted","AbortError"));
      },{once:true});
    }),
  };
  const previous=Object.fromEntries(Object.keys(globals).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  for(const [key,value]of Object.entries(globals))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  dom.window.HTMLElement.prototype.scrollIntoView=()=>{};
  dom.window.HTMLCanvasElement.prototype.getContext=()=>null;
  let vite,root,descriptor,wasActive;
  try {
    const {createRoot}=await import("react-dom/client");
    vite=await createServer({root:fileURLToPath(new URL("..",import.meta.url)),configFile:false,
      appType:"custom",logLevel:"error",server:{middlewareMode:true,hmr:false,ws:false},
      esbuild:{jsx:"automatic"},optimizeDeps:{noDiscovery:true,entries:[]}});
    const load=path=>vite.ssrLoadModule("/src/worldBuilder/"+path);
    const {default:Library}=await load("panels/StagingModelLibrary.tsx");
    descriptor=(await load("models/shoppingMallCatalog.ts")).shoppingMallDescriptor;
    wasActive=descriptor.ready;descriptor.ready=activeMall;
    const {useLayoutStore}=await load("state/layoutStore.ts");
    const {useBuilderStore}=await load("state/builderStore.ts");
    const {useWorldProjectStore}=await load("state/worldProjectStore.ts");
    useLayoutStore.setState({doc:{format:"avenlab-world-layout",version:1,map_id:"road_precision",
      title:"Existing draft",base:"replace",objects:[{id:"keep-this-object",name:"Existing block",piece:"box",
        position:[12,0,8],size:[2,1,3],yaw:15,color:"#778899",locked:true,solid:true,
        parts:[{shape:"box",position:[0,.5,0],size:[1,1,1]}]}]},
      selected:"keep-this-object",cursor:[12,0,8]});
    localStorage.setItem("inspection-preserved-note","keep existing saved data");
    const snapshot=()=>JSON.stringify({
      layout:useLayoutStore.getState(),builder:useBuilderStore.getState(),projects:useWorldProjectStore.getState(),
      storage:{...localStorage},
    });
    const before=snapshot();
    let closes=0;
    function App(){
      const [open,setOpen]=useState(true);
      return open ? createElement(Library,{embedded:true,initialPieceId,onClose:()=>{closes++;setOpen(false);}}) : null;
    }
    document.getElementById("opener").focus();
    root=createRoot(document.getElementById("root"));
    await act(async()=>root.render(createElement(App)));
    const card=label=>document.querySelector('[aria-label="Inspect '+label+'"]');
    const button=label=>[...document.querySelectorAll('[role="button"]')].find(node=>node.textContent===label);
    const click=async node=>{assert.ok(node,"expected a visible control");await act(async()=>node.click());};
    const query=async value=>act(async()=>{
      const input=document.querySelector('input[type="search"]');
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set.call(input,value);
      input.dispatchEvent(new dom.window.Event("input",{bubbles:true}));
    });
    await run({requests,card,button,click,query,dom,snapshot,before,closes:()=>closes,
      heading:()=>document.querySelector(".ww-staging-item-heading h3")?.textContent});
    assert.equal(snapshot(),before,"inspection must not change a draft, project, or persisted data");
  } finally {
    if(root)await act(async()=>root.unmount());
    if(descriptor)descriptor.ready=wasActive;
    if(vite)await vite.close();
    dom.window.close();
    for(const [key,value]of Object.entries(previous)){
      if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];
    }
  }
}

test("searching a library is inert; selecting a card immediately previews only that model",async()=>{
  await withLibrary({},async({requests,card,button,click,query,heading})=>{
    assert.equal(requests.length,0);
    assert.equal(document.querySelector("[data-inspection-item]").getAttribute("aria-label"),"Inspect Shopping mall");
    assert.equal(button("Preview model"),undefined);
    await query("city bus");
    assert.equal(requests.length,0,"search and category controls only filter metadata");
    await click(card("City bus"));
    assert.equal(heading(),"City bus");
    assert.equal(requests.length,1);
    assert.ok(requests[0].url.endsWith(bus.url));
    assert.equal(requests[0].credentials,"same-origin");
    assert.match(document.querySelector(".ww-staging-preview").textContent,/Loading City bus/);
    await query("acacia 1");
    assert.equal(requests.length,1,"filtering retains the current preview without fetching cards");
    await click(card("Acacia 1"));
    assert.equal(heading(),"Acacia 1");
    assert.equal(requests[0].aborted,true,"selection releases the old pending model");
    assert.equal(requests.length,2);
    assert.ok(requests[1].url.endsWith(tree[0].url));
    const select=document.querySelector(".ww-staging-detail select");
    await act(async()=>{select.value="1";select.dispatchEvent(new Event("change",{bubbles:true}));});
    assert.equal(requests[1].aborted,true);
    assert.equal(requests.length,3);
    assert.ok(requests[2].url.endsWith(tree[1].url));
  });
});

test("an unavailable mall remains clear and never starts a collider or standalone shell request",async()=>{
  for(const options of [{installed:release(false)},{installed:null},{activeMall:false}]){
    await withLibrary({...options,initialPieceId:"prefab-shopping-mall-galleria"},async({requests,heading})=>{
      assert.equal(heading(),"Shopping mall");
      assert.match(document.querySelector(".ww-staging-preview").textContent,/not available in this release/);
      assert.equal(requests.length,0);
    });
  }
});

test("the mall shortcut uses the existing private readiness gate and material view, then cancels on Back",async()=>{
  await withLibrary({initialPieceId:"prefab-shopping-mall-galleria"},async({requests,button,heading,dom,closes})=>{
    assert.equal(heading(),"Shopping mall");
    assert.equal(requests.length,1);
    assert.ok(requests[0].url.endsWith(mall.collision.url),"first prepare the exact private collider through its existing runtime hook");
    assert.equal(requests.some(row=>row.url.endsWith(".glb")),false,"never load a standalone shell or every card");
    assert.equal(button("Materials").getAttribute("aria-pressed"),"true");
    assert.equal(button("Collision surfaces").getAttribute("aria-disabled"),"true");
    assert.equal(button("Place this piece"),undefined);
    await act(async()=>document.querySelector(".ww-staging-models").dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:"Escape",code:"Escape",bubbles:true})));
    assert.equal(closes(),1);
    assert.equal(requests[0].aborted,true);
    assert.equal(document.activeElement.id,"opener");
  });
});

test("a failed selected model exposes a retry without creating or editing a world",async()=>{
  await withLibrary({},async({requests,card,button,click})=>{
    await click(card("City bus"));
    await act(async()=>requests[0].resolve({ok:false,status:503}));
    assert.match(document.querySelector('[role="alert"]').textContent,/Could not load City bus/);
    await click(button("Retry preview"));
    assert.equal(requests.length,2);
    assert.ok(requests[1].url.endsWith(bus.url));
    await click(document.getElementById("inspection-close"));
    assert.equal(requests[1].aborted,true);
  });
});

test("aircraft details select only the requested file and cancel obsolete reads", async () => {
  const installed = release();
  installed.id = "a".repeat(64);
  const { aircraftTiers } = await import("../src/assets/aircraftTransfer.ts");
  for (const tier of aircraftTiers) installed.paths[tier.url] = true;
  await withLibrary({installed}, async ({requests,card,click,query,heading}) => {
    await query("F-16");
    assert.equal(requests.length, 0);
    await click(card("F-16"));
    assert.equal(heading(), "F-16");
    assert.equal(requests.length, 1);
    assert.ok(requests[0].url.endsWith("/f16/model.glb"));
    const select = document.querySelector(".ww-staging-detail select");
    assert.deepEqual([...select.options].map(o => o.textContent), ["Full detail", "Medium detail", "Far detail"]);
    await act(async () => { select.value = "2"; select.dispatchEvent(new Event("change", {bubbles:true})); });
    assert.equal(requests[0].aborted, true);
    assert.equal(requests.length, 2);
    assert.ok(requests[1].url.endsWith("/f16/lod-far.glb"));
    assert.equal(requests[1].credentials, "same-origin");
  });
});
