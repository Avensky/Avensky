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

    await t.test("a late factory reset updates the reopened workshop only for the original car", async t => {
      const {buildFor,saveBuild}=await load("net/rideSetup.ts");
      for(const [timing,expected,revision,engine] of [
        ["reopened","factory",1,undefined],
        ["closed","factory",1,undefined],
        ["other copy","#405060",0,2],
        ["newer paint","#987654",2,undefined],
        ["rejected","#123456",0,3],
      ]){
        await t.test(timing,async()=>{
          await act(async()=>root.render(null));
          await career("reset-"+timing);
          const choose=(number,body,cosmetics_revision=0)=>{
            const view=store.getState().view;
            const garage_collection={...collection,active:{supra:number},finishes:{supra:["tideglass"]}};
            const hero_loadouts={supra:{body}};
            const progression={...inventory(),garage_collection,hero_loadouts,cosmetics_revision};
            store.setState({view:{...view,profile:{...view.profile,progression}}});
            useHeroLoadouts.getState().adopt("driver","supra",hero_loadouts);
          };
          choose(1,"#405060");
          saveBuild("supra",{stages:{engine:2}});
          choose(2,"#123456");
          saveBuild("supra",{stages:{engine:3}});
          await act(async()=>root.render(h(HeroWorkshop)));
          const start=sent.length;
          await click("[data-vehicle-customize]");
          await click('[data-look="restore"]');
          await click(".look-commit [role=button]:last-child");
          const save=sent.at(-1);
          assert.equal(save.action,"hero_loadout_save");
          assert.equal(save.garage_copy,2);
          assert.equal(save.appearance.body,"factory");
          await act(async()=>root.render(null));
          const other=timing==="other copy", newer=timing==="newer paint", rejected=timing==="rejected";
          if(other)choose(1,"#405060");
          if(newer)choose(2,"#987654",2);
          if(timing!=="closed")await act(async()=>root.render(h(HeroWorkshop)));
          assert.equal(buildFor("supra").stages.engine,other?2:3);
          if(rejected)await act(async()=>client.receiveSocialResult({request_id:save.request_id,ok:false,message:"Declined"}));
          else await reply({cosmetics_revision:1,default_hero:"supra",hero_loadouts:{supra:save.appearance}});
          if(timing==="closed")await act(async()=>root.render(h(HeroWorkshop)));
          assert.equal(inventory().hero_loadouts.supra.body,expected);
          assert.equal(useHeroLoadouts.getState().loadouts.supra.body,expected);
          assert.equal(inventory().cosmetics_revision,revision);
          assert.deepEqual(inventory().garage_collection.finishes.supra,["tideglass"]);
          assert.equal(inventory().cash,56000);
          assert.equal(buildFor("supra").stages.engine,engine);
          assert.equal(sent.length,start+1,"never replay the paint write");
          await act(async()=>root.render(null));
          choose(other?2:1,other?"factory":"#405060",2);
          await act(async()=>root.render(h(HeroWorkshop)));
          assert.equal(buildFor("supra").stages.engine,other?undefined:2);
        });
      }
      await act(async()=>root.render(null));
      await career("two");
    });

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
