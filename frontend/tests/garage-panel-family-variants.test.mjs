import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import pending from "../scripts/pending-fleet.json" with { type: "json" };
import baja from "../scripts/staging-baja-detail.json" with {type:"json"};
import trucks from "../scripts/staging-truck-previews.json" with { type: "json" };
import staging from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };
import offers from "../../avenlab-server/src/assets/garage-builds.json" with { type: "json" };

test("body kit previews keep the selected build, focus and Back route without claiming or changing titles", async () => {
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
    const paths = Object.fromEntries([...pending,...trucks,...staging,...baja].map(row=>[row.url,true]));
    const [a91,apex]=offers.supra;
    paths['/textures/vehicles/portraits/'+a91+'.webp']=true;
    vite = await createServer({appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-family-variants",
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:"families",paths})},
      optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load = path => vite.ssrLoadModule("/src/"+path);
    const client = await load("net/socialClient.ts");
    const sent = [];
    client.setSocialConnection({readyState:1,send:data=>sent.push(JSON.parse(data))});
    const {useSocialStore:store} = await load("store/social/socialStore.ts");
    const {buildOffers} = await load("game/heroes/garageBuilds.ts");
    const {HeroWorkshop} = await load("game/heroes/HeroWorkshop.tsx");
    const {useUIStore} = await load("store/menus/uiStore.ts");
    const {workshopBuilds,vehicleEntry} = await load("game/heroes/workshopCatalog.ts");
    const {groupFleet}=await load("vehicles/fleetFamilies.ts");
    const {useVehicleBrowsePreview:preview}=await load("game/preview/vehicleBrowsePreviewStore.ts");
    const {grSupraInstalled}=await load("vehicles/grSupraInstalled.ts");
    assert.equal(grSupraInstalled,true);
    const jeep="review-wrangler-sport-s-1941-2025";
    const wranglers=[jeep,...offers[jeep],"review-wrangler-unlimited-rubicon-2013"];
    const variants=id=>workshopBuilds(id).map(v=>v.id);
    assert.deepEqual(variants("supra"),["supra",apex]);
    assert.deepEqual(buildOffers(["supra"]).map(o=>o.item.id),[apex]);
    assert.deepEqual(new Set(variants(a91)),new Set([a91,apex]));
    assert.deepEqual(workshopBuilds(a91,[vehicleEntry(a91)]).map(v=>v.id),[a91]);
    assert.equal(vehicleEntry(apex).name,"Solana Apex");
    assert.deepEqual(new Set(variants(jeep)),new Set(wranglers));
    assert.equal(groupFleet(wranglers.map(vehicleEntry)).length,1);
    const titles=["supra",a91,apex,...wranglers];
    store.setState({registeredProfile:true,view:{worlds:[],profile:{id:"driver",active_character_id:"one",
      progression:{garage_revision:0,garage_vehicles:titles,cash:100,garage_suspension:{}}}}});
    const {useHeroLoadouts} = await load("vehicles/cosmetics/heroLoadouts.ts");
    useHeroLoadouts.getState().adopt("driver","supra");
    useUIStore.setState({screen:"heroes",workshopEntry:"vehicle",overlay:null,isModeLoading:false});
    root=createRoot(document.querySelector("main"));
    const get=selector=>document.querySelector(selector);
    const card=id=>'[data-family-build="'+id+'"]';
    const click=selector=>act(async()=>{
      const el=get(selector);
      assert.ok(el&&!el.matches(":disabled"),selector);
      el.click();
    });
    const choose=async id=>{
      await click(card(id));
      assert.equal(get(card(id))?.getAttribute("aria-pressed"),"true",id);
      assert.equal(document.activeElement?.dataset.familyBuild,id);
      if(id!=="supra"){
        assert.equal(preview.getState().fleetVehicle.id,id);
        assert.equal(get(card(id)).closest("details")?.open,true);
      }
    };
    window.history.replaceState(null,"","/?garage-vehicle=supra");
    await act(async()=>root.render(h(HeroWorkshop)));
    await click("[data-vehicle-customize]");
    await click("[data-look=kits]");
    await click("[data-kit-layer=variants]");
    for (let i=0;i<2;i++) {
      assert.equal(get(card(a91)),null);
      await choose(apex);
      await choose("supra");
    }
    await click("[data-look-back]");
    assert.equal(document.activeElement?.dataset.kitLayer,"variants");
    await act(async()=>root.render(null));
    window.history.replaceState(null,"","/?garage-vehicle="+jeep);
    await act(async()=>root.render(h(HeroWorkshop)));
    await click("[data-vehicle-inspect]");
    await click(".fleet-customizer details:has([data-family-build]) summary");
    for (const id of [...wranglers.slice(1),jeep]) await choose(id);
    await click("[data-header-back]");
    assert.equal(get(card(jeep)).closest("details").open,false);
    assert.equal(preview.getState().inspecting,true);
    assert.deepEqual(sent,[]);
    assert.deepEqual(store.getState().view.profile.progression.garage_vehicles,titles);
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
