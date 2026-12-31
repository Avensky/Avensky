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
    const paths = Object.fromEntries([...pending,...trucks,...staging,...baja].map(row=>[row.url,true]));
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
    assert.equal(get("[data-add-build]"),null);
    await click("[data-kit-layer=variants]");
    const add = id => '[data-add-build="'+id+'"]';
    const select = id => '[data-family-build="'+id+'"]';
    assert.ok(get(select("supra")));
    assert.ok(get(add(apex)).querySelector(".vehicle-choice-art"));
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

    // The active copy owns the paint and tint. Only a confirmed chassis
    // change switches the actual truck, preserving that copy's finish.
    await act(async()=>root.render(null));
    const {useTacomaBuild,tacomaBase:base} = await load("game/heroes/useTacomaBuild.ts");
    const {vehicleEntry,entries} = await load("game/heroes/workshopCatalog.ts");
    const {placeInBay,projectedVehicle,currentGarageVehicle,useProjectedVehicle} = await load("game/preview/garageProjection.ts");
    const {roadMetadata} = await load("vehicles/stagingTestVehicles.ts");
    const {garageCatalog} = await load("game/heroes/garageAccess.ts");
    const {setGarageCopyContext} = await load("net/garageCopyContext.ts");
    const {useWindowTint} = await load("vehicles/cosmetics/useWindowTint.ts");
    const {useChoice} = await load("vehicles/cosmetics/useTrialPaint.ts");
    const sprint = "review-tacoma-baja-sprint", trophy = "review-tacoma-baja";
    const trucksOwned = [base,sprint,trophy];
    const copies = {counts:{[base]:2},active:{[base]:2},finishes:{},veyrite:3};
    const world = {id:21,map:"binational_practice",listed:true,regional_garage_fleet:true};
    const pickup = (slot, number) => act(async()=>{
      setGarageCopyContext("driver",slot,{[base]:number});
      store.setState({registeredProfile:true,view:{worlds:[world],main_world_id:21,regional_world_id:21,
        profile:{id:"driver",active_character_id:slot,
        progression:{garage_revision:10,garage_vehicles:[base],garage_suspension:{},cash:100,
          garage_collection:{...copies,active:{[base]:number}}}}}});
    });
    let build, tint, paint, bay;
    function Tacoma() {
      const titles=store(s=>s.view.profile.progression.garage_vehicles);
      bay=useProjectedVehicle();
      build=useTacomaBuild(vehicleEntry(base).craft,garageCatalog(entries,titles),buildOffers(titles),false);
      tint=useWindowTint(build.truck.id);
      paint=useChoice(build.truck.id);
      return null;
    }
    await pickup("one",2);
    await act(async()=>root.render(h(Tacoma)));
    const checkTruck = (id,copy=2)=>{
      assert.equal(bay,projectedVehicle());
      assert.equal(bay.craft,vehicleEntry(id).craft);
      assert.equal(bay.tacomaCopy,copy);
      assert.equal(currentGarageVehicle().heroId,id);
      assert.equal(currentGarageVehicle().key,id);
      assert.equal(build.truck.id,id);
      return bay;
    };
    await act(async()=>{assert.equal(placeInBay(base,build.truck),true);});
    const parked = checkTruck(base);
    assert.deepEqual(build.choices.map(o=>[o.id,o.claimed]),[[base,true],[sprint,false],[trophy,false]]);
    await act(async()=>{tint.save("bronze");paint.change({color:"#195849",finish:"Gloss"});});
    const originalKey=paint.key;
    const calls=sent.length;
    await assert.rejects(claimGarageBuild("driver","one",sprint,1));
    await assert.rejects(claimGarageBuild("driver","one","review-strand-rescue-08",2));
    await act(async()=>{void build.fit(trophy);void build.fit(sprint);});
    assert.equal(build.pending,true);
    assert.equal(projectedVehicle(),parked);
    assert.equal(build.truck.id,base);
    assert.equal(sent.length,calls+1);
    assert.equal(sent.at(-1).garage_copy,2);
    assert.equal(sent.at(-1).equip,true);
    assert.equal(sent.at(-1).vehicle,trophy);
    const fitted={character_slot_id:"one",base,vehicle:trophy,charged:0,garage_revision:11,garage_copy:2,
      garage_vehicles:[base,trophy],garage_suspension:{},garage_collection:{...copies,fitted:{[base]:trophy}}};
    await reply({...fitted,garage_copy:1});
    assert.equal(projectedVehicle(),parked);
    assert.equal(build.truck.id,base);
    assert.ok(build.message);
    await act(async()=>{void build.fit(trophy);});
    await reply(fitted);
    const upgraded = checkTruck(trophy);
    assert.notEqual(upgraded,parked);
    assert.equal(placeInBay(base,vehicleEntry(base).craft),false);
    await act(async()=>store.setState({view:{...store.getState().view}}));
    assert.equal(checkTruck(trophy),upgraded,"unrelated updates preserve manual parking");
    assert.equal(build.truck.id,trophy);
    assert.equal(tint.tone,"bronze");
    assert.equal(paint.key,originalKey);
    assert.equal(paint.choice.color,"#195849");
    assert.equal(inventory().cash,100);
    await act(async()=>{void build.fit(sprint);});
    await reply({...fitted,vehicle:sprint,garage_revision:12,garage_vehicles:trucksOwned,
      garage_collection:{...copies,fitted:{[base]:sprint}}});
    assert.equal(build.truck.id,sprint);
    checkTruck(sprint);
    await act(async()=>{void build.fit(base);});
    await reply({...fitted,vehicle:base,garage_revision:13,garage_vehicles:trucksOwned,
      garage_collection:{...copies,fitted:{}}});
    assert.equal(build.truck.id,base);
    assert.ok(build.choices.every(row=>row.claimed));
    const restored = checkTruck(base);
    assert.notEqual(restored,parked,"returning to stock invalidates a prior boarding attempt");
    const updateGarage = garage_collection => act(async()=>store.getState().acknowledgeProgression("driver",
      current=>({...current,garage_collection})));
    await updateGarage({...copies,active:{[base]:1}});
    assert.notEqual(checkTruck(base,1),restored,"a second stock copy is a distinct truck");
    await updateGarage(fitted.garage_collection);
    checkTruck(trophy);
    const pin = roadMetadata.get(trophy);
    roadMetadata.set(trophy,{...pin,size:1});
    try {
      await updateGarage({...fitted.garage_collection});
      assert.equal(bay,null);
      assert.equal(build.unavailable,true);
      assert.match(build.message,/Saved build unavailable/);
      assert.equal(placeInBay(base,vehicleEntry(base).craft),false);
      await act(async()=>{void build.fit(base);});
      assert.equal(sent.at(-1).vehicle,base);
      assert.equal(build.pending,true);
      await reply({...fitted,vehicle:base,garage_revision:14,garage_vehicles:trucksOwned,
        garage_collection:{...copies,fitted:{}}});
      assert.equal(build.unavailable,false);
      checkTruck(base);
    } finally { roadMetadata.set(trophy,pin); }
    await act(async()=>{void build.fit(trophy);});
    await pickup("two",1);
    await reply({...fitted,garage_vehicles:trucksOwned,garage_revision:15});
    assert.equal(projectedVehicle(),null);
    assert.equal(build.truck.id,base);
    assert.notEqual(paint.key,originalKey);
    assert.equal(paint.choice.color,"");
    assert.notEqual(tint.tone,"bronze");
    assert.deepEqual(inventory().garage_vehicles,[base]);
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
