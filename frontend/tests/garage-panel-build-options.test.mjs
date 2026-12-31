import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import pending from "../scripts/pending-fleet.json" with { type: "json" };
import trucks from "../scripts/staging-truck-previews.json" with { type: "json" };
import staging from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import offers from "../../avenlab-server/src/assets/garage-builds.json" with { type: "json" };

test("a build needs its base, an explicit click and a confirmed career receipt", async () => {
  const dom = new JSDOM("<main></main>", {url:"http://localhost/", pretendToBeVisual:true});
  const {window} = dom;
  const saved = new Map();
  let vite, root;
  try {
    const globals = {window, IS_REACT_ACT_ENVIRONMENT:true};
    for (const key of ["document","navigator","HTMLElement","HTMLSelectElement","Event","CustomEvent",
      "localStorage","WebSocket","requestAnimationFrame","cancelAnimationFrame"]) globals[key]=window[key];
    for (const [key,value] of Object.entries(globals)) {
      saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
    }
    window.HTMLElement.prototype.scrollIntoView = () => {};
    const {createRoot} = await import("react-dom/client");
    const paths = Object.fromEntries([...pending,...trucks,...staging].map(row=>[row.url,true]));
    vite = await createServer({appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-build-options",
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:"families",paths})},
      optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load = path => vite.ssrLoadModule("/src/"+path);
    const client = await load("net/socialClient.ts");
    const sent = [];
    client.setSocialConnection({readyState:1,send:data=>sent.push(JSON.parse(data))});
    const {useSocialStore:store} = await load("store/social/socialStore.ts");
    const {buildOffers,claimGarageBuild} = await load("game/heroes/garageBuilds.ts");
    const {HeroWorkshop} = await load("game/heroes/HeroWorkshop.tsx");
    const {useUIStore} = await load("store/menus/uiStore.ts");
    const ids = bases => buildOffers(bases).map(row=>row.item.id).sort();
    assert.deepEqual(ids(undefined),[]);
    assert.deepEqual(ids(["brz","ae86","review-w09-wrecker"]),[]);
    for(const [base,options] of Object.entries(offers)){
      assert.deepEqual(ids([base]),[...options].sort(),base);
      assert.deepEqual(ids([base,...options]),[]);
    }
    const [a91,apex]=offers.supra;
    const career = (slot,full=false) => act(async()=>store.setState({registeredProfile:true,view:{worlds:[],full_garage:full,
      profile:{id:"driver",active_character_id:slot,progression:{garage_revision:0,
        garage_vehicles:["supra"],cash:100,garage_suspension:{}}}}}));
    const inventory = () => store.getState().view.profile.progression;
    await career("one",true);
    await assert.rejects(claimGarageBuild("driver","one",a91));
    await career("one");
    await assert.rejects(claimGarageBuild("driver","two",a91));
    await assert.rejects(claimGarageBuild("driver","one",offers["stage-supra-1998"][0]));
    const {useHeroLoadouts} = await load("vehicles/cosmetics/heroLoadouts.ts");
    useHeroLoadouts.getState().adopt("driver","supra");
    useUIStore.setState({screen:"heroes",workshopEntry:"vehicle",overlay:null,isModeLoading:false});
    root=createRoot(document.querySelector("main"));
    const get = selector=>document.querySelector(selector);
    await act(async()=>root.render(h(HeroWorkshop)));
    const click = selector => act(async()=>get(selector).click());
    await click("[data-vehicle-customize]");
    await click('[data-look="kits"]');
    const add = id => '[data-add-build="'+id+'"]';
    const select = id => '[data-family-build="'+id+'"]';
    assert.ok(get(select("supra")));
    assert.ok(get(add(apex)));
    assert.equal(get(select(a91)),null);
    assert.equal(sent.length,0);
    await act(async()=>{get(add(a91)).click();get(add(a91)).click();});
    assert.equal(sent.length,1);
    assert.equal(sent[0].action,"garage_build_claim");
    assert.equal(sent[0].confirm,true);
    assert.equal(sent[0].garage_revision,0);
    assert.equal(sent[0].vehicle,a91);
    assert.equal(sent[0].base,"supra");
    assert.equal(sent[0].character_slot_id,"one");
    assert.deepEqual(inventory().garage_vehicles,["supra"]);
    const receipt={character_slot_id:"one",base:"supra",vehicle:a91,charged:0,garage_revision:1,
      garage_vehicles:["supra",a91],garage_suspension:{}};
    const reply = data => act(async()=>client.receiveSocialResult({request_id:sent.at(-1).request_id,ok:true,data}));
    await reply({...receipt,charged:1});
    assert.deepEqual(inventory().garage_vehicles,["supra"]);
    await click(add(a91));
    await reply(receipt);
    assert.equal(inventory().cash,100);
    assert.equal(inventory().garage_revision,1);
    assert.deepEqual(inventory().garage_vehicles,["supra",a91]);
    assert.equal(get(add(a91)),null);
    assert.ok(get(select(a91)) && get(select("supra")));
    assert.equal(get(select("supra")).getAttribute("aria-pressed"),"true");
    await click(add(apex));
    await career("two");
    await reply({...receipt,vehicle:apex,garage_vehicles:["supra",a91,apex],garage_revision:2});
    assert.deepEqual(inventory().garage_vehicles,["supra"]);
    assert.equal(inventory().garage_revision,0);
  } finally {
    if(root) await act(async()=>root.unmount());
    await vite?.close();
    dom.window.close();
    for(const [key,value] of saved) {
      if(value) Object.defineProperty(globalThis,key,value);
      else delete globalThis[key];
    }
  }
});
