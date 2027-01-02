import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement as h } from "react";
import { createServer } from "vite";
import pending from "../scripts/pending-fleet.json" with { type: "json" };
import trucks from "../scripts/staging-truck-previews.json" with { type: "json" };
import staging from "../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };

test("a second car, its crystal paint and its receipts stay on the selected career and copy", async t => {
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
    vite = await createServer({appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-collection",
      define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:"families",paths})},
      optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load = path => vite.ssrLoadModule("/src/"+path);
    const client = await load("net/socialClient.ts");
    const sent = [];
    client.setSocialConnection({readyState:1,send:data=>sent.push(JSON.parse(data))});
    const {useSocialStore:store} = await load("store/social/socialStore.ts");
    const {placeOrder} = await load("game/heroes/garageOrders.ts");
    const {HeroWorkshop} = await load("game/heroes/HeroWorkshop.tsx");
    const {useUIStore} = await load("store/menus/uiStore.ts");
    const career = (slot,full=false) => act(async()=>store.setState({registeredProfile:true,view:{worlds:[],full_garage:full,
      profile:{id:"driver",name:"Driver",active_character_id:slot,progression:{garage_revision:0,cosmetics_revision:0,default_hero:"supra",
        garage_vehicles:["supra"],cash:56000,garage_suspension:{},hero_loadouts:{supra:{body:"#123456"}},
        garage_collection:{active:{},counts:{},finishes:{},veyrite:4}}}}}));
    const inventory = () => store.getState().view.profile.progression;
    const buy={vehicle:"supra",kind:"buy",avb:28000,veyrite:0,revision:0,cosmetics:0,number:2};
    await career("one",true);
    await assert.rejects(placeOrder("driver","one",buy));
    await career("one");
    await assert.rejects(placeOrder("driver","two",buy));
    await assert.rejects(placeOrder("driver","one",{...buy,cosmetics:1}));
    const {useHeroLoadouts} = await load("vehicles/cosmetics/heroLoadouts.ts");
    useHeroLoadouts.getState().adopt("driver","supra",inventory().hero_loadouts);
    useUIStore.setState({screen:"heroes",workshopEntry:"vehicle",overlay:null,isModeLoading:false});
    root=createRoot(document.querySelector("main"));
    const get = selector=>document.querySelector(selector);
    await act(async()=>root.render(h(HeroWorkshop)));
    const click = selector => act(async()=>{assert.ok(get(selector),selector);get(selector).click();});
    const kits='[data-look="kits"]';
    assert.equal(get("[data-car-copy]"),null,"a single vehicle needs no copy number");
    await click("[data-vehicle-customize]");
    await click(kits);
    await click("[data-kit-layer=cars]");
    assert.equal(get(".garage-collection select"),null);
    assert.ok(get("[data-showroom-car=skyline34] .vehicle-choice-art"));
    assert.equal(get("[data-showroom-car=ae86]"),null);
    await click("[data-showroom-car=skyline34]");
    assert.equal(get("[data-showroom-car=skyline34]").getAttribute("aria-pressed"),"true");
    await click("[data-showroom-car=supra]");
    assert.equal(sent.length,0,"choosing a showroom portrait never buys a car");
    await click('[data-order="buy"]');
    assert.equal(sent.length,0);
    const confirm="[data-confirm-order]";
    await act(async()=>{get(confirm).click();get(confirm).click();});
    assert.equal(sent.length,1);
    assert.equal(sent[0].action,"garage_order");
    assert.equal(sent[0].confirm,true);
    assert.deepEqual(sent[0].order,buy);
    const reply = data => act(async()=>client.receiveSocialResult({request_id:sent.at(-1).request_id,ok:true,data}));
    const collection={...inventory().garage_collection,counts:{supra:2}};
    const receipt={character_slot_id:"one",order:buy,garage_revision:1,cosmetics_revision:0,garage_collection:collection,
      garage_vehicles:["supra"],cash:28000,garage_suspension:{},hero_loadouts:inventory().hero_loadouts};
    await reply({...receipt,order:{...buy,vehicle:"brz"}});
    assert.equal(inventory().cash,56000);
    await click('[data-order="buy"]');
    await click(confirm);
    await reply(receipt);
    assert.equal(inventory().cash,28000);
    assert.equal(inventory().hero_loadouts.supra.body,"#123456");
    await click('[data-car-number="2"]');
    const select=sent.at(-1).order;
    assert.deepEqual(select,{...buy,kind:"select",avb:0,revision:1});
    const active={...collection,active:{supra:2}};
    await reply({...receipt,order:select,garage_revision:2,cosmetics_revision:1,hero_loadouts:{},garage_collection:active});
    assert.equal(inventory().garage_collection.active.supra,2);
    assert.equal(useHeroLoadouts.getState().loadouts.supra,undefined);
    await click(kits);
    await click("[data-kit-layer=cars]");
    await click('[data-crystal="tideglass"]');
    await click(confirm);
    const unlock=sent.at(-1).order;
    assert.deepEqual(unlock,{...select,kind:"tideglass",veyrite:1,revision:2,cosmetics:1});
    await reply({...receipt,order:unlock,garage_revision:3,cosmetics_revision:1,hero_loadouts:{},
      garage_collection:{...active,veyrite:3,finishes:{supra:["tideglass"]}}});
    await click('[data-crystal="tideglass"]');
    assert.equal(get('[data-car-number="1"]').disabled,true);
    await click(".look-commit [role=button]:last-child");
    await act(async()=>{await new Promise(r=>setTimeout(r,400));});
    assert.equal(sent.at(-1).action,"hero_loadout_save");
    assert.equal(sent.at(-1).appearance.skin,"tideglass");
    assert.equal(sent.at(-1).garage_copy,2);
    await reply({cosmetics_revision:2,default_hero:"supra",hero_loadouts:{supra:sent.at(-1).appearance}});
    await click('[data-crystal="nightfall"]');
    await click(confirm);
    const edition=sent.at(-1).order;
    assert.deepEqual(edition,{...unlock,number:3,kind:"nightfall",veyrite:3,revision:3,cosmetics:2});
    await career("two");
    await reply({...receipt,order:edition,garage_revision:4,cosmetics_revision:2,garage_collection:{
      ...active,counts:{supra:3},veyrite:0,finishes:{supra:["nightfall","tideglass"]}}});
    assert.equal(inventory().garage_collection.veyrite,4);
    assert.equal(inventory().cash,56000);

    await t.test("buying the tactical transport adds one base title on the current character", async () => {
      const id="review-tactical-44", card="[data-showroom-car="+id+"]";
      const {GarageCollection}=await load("game/heroes/GarageCollection.tsx");
      await act(async()=>root.render(h(GarageCollection,{owner:"driver",slot:"two",vehicle:"supra",
        disabled:false,preview:()=>{},flush:async()=>true})));
      assert.match(get(card).textContent,/Tactical Transport/);
      const count=sent.length;
      await click(card);
      await click('[data-order="buy"]');
      assert.match(get(confirm).textContent,/28,000 AVB/);
      assert.equal(sent.length,count);
      await click(confirm);
      const order={...buy,vehicle:id,number:1};
      assert.equal(sent.length,count+1);
      assert.equal(sent.at(-1).character_slot_id,"two");
      assert.deepEqual(sent.at(-1).order,order);
      assert.deepEqual(inventory().garage_vehicles,["supra"]);
      await reply({...receipt,character_slot_id:"two",order,garage_vehicles:["supra",id],
        garage_collection:{...inventory().garage_collection,counts:{[id]:1}}});
      assert.equal(inventory().cash,28000);
      assert.deepEqual(inventory().garage_vehicles,["supra",id]);
      assert.equal(get(card),null);
    });

    await t.test("the workshop and shared garage stay on the displayed copy", async t => {
      const truck="review-strand-rescue-08";
      const world={id:14,map:"binational_practice",listed:true,locked:false,mode:null,regional_garage_fleet:true};
      const {projectedVehicle,useGarageProjection}=await load("game/preview/garageProjection.ts");
      const {useGarageParking:parking}=await load("game/preview/garageParkingStore.ts");
      const {HeroSaveQueue}=await load("game/heroes/HeroSaveQueue.ts");
      await act(async()=>root.render(null));
      await career("copies");
      const view=store.getState().view;
      const titles=["supra",truck];
      const garage={counts:{supra:2,[truck]:2},active:{},finishes:{},veyrite:0};
      store.setState({view:{...view,worlds:[world],main_world_id:world.id,regional_world_id:world.id,
        profile:{...view.profile,progression:{...inventory(),garage_vehicles:titles,garage_collection:garage}}}});
      useHeroLoadouts.getState().adopt("driver","supra",inventory().hero_loadouts);
      await act(async()=>root.render(h(HeroWorkshop)));
      const number=()=>get(".vehicle-identity [data-car-copy]")?.textContent;
      const notice=()=>get('.screen-notice-copy[role="alert"]')?.textContent;
      const delaySelect=(vehicle,number)=>{
        const p=inventory();
        const order={kind:"select",vehicle,number,avb:0,veyrite:0,revision:p.garage_revision,cosmetics:p.cosmetics_revision};
        const selected=placeOrder("driver","copies",order);
        const request=sent.at(-1);
        assert.equal(request.action,"garage_order");
        assert.deepEqual(request.order,order);
        return ()=>act(async()=>{
          client.receiveSocialResult({request_id:request.request_id,ok:true,data:{
            order,character_slot_id:"copies",garage_revision:order.revision+1,cosmetics_revision:order.cosmetics+1,
            garage_collection:{...garage,active:{...p.garage_collection.active,[vehicle]:number}},
            garage_vehicles:titles,cash:p.cash,garage_suspension:{},hero_loadouts:p.hero_loadouts,
          }});
          assert.equal(await selected,true);
        });
      };

      // Only delay the save boundary. Use real selection receipts and buttons.
      const place='[data-project-vehicle="supra"]';
      for(const [action,next] of [[place,2],['[data-vehicle-drive="supra"]',1]]){
        const gate=Promise.withResolvers();
        const flush=t.mock.method(HeroSaveQueue.prototype,"flush",()=>gate.promise);
        const confirmSelection=delaySelect("supra",next);
        const before=sent.length;
        assert.equal(number(),"Car #"+(3-next));
        await click(action);
        assert.equal(flush.mock.callCount(),1);
        await confirmSelection();
        await act(async()=>gate.resolve(true));
        flush.mock.restore();
        assert.equal(useUIStore.getState().screen,"heroes");
        assert.equal(projectedVehicle(),null);
        assert.equal(sent.length,before);
        assert.equal(number(),"Car #"+next);
        assert.match(notice(),/selected car changed/i);
      }

      // A second copy of a standalone truck has its own identity, even though
      // the title, model, character and destination all still match.
      await click('[data-fleet-craft="'+truck+'"]');
      assert.equal(number(),"Car #1");
      const changeTruck=delaySelect(truck,2);
      await click('[data-vehicle-drive="'+truck+'"]');
      const join=sent.at(-1);
      assert.equal(join.action,"world_join");
      await changeTruck();
      await reply({world_id:world.id,map:world.map,garage_departure:join.garage_departure});
      const release=sent.at(-1);
      assert.deepEqual([release.action,release.garage_departure,release.entered],
        ["garage_departure_finish",join.garage_departure,false]);
      await reply({});
      assert.equal(number(),"Car #2");
      assert.match(notice(),/selected car changed/i);
      assert.equal(sent.some(p=>p.action==="staging_fleet_select"),false);
      assert.equal(useUIStore.getState().screen,"heroes");

      await click('[data-project-vehicle="'+truck+'"]');
      assert.equal(useUIStore.getState().screen,"main");
      const placed=projectedVehicle();
      assert.equal(placed?.id,truck);
      await act(async()=>root.render(null));
      try {
        // A placed vehicle in the walkable world uses the same ticket as a hero.
        const room={...world,physical_garage:true,walkable:true};
        store.setState({view:{...store.getState().view,worlds:[room]}});
        await delaySelect("supra",2)();
        assert.equal(projectedVehicle(),placed,"another model does not disturb the truck");
        const changePlaced=delaySelect(truck,1);
        const before=sent.length;
        const entering=parking.getState().startDeparture(placed.id,()=>true);
        await t.waitFor(()=>assert.equal(sent[before]?.action,"world_join"));
        const ticket=sent[before].garage_departure;
        assert.ok(ticket);
        await changePlaced();
        assert.notEqual(projectedVehicle(),placed);
        assert.equal(projectedVehicle()?.id,truck);
        await reply({world_id:room.id,map:room.map,garage_departure:ticket});
        await entering;
        assert.deepEqual(sent.slice(before).map(p=>p.action),["world_join","garage_departure_finish"]);
        assert.equal(sent.at(-1).entered,false);
        assert.equal(sent.at(-1).garage_departure,ticket);
        await reply({});
        assert.equal(parking.getState().departurePhase,null);
        assert.equal(parking.getState().departureTarget,null);
        assert.equal(useHeroLoadouts.getState().defaultHero,"supra");
      } finally {
        parking.getState().completeDeparture();
        useGarageProjection.setState({selection:null});
      }
    });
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
