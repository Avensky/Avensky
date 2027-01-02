import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { harborId, strandId } from "../src/vehicles/coastalEquipment.ts";
import { factoryStreet, parseStreetLook } from "../src/vehicles/cosmetics/streetParts.ts";

test("a packed rescue loadout is accepted only on its own truck",()=>{
  const raw=removed=>JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,removed}});
  assert.deepEqual(parseStreetLook(raw(["cans","board"]),strandId)?.parts.removed,["cans","board"]);
  for (const slots of [["cans","cans"],["rack"],["board","guard"],["board","cans","winch"]])
    assert.equal(parseStreetLook(raw(slots),strandId),undefined);
  for (const id of [harborId,"review-lightbody-85","review-tacoma-single-cab"])
    assert.equal(parseStreetLook(raw(["board"]),id),undefined);
});

for (const id of [strandId,harborId])
test(id+" restores the selected copy and changes its portrait with its equipment",async()=>{
  const {window}=new JSDOM("<main></main>",{url:"http://localhost/",pretendToBeVisual:true});
  const previous=new Map();
  let server,root;
  try{
    const globals={window,IS_REACT_ACT_ENVIRONMENT:true};
    for(const k of ["document","navigator","HTMLElement","HTMLSelectElement","Event","CustomEvent",
      "localStorage","requestAnimationFrame","cancelAnimationFrame"])globals[k]=window[k];
    for(const [key,value] of Object.entries(globals)){
      previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    }
    window.HTMLElement.prototype.scrollIntoView=()=>{};
    const {createRoot}=await import("react-dom/client");
    server=await createServer({configFile:false,appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-coast-test",
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load=p=>server.ssrLoadModule("/src/"+p);
    const {useSocialStore}=await load("store/social/socialStore.ts");
    const {setGarageCopyContext}=await load("net/garageCopyContext.ts");
    const {TrialPaint}=await load("vehicles/cosmetics/TrialPaint.tsx");
    const {useStreetLook}=await load("vehicles/cosmetics/useStreetParts.ts");
    const {useTrialPortraitKey}=await load("vehicles/cosmetics/useTrialPaint.ts");
    const get=css=>document.querySelector(css);
    const click=css=>act(async()=>{assert.ok(get(css),css);get(css).click();});
    const writes=()=>Object.keys(localStorage).filter(k=>k.includes("avensky.street.1."));
    let shown,saved,portrait;
    function Inspector(){
      shown=useStreetLook(id,true)??factoryStreet;
      saved=useStreetLook(id,false)??factoryStreet;
      portrait=useTrialPortraitKey(id);
      return h(TrialPaint,{id:id});
    }
    root=createRoot(get("main"));
    const show=owned=>act(async()=>{
      useSocialStore.setState({registeredProfile:true,profileOwner:"owner",view:{profile:{id:"owner",
        active_character_id:"first",progression:{garage_vehicles:owned?[id]:[],garage_collection:{active:{}}}}}});
      root.render(h(Inspector));
    });
    const copy=n=>act(async()=>setGarageCopyContext("owner","first",{[id]:n}));
    if (id===strandId) {
      await show(false);
      assert.ok(get("[aria-label='Paint finish']"));
      assert.equal(get("[data-pickup-prop]"),null);
      const finish=get("[aria-label='Paint finish']");
      await act(async()=>{
        finish.value="Satin";
        finish.dispatchEvent(new Event("change",{bubbles:true}));
      });
      assert.equal(writes().length,0);
      assert.equal(finish.value,"Satin");
    }
    await show(true);
    await copy(1);
    const initial=portrait;
    if (id===strandId) {
      const board="[data-pickup-prop=board]",cans="[data-pickup-prop=cans]";
      assert.match(get(".street-kit summary").textContent,/Lifeguard equipment/);
      await click(".street-kit summary");
      for (const selector of [board,cans]) {
        assert.ok(get(selector+" .vehicle-choice-art svg"));
        assert.equal(get(selector).getAttribute("aria-pressed"),"true");
      }
      await click(board);
      assert.deepEqual(shown.parts.removed,["board"]);
      assert.equal(saved.parts.removed,undefined);
      assert.equal(writes().length,0);
      await click("[data-street-discard]");
      assert.deepEqual(shown,saved);
      await click(cans);
      await click("[data-street-apply]");
      assert.deepEqual(saved.parts.removed,["cans"]);
      assert.equal(saved.paint.finish,"Satin");
      assert.notEqual(portrait,initial);
      assert.equal(writes().length,1);
      await copy(2);
      assert.equal(shown.parts.removed,undefined);
      await copy(1);
      assert.deepEqual(saved.parts.removed,["cans"]);
      await click(cans);
      await click("[data-street-apply]");
      assert.equal(saved.parts.removed,undefined);
    } else {
      const fit="[aria-label^='Harbor Patrol']",stock="[aria-label^='Factory RIB']";
      assert.equal(get("[aria-label='Body tint']"),null);
      await click(".work-print summary");
      for (const selector of [stock,fit]) assert.ok(get(selector+" .vehicle-choice-art svg"));
      assert.equal(get(stock).getAttribute("aria-pressed"),"true");
      await click(fit);
      assert.equal(get(fit).getAttribute("aria-pressed"),"true");
      assert.notEqual(portrait,initial);
      await copy(2);
      assert.equal(get(stock).getAttribute("aria-pressed"),"true");
      await copy(1);
      assert.equal(get(fit).getAttribute("aria-pressed"),"true");
      await click(stock);
      assert.equal(portrait,initial);
      assert.equal(writes().length,0);
    }
  }finally{
    if(root)await act(async()=>root.unmount());
    await server?.close();
    window.close();
    for(const [k,value] of previous){
      if(value)Object.defineProperty(globalThis,k,value);else delete globalThis[k];
    }
  }
});
