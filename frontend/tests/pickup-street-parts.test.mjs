import test from "node:test";
import assert from "node:assert/strict";
import { act, createElement as h } from "react";
import trucks from "../scripts/staging-truck-previews.json" with {type:"json"};
import { rosterPortraitPath } from "../src/game/preview/vehiclePortraitFrame.ts";
import { fleetPortraitReady } from "../src/game/preview/patrolPortrait.ts";
import { crewEquipmentUrl } from "../src/vehicles/cosmetics/crewEquipment.ts";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { Group } from "three";
import { hidePickupProps, pickupEquipment } from "../src/vehicles/cosmetics/pickupEquipment.ts";
import { crewPatrolId as crew, crewKit, crewPolice, fullPatrol, patrolSelected, pickupPatrol, togglePatrolPart } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { factoryStreet, parseStreetLook, streetPackage, streetRims, streetSlotsFor } from "../src/vehicles/cosmetics/streetParts.ts";

const tacoma="review-tacoma-single-cab", ford="review-cars3-ford-f-150-raptor";
const lightbody="review-lightbody-85";
test("a painted Raptor reuses a ready exterior for its card before inspection",()=>{
  for(const id of [ford,crew]){
    const ready={id,inspecting:false,existing:true,painted:true,illustrated:false,view:"Exterior"};
    assert.ok(fleetPortraitReady(ready));
    for(const patch of [{painted:false},{existing:false},{illustrated:true},{view:"Cabin"},{id:tacoma}]){
      assert.equal(fleetPortraitReady({...ready,...patch}),false);
    }
  }
});
test("Lightbody equipment uses the civilian truck without unlocking another pickup's kit",()=>{
  const root=new Group();
  const fittings=pickupEquipment(lightbody);
  assert.deepEqual(fittings.map(({slot,node})=>[slot,node]),[
    ["guard","LB85_Guard"],["bedBar","LB85_Bed_Bar"],["steps","LB85_Steps"],
  ]);
  for(const {node} of fittings){
    const group=new Group();
    group.name=node;
    root.add(group);
  }
  const read=patch=>parseStreetLook(JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,...patch}}),lightbody);
  for(let mask=0;mask<8;mask++){
    const removed=fittings.flatMap(({slot},i)=>mask&(1<<i) ? [slot] : []);
    assert.deepEqual(read(removed.length ? {removed} : {}).parts.removed,removed.length ? removed : undefined);
    const copy=root.clone(true);
    const restore=hidePickupProps(copy,lightbody,removed);
    assert.ok(root.children.every(n=>n.visible));
    for(const {slot,node} of fittings)assert.equal(copy.getObjectByName(node).visible,!removed.includes(slot));
    restore();
    assert.ok(copy.children.every(n=>n.visible));
  }
  for(const patch of [{patrol:fullPatrol},{removed:["spots"]},{removed:["guard","guard"]},{turbos:true},{rims:"polished"}])
    assert.equal(read(patch),undefined);
  assert.equal(streetPackage(lightbody),undefined);
  assert.equal(pickupPatrol(lightbody),undefined);
});

test("the two street packages accept independent parts and reject corrupt device settings",()=>{
  assert.equal(streetPackage("review-tacoma-baja"),undefined);
  assert.equal(streetPackage("skyline34"),undefined);
  for (const [id,rim,color] of [[tacoma,"polished","#750c21"],[ford,"bronze","#e16224"]]){
    const {look}=streetPackage(id);
    assert.equal(look.parts.rims,rim);
    assert.equal(look.paint.color,color);
    assert.equal(look.parts.aero,id===tacoma);
    const slots=streetSlotsFor(id);
    for (const rims of streetRims) for(let mask=0;mask<2**slots.length;mask++){
      const parts={...factoryStreet.parts,rims,...Object.fromEntries(slots.map((slot,i)=>[slot,!!(mask & (1<<i))]))};
      const custom={...look,parts};
      assert.deepEqual(parseStreetLook(JSON.stringify(custom)),custom);
    }
    for (const patrol of [null,{},false,{...fullPatrol,lightbar:1},{...fullPatrol,other:true}])
      assert.equal(parseStreetLook(JSON.stringify({...look,parts:{...look.parts,patrol}})),undefined);
    for (const bad of [{parts:{}},{parts:{...look.parts,lowered:"false"}},{parts:{...look.parts,rims:"other"}},
      {paint:{color:"not paint",finish:"Gloss"}},{tone:"unknown"}])
      assert.equal(parseStreetLook(JSON.stringify({...look,...bad})),undefined);
    assert.equal(parseStreetLook("{"),undefined);
  }
});

test("only the Crew Cab accepts police hardware, with one style per equipped slot",()=>{
  const read=(id,patrol)=>parseStreetLook(JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,patrol}}),id);
  const choices=["none","ridge","police"];
  for (const graphics of choices) for(const guard of choices) for(const lightbar of choices) {
    const patrol={graphics:graphics!=="none",guard:guard!=="none",lightbar:lightbar!=="none"};
    if(graphics==="police")patrol.policeGraphics=true;
    if(guard==="police")patrol.policeGuard=true;
    if(lightbar==="police")patrol.policeLightbar=true;
    assert.deepEqual(read(crew,patrol).parts.patrol,patrol);
    for (const [slot,style] of [["graphics",graphics],["guard",guard],["lightbar",lightbar]]) {
      assert.equal(patrolSelected(patrol,slot),style==="ridge");
      assert.equal(patrolSelected(patrol,slot,true),style==="police");
      for(const police of [false,true]){
        const changed=togglePatrolPart(patrol,slot,police);
        const enabled=style!==(police?"police":"ridge");
        const others=["graphics","guard","lightbar"].filter(key=>key!==slot);
        assert.equal(!!changed?.[slot],enabled);
        if(!changed){
          assert.ok(others.every(key=>!patrol[key]));
          continue;
        }
        assert.equal(patrolSelected(changed,slot,police),enabled);
        assert.equal(patrolSelected(changed,slot,!police),false);
        for (const other of others) for (const donor of [false,true])
          assert.equal(patrolSelected(changed,other,donor),patrolSelected(patrol,other,donor));
        assert.deepEqual(read(crew,changed).parts.patrol,changed);
      }
    }
  }
  for (const [slot,flag] of [["graphics","policeGraphics"],["lightbar","policeLightbar"],["guard","policeGuard"]]) {
    const patrol={...fullPatrol,[flag]:true};
    for (const id of [undefined,ford,tacoma,"review-f450-platinum","review-silverado-centennial"])
      assert.equal(read(id,patrol),undefined);
    for(const bad of [false,1,"true",null,{}])assert.equal(read(crew,{...patrol,[flag]:bad}),undefined);
    assert.equal(read(crew,{...patrol,[slot]:false}),undefined);
    assert.equal(read(crew,{...patrol,police:true}),undefined);
  }
});

test("garage previews stay separate from installed parts, paint, portraits and other copies",async()=>{
  const {window}=new JSDOM("<main></main>",{url:"http://localhost/",pretendToBeVisual:true});
  const old=new Map();
  let server,root;
  try {
    const globals={window,IS_REACT_ACT_ENVIRONMENT:true};
    for(const key of ["document","navigator","HTMLElement","HTMLSelectElement","Event","CustomEvent",
      "localStorage","requestAnimationFrame","cancelAnimationFrame"]) globals[key]=window[key];
    for(const [key,value] of Object.entries(globals)){
      old.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
      Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
    }
    window.HTMLElement.prototype.scrollIntoView=()=>{};
    const {createRoot}=await import("react-dom/client");
    const paths=Object.fromEntries(trucks.map(t=>[t.url,true]));
    for(const name of [lightbody,ford,ford+"-canyon-copper",ford+"-dune-26",crew,crew+"-ridge-62",crew+"-police"]){
      paths[rosterPortraitPath(name)]=true;
    }
    paths[crewEquipmentUrl]=true;
    server=await createServer({define:{__STAGING_ASSET_RELEASE__:JSON.stringify({id:"trucks",paths})},appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-street-test",
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load=path=>server.ssrLoadModule("/src/"+path);
    const {useSocialStore}=await load("store/social/socialStore.ts");
    const {setGarageCopyContext}=await load("net/garageCopyContext.ts");
    const {TrialPaint}=await load("vehicles/cosmetics/TrialPaint.tsx");
    const {useStreetParts,readStreetParts}=await load("vehicles/cosmetics/useStreetParts.ts");
    const {useTrialPortraitKey,useChoice}=await load("vehicles/cosmetics/useTrialPaint.ts");
    const get=selector=>document.querySelector(selector);
    const click=selector=>act(async()=>{assert.ok(get(selector),selector);get(selector).click();});
    const select=(selector,value)=>act(async()=>{
      const el=get(selector);
      el.value=value;
      el.dispatchEvent(new Event("change",{bubbles:true}));
    });
    let state;
    function Inspector({id}){
      state={preview:useStreetParts(id,true),applied:useStreetParts(id,false),portrait:useTrialPortraitKey(id),
        paint:useChoice(id,true).choice,remote:useStreetParts("",false)};
      return h(TrialPaint,{id});
    }
    root=createRoot(get("main"));
    const show=({owner="driver",slot="one",id=tacoma,copy=1,owned=true,staff=false}={})=>act(async()=>{
      useSocialStore.setState({registeredProfile:true,profileOwner:owner,view:{
        full_garage:staff,profile:{id:owner,active_character_id:slot,progression:{
          garage_vehicles:owned ? [id] : ["brz"],garage_collection:{active:{[id]:copy}},
        }},
      }});
      root.render(h(Inspector,{id}));
    });
    const saveKeys=()=>Object.keys(localStorage).filter(k=>k.includes("avensky.street.1."));
    const stock=factoryStreet.parts, preset=streetPackage(tacoma).look;
    await show({owned:false});
    assert.equal(get("[data-street-set]"),null);
    assert.equal(get("[data-border-set]"),null);
    await show();
    const portrait=state.portrait;
    await click(".street-kit summary");
    for (const group of ["Mexican GTR", "Border Patrol", "Rim finish"]) {
      const grid = get('.street-kit [aria-label="'+group+'"]');
      assert.equal(grid.dataset.controllerColumns, "2");
      assert.ok(grid.childElementCount >= 3);
      for (const card of grid.children) {
        assert.ok(card.matches(".hero-portrait-card.kit-card[aria-pressed]"));
        assert.ok(card.querySelector(".vehicle-choice-art svg"));
      }
    }
    assert.equal(get(".street-kit select"),null);
    await click("[data-street-set]");
    assert.equal(get("[data-street-set]").getAttribute("aria-pressed"),"true");
    assert.deepEqual(state.preview,preset.parts);
    assert.deepEqual(state.applied,stock);
    assert.equal(state.portrait,portrait);
    assert.deepEqual(saveKeys(),[]);
    await click("[data-street-discard]");
    assert.deepEqual(state.preview,stock);
    await click("[data-street-set]");
    await click("[data-street-part=cover]");
    await click("[data-street-part=aero]");
    assert.equal(state.preview.lowered,true);
    assert.equal(state.preview.aero,false);
    await click("[data-street-part=lowered]");
    await click("[data-street-part=aero]");
    assert.equal(state.preview.aero,true);
    assert.equal(state.preview.lowered,false);
    await click("[data-street-rim=bronze]");
    assert.equal(get("[data-street-rim=bronze]").getAttribute("aria-pressed"),"true");
    assert.equal(get("[data-street-set]").getAttribute("aria-pressed"),"false");
    await select("[aria-label='Paint finish']","Satin");
    await select("[aria-label='Window tint']","ice-blue");
    await click("[data-street-apply]");
    const installed={...preset.parts,rims:"bronze",cover:false,lowered:false};
    assert.deepEqual(readStreetParts(tacoma),installed);
    assert.deepEqual(state.remote,stock);
    assert.notEqual(state.portrait,portrait);
    assert.equal(saveKeys().length,1);
    assert.deepEqual(parseStreetLook(localStorage.getItem(saveKeys()[0])),
      {parts:installed,paint:{color:preset.paint.color,finish:"Satin"},tone:"ice-blue"});
    // A server-confirmed conversion inherits the same numbered copy's finish.
    // The road hardware returns only when the Single Cab is selected again.
    const sprint="review-tacoma-baja-sprint";
    await act(async()=>{
      const view=useSocialStore.getState().view;
      const progression={...view.profile.progression,garage_vehicles:[tacoma,sprint],
        garage_collection:{active:{},fitted:{[tacoma]:sprint}}};
      useSocialStore.setState({view:{...view,profile:{...view.profile,progression}}});
      root.render(h(Inspector,{id:sprint}));
    });
    assert.equal(get("[data-street-set]"),null);
    assert.deepEqual(state.applied,stock);
    assert.equal(state.paint.color,preset.paint.color);
    assert.equal(get("[aria-label='Window tint']").value,"ice-blue");
    await select("[aria-label='Window tint']","bronze");
    await select("[aria-label='Paint finish']","Gloss");
    await show();
    assert.equal(get("[aria-label='Window tint']").value,"bronze");
    assert.equal(state.paint.finish,"Gloss");
    assert.deepEqual(state.applied,installed);
    const installedPortrait=state.portrait;
    await act(async()=>setGarageCopyContext("driver","one",{[tacoma]:2}));
    assert.deepEqual(state.applied,stock);
    await act(async()=>setGarageCopyContext("driver","one",{}));
    assert.deepEqual(state.applied,installed);
    await click("[data-street-part=cooler]");
    await click("[data-street-apply]");
    assert.notEqual(state.portrait,installedPortrait,"parts alone invalidate the portrait");
    await act(async()=>useSocialStore.setState({view:null}));
    assert.equal(readStreetParts(tacoma).turbos,true,"preserve confirmed parts during reconnect");
    for(const other of [{copy:2},{slot:"two"},{owner:"other"}]){
      await show(other);
      assert.deepEqual(state.preview,stock);
      await click("[data-street-set]");
    }
    await show();
    assert.deepEqual(state.preview,{...installed,cooler:false});
    await click("[data-street-reset]");
    await click("[data-street-apply]");
    assert.deepEqual(state.applied,stock);
    assert.equal(state.paint.color,"");
    const saved=JSON.stringify(localStorage);
    await show({staff:true,owned:false});
    await click("[data-street-set]");
    await click("[data-street-apply]");
    assert.equal(readStreetParts(tacoma).turbos,true);
    assert.equal(JSON.stringify(localStorage),saved);
    await show();
    assert.deepEqual(state.preview,stock);
    window.history.replaceState({},"","/?vehicle-review="+tacoma);
    await show();
    await click("[data-street-set]");
    assert.equal(get("[data-street-apply]"),null);
    assert.deepEqual(state.applied,stock);
    assert.equal(JSON.stringify(localStorage),saved);

    // Open the actual owned truck through the Vehicle station and verify a
    // draft cannot be driven out, purchased again or leaked past the inspector.
    await act(async()=>root.render(null));
    const {HeroWorkshop}=await load("game/heroes/HeroWorkshop.tsx");
    const {useUIStore}=await load("store/menus/uiStore.ts");
    const {useHeroLoadouts}=await load("vehicles/cosmetics/heroLoadouts.ts");
    window.history.replaceState({},"","/?garage-vehicle="+tacoma);
    useUIStore.setState({screen:"heroes",workshopEntry:"vehicle",overlay:null,isModeLoading:false});
    useHeroLoadouts.getState().adopt("driver","brz",{});
    useSocialStore.setState({registeredProfile:true,profileOwner:"driver",view:{
      main_world_id:7,regional_world_id:7,
      worlds:[{id:7,listed:true,map:"binational_practice",regional_garage_fleet:true}],
      profile:{id:"driver",active_character_id:"one",progression:{
        garage_vehicles:["brz",tacoma],garage_revision:1,cosmetics_revision:0,cash:64000,default_hero:"brz",
        garage_suspension:{},hero_loadouts:{},garage_collection:{active:{},counts:{[tacoma]:1},finishes:{},veyrite:0},
      }},
    }});
    await act(async()=>root.render(h(HeroWorkshop)));
    await click("[data-vehicle-inspect]");
    const drive=()=>get('[data-fleet-launch="'+tacoma+'"]');
    assert.equal(drive().disabled,false);
    await click("[data-border-set]");
    assert.equal(drive().disabled,true);
    await click("[data-street-discard]");
    assert.equal(drive().disabled,false);
    await click(".street-kit summary");
    await click("[data-street-set]");
    assert.equal(drive().disabled,true);
    assert.equal(get("[data-order=buy]").disabled,true);
    const conversion = get('[data-tacoma-fit="review-tacoma-baja-sprint"]');
    assert.equal(conversion.getAttribute("aria-disabled"),"true");
    await click("[data-street-discard]");
    assert.equal(conversion.getAttribute("aria-disabled"),"false");
    assert.equal(drive().disabled,false);
    await click("[data-street-set]");
    await click("[data-vehicle-inspect]");
    assert.deepEqual(readStreetParts(tacoma),stock);
    assert.equal(drive().disabled,false);
    await click("[data-vehicle-inspect]");
    assert.ok(get('[data-showroom-car="'+ford+'"] .vehicle-choice-art'));
    await act(async()=>root.render(null));
    window.history.replaceState({},"","/?garage-vehicle="+crew);
    const view=useSocialStore.getState().view;
    const progression={...view.profile.progression,garage_vehicles:["brz",crew],
      garage_collection:{...view.profile.progression.garage_collection,counts:{[crew]:1}}};
    useSocialStore.setState({view:{...view,profile:{...view.profile,progression}}});
    await act(async()=>root.render(h(HeroWorkshop)));
    await click("[data-vehicle-inspect]");
    const policeLayer=".street-kit:has([data-police-part])";
    await click(policeLayer+" summary");
    await click("[data-police-part=lightbar]");
    await click("[data-header-back]");
    assert.equal(get(policeLayer).open,false);
    assert.equal(document.activeElement,get(policeLayer+" summary"));
    assert.equal(get("[data-police-part=lightbar]").getAttribute("aria-pressed"),"true");
    const crewDrive=get('[data-fleet-launch="'+crew+'"]');
    assert.equal(crewDrive.disabled,true);
    await click("[data-street-discard]");
    assert.equal(crewDrive.disabled,false);
    assert.deepEqual(readStreetParts(crew),stock);
    assert.equal(get('[data-family-build="'+ford+'"]'),null,"a single title cannot select the other cab");
    await act(async()=>root.render(null));

    const both={...progression,garage_vehicles:["brz",ford,crew],garage_collection:{
      ...progression.garage_collection,counts:{[ford]:1,[crew]:1}}};
    useSocialStore.setState({view:{...view,profile:{...view.profile,progression:both}}});
    window.history.replaceState({},"","/?garage-vehicle="+crew);
    await act(async()=>root.render(h(HeroWorkshop)));
    const cab=id=>'[data-family-build="'+id+'"]';
    const inspect=async (id,switched=false)=>{
      assert.equal(get("[data-vehicle-favorite]").dataset.vehicleFavorite,id);
      assert.ok(get('[data-fleet-launch="'+id+'"]'));
      if(switched){
        assert.ok(get("[data-vehicle-inspect][aria-pressed=true]"));
        assert.ok(get(cab(id)).closest("details").open);
        assert.equal(document.activeElement?.dataset.familyBuild,id);
      }else await click("[data-vehicle-inspect][aria-pressed=false]");
      assert.deepEqual([...document.querySelectorAll("[data-family-build]")].map(b=>b.dataset.familyBuild),[ford,crew]);
      assert.equal(get(cab(id)).getAttribute("aria-pressed"),"true");
      const rendered=(selector,build)=>assert.equal(get(selector+" img")?.getAttribute("src"),
        "/__staging-assets/trucks"+rosterPortraitPath(build),selector);
      rendered(cab(ford),ford);
      rendered(cab(crew),crew);
      rendered("[data-street-reset]",id);
      rendered("[data-border-set]",id+(id===crew?"-ridge-62":"-dune-26"));
      if(id===crew) rendered("[data-police-set]",crew+"-police");
      else rendered("[data-street-set]",ford+"-canyon-copper");
    };
    await inspect(crew);
    const pad=detail=>act(async()=>{window.dispatchEvent(new CustomEvent("avenlab:panel-action",{detail}));});
    await act(async()=>get(policeLayer+" summary").focus());
    await pad("activate");
    assert.equal(get(policeLayer).open,true);
    await pad("down");
    assert.equal(document.activeElement,get("[data-police-clear]"));
    await pad("up");
    assert.equal(document.activeElement,get(policeLayer+" summary"));
    await pad("down");
    await pad("left");
    assert.equal(document.activeElement,get("[data-police-set]"));
    await pad("activate");
    assert.ok(get(cab(ford)).disabled,"protect unapplied equipment when swapping cabs");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(crew).patrol,crewPolice);
    assert.equal(get(cab(ford)).disabled,false);
    await click(cab(ford));
    await inspect(ford,true);
    assert.equal(get("[data-police-set]"),null);
    await click("[data-street-set]");
    assert.ok(get(cab(crew)).disabled);
    await click("[data-street-discard]");
    await click(cab(crew));
    await inspect(crew,true);
    assert.equal(get("[data-police-set]").getAttribute("aria-pressed"),"true");
    assert.deepEqual(readStreetParts(ford),stock);
    assert.equal(useSocialStore.getState().view.profile.progression,both);
    await click("[data-street-reset]");
    await click("[data-street-apply]");
    await act(async()=>root.render(null));

    window.history.replaceState({},"","/?garage-vehicle="+lightbody);
    const lightbodyProgress={...progression,garage_vehicles:["brz",lightbody],
      garage_collection:{...progression.garage_collection,counts:{[lightbody]:1}}};
    useSocialStore.setState({view:{...view,profile:{...view.profile,progression:lightbodyProgress}}});
    await act(async()=>root.render(h(HeroWorkshop)));
    await click("[data-vehicle-inspect]");
    const lightbodyImage=get('[data-showroom-car="'+lightbody+'"] .vehicle-choice-art img');
    assert.equal(lightbodyImage?.dataset.rosterPortrait,lightbody);
    assert.equal(lightbodyImage.getAttribute("src"),"/__staging-assets/trucks"+rosterPortraitPath(lightbody));
    const lightbodyDrive=get('[data-fleet-launch="'+lightbody+'"]');
    assert.equal(lightbodyDrive.disabled,false);
    await click(".street-kit summary");
    await click("[data-pickup-prop=guard]");
    await click("[data-header-back]");
    assert.equal(get(".street-kit").open,false);
    assert.equal(document.activeElement,get(".street-kit summary"));
    assert.equal(lightbodyDrive.disabled,true);
    await click("[data-street-discard]");
    assert.equal(lightbodyDrive.disabled,false);
    await act(async()=>root.render(null));
    await show({id:ford});
    await click("[data-street-set]");
    assert.deepEqual(state.paint,streetPackage(ford).look.paint);
    assert.equal(state.preview.rims,"bronze");
    assert.equal(state.preview.aero,false);
    assert.equal(get("[data-street-part=aero]"),null);
    await click("[data-street-part=cover]");
    await click("[data-street-apply]");
    assert.equal(readStreetParts(ford).cover,true);
    for (const id of [ford,tacoma,"review-f450-platinum","review-cars3-2021-ram-1500-trx",
      "review-colorado-z71","review-silverado-centennial","review-f150-raptor-crew"]) {
      await show({id,owned:false});
      assert.equal(get("[data-border-set]"),null);
      assert.equal(get("[data-police-part]"),null);
      await show({id});
      assert.equal(!!get("[data-police-part]"),id===crew);
      if (!streetPackage(id)) {
        assert.equal(get("[data-street-set]"),null);
        const props=pickupEquipment(id);
        if (props.length) {
          const selector="[data-pickup-prop="+props[0].slot+"]";
          if (!get(selector).closest("details").open) await click(".street-kit summary");
          for(const {slot} of props) {
            const button=get("[data-pickup-prop="+slot+"]");
            assert.ok(button.matches(".kit-card[aria-pressed=true]") && button.querySelector("svg"));
          }
          await click(selector);
          assert.deepEqual(state.preview.removed,[props[0].slot]);
          assert.equal(readStreetParts(id).removed,undefined);
          await click("[data-street-apply]");
          assert.ok(saveKeys().some(k=>parseStreetLook(localStorage.getItem(k),id)?.parts.removed?.includes(props[0].slot)));
        }
        if (!get("[data-border-set]").closest("details").open) await click(".street-kit:has([data-border-set]) summary");
        const cards = get("[aria-label='Border Patrol']").children;
        assert.equal(cards.length,7);
        for (const card of cards) {
          assert.ok(card.matches(".kit-card[aria-pressed]"));
          assert.ok(card.querySelector(".vehicle-choice-art :is(svg,img)"));
        }
      }
      const before=readStreetParts(id);
      assert.equal(get("[data-border-set]").dataset.borderSet,id);
      await click("[data-border-set]");
      assert.deepEqual(state.preview,{...before,patrol:fullPatrol});
      assert.deepEqual(state.paint,pickupPatrol(id).paint);
      assert.deepEqual(readStreetParts(id),before);
      await click("[data-border-part=guard]");
      await click("[data-border-part=lightbar]");
      await click("[data-street-apply]");
      const marked={...before,patrol:{...fullPatrol,guard:false,lightbar:false}};
      assert.deepEqual(readStreetParts(id),marked);
      assert.ok(saveKeys().some(k=>parseStreetLook(localStorage.getItem(k),id)?.parts.patrol?.graphics));
      await show({id,copy:2});
      assert.deepEqual(readStreetParts(id),stock);
      await show({id});
      assert.deepEqual(readStreetParts(id),marked);
      await click("[data-border-clear]");
      assert.equal(state.preview.patrol,undefined);
      assert.deepEqual(state.paint,pickupPatrol(id).paint);
      await click("[data-street-discard]");
      assert.deepEqual(state.preview,marked);
      await click("[data-street-reset]");
      await click("[data-border-paint]");
      assert.deepEqual(state.preview,stock);
      assert.deepEqual(state.paint,pickupPatrol(id).paint);
      await click("[data-street-reset]");
      await click("[data-street-apply]");
      assert.deepEqual(readStreetParts(id),stock);
    }
    const silverado="review-silverado-centennial";
    const {useWorkEquipment}=await load("game/heroes/workEquipmentStore.ts");
    const moves=[];
    useWorkEquipment.setState({command:{id:silverado,label:"Bed access",move:at=>moves.push(at),
      stops:[{name:"Closed",at:0},{name:"Lift glass",at:.46},{name:"Lower gate",at:1}]}});
    await show({id:silverado});
    const access="[aria-label='Preview bed access']";
    const selectedStop=()=>get(access+" > [aria-pressed=true]")?.textContent;
    await click("[data-bed-options] summary");
    assert.equal(get("[data-bed-options] select"),null);
    assert.equal(get(access).children.length,3);
    await click(access+" > :nth-child(2)");
    assert.equal(moves.at(-1),.46);
    assert.equal(selectedStop(),"Lift glass");
    await click("[data-pickup-prop=spare]");
    await click("[data-bed=open]");
    assert.equal(moves.at(-1),0);
    assert.equal(get(access).children.length,2);
    assert.equal(selectedStop(),"Closed");
    await click(access+" > :last-child");
    assert.equal(moves.at(-1),1);
    assert.equal(selectedStop(),"Lower gate");
    const active=useWorkEquipment.getState().command;
    await act(async()=>useWorkEquipment.setState({command:{...active}}));
    assert.equal(moves.at(-1),0);
    assert.equal(selectedStop(),"Closed");
    await click(access+" > :last-child");
    assert.equal(get("[data-pickup-prop=rack]").getAttribute("aria-pressed"),"false");
    assert.equal(readStreetParts(silverado).openBed,undefined);
    assert.deepEqual(state.preview,{...stock,removed:["spare"],openBed:true});
    await click("[data-street-apply]");
    await show({id:silverado,copy:2});
    assert.deepEqual(readStreetParts(silverado),stock);
    await show({id:silverado});
    assert.equal(get("[data-bed=open]").getAttribute("aria-pressed"),"true");
    await click("[data-bed=camper]");
    assert.equal(selectedStop(),"Closed");
    await click(access+" > :nth-child(2)");
    assert.equal(selectedStop(),"Lift glass");
    assert.deepEqual(state.preview,{...stock,removed:["spare"]});
    await click("[data-street-discard]");
    assert.equal(selectedStop(),"Closed");
    await click("[data-pickup-prop=spare]");
    assert.deepEqual(state.preview,stock);
    await click("[data-street-discard]");
    await click("[data-street-reset]");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(silverado),stock);
    await act(async()=>useWorkEquipment.setState({command:undefined}));
    await show({id:lightbody,owned:false});
    assert.equal(get("[data-bed-options]"),null);
    assert.equal(get("[data-pickup-prop]"),null);
    await show({id:lightbody});
    assert.equal(get("[data-border-set],[data-street-set],[data-police-part]"),null);
    const ownEquipment=get('[aria-label="Off-road equipment"]');
    assert.equal(ownEquipment.dataset.controllerColumns,"2");
    assert.equal(ownEquipment.children.length,3);
    assert.match(get(".garage-diagnostics").textContent,/Brake lights.*Reverse lights/);
    await click(".street-kit summary");
    const startingPortrait=state.portrait;
    for(const {slot} of pickupEquipment(lightbody)){
      const card="[data-pickup-prop="+slot+"]";
      assert.ok(get(card).matches(".kit-card[aria-pressed=true]") && get(card).querySelector("svg"));
      await click(card);
      assert.equal(get(card).getAttribute("aria-pressed"),"false");
    }
    assert.deepEqual(state.preview.removed,["guard","bedBar","steps"]);
    assert.deepEqual(state.applied,stock);
    await click("[data-street-discard]");
    assert.deepEqual(state.preview,stock);
    await click("[data-pickup-prop=bedBar]");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(lightbody).removed,["bedBar"]);
    assert.notEqual(state.portrait,startingPortrait);
    for(const other of [{copy:2},{slot:"two"},{owner:"other"}]){
      await show({id:lightbody,...other});
      assert.deepEqual(state.preview,stock);
    }
    await show({id:lightbody});
    assert.deepEqual(state.preview.removed,["bedBar"]);
    await click("[data-pickup-prop=bedBar]");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(lightbody),stock);

    await show({id:crew});
    const policeGuard="[data-police-part=guard]",policeBar="[data-police-part=lightbar]";
    const grid=get('[aria-label="Police equipment"]');
    assert.equal(grid.dataset.controllerColumns,"2");
    assert.equal(grid.children.length,6);
    for (const card of grid.children) {
      assert.ok(card.matches(".kit-card[aria-pressed]"));
      assert.equal(card.getAttribute("aria-pressed"),String(card.hasAttribute("data-police-clear")));
      assert.ok(card.querySelector(".vehicle-choice-art :is(svg path,img)"));
    }
    const openParts=async selector=>{
      const summary=get(selector).closest("details").querySelector("summary");
      if(!summary.parentNode.open)await act(async()=>summary.click());
    };
    await openParts(policeGuard);
    const crewPortrait=state.portrait;
    await click("[data-police-set]");
    assert.deepEqual(state.preview.patrol,crewPolice);
    assert.deepEqual(state.paint,crewKit.policePaint);
    assert.deepEqual(readStreetParts(crew),stock);
    assert.equal(get("[data-police-set]").getAttribute("aria-pressed"),"true");
    await click("[data-border-part=graphics]");
    assert.deepEqual(state.preview.patrol,{...fullPatrol,policeGuard:true,policeLightbar:true});
    assert.equal(get("[data-police-set]").getAttribute("aria-pressed"),"false");
    await click("[data-police-part=graphics]");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(crew).patrol,crewPolice);
    await show({id:crew,copy:2});
    assert.deepEqual(state.preview,stock);
    await show({id:crew});
    assert.deepEqual(state.preview.patrol,crewPolice);
    await click("[data-police-clear]");
    assert.equal(state.preview.patrol,undefined);
    assert.deepEqual(state.paint,crewKit.policePaint);
    await click("[data-street-reset]");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(crew),stock);
    await click(policeGuard);
    assert.deepEqual(state.preview.patrol,{graphics:false,guard:true,lightbar:false,policeGuard:true});
    assert.deepEqual(state.paint,factoryStreet.paint);
    assert.equal(state.portrait,crewPortrait);
    await click(policeBar);
    await click("[data-street-apply]");
    const savedCrew={graphics:false,guard:true,lightbar:true,policeGuard:true,policeLightbar:true};
    assert.deepEqual(readStreetParts(crew).patrol,savedCrew);
    assert.notEqual(state.portrait,crewPortrait);
    assert.ok(saveKeys().some(k=>parseStreetLook(localStorage.getItem(k),crew)?.parts.patrol?.policeGuard));
    await act(async()=>useSocialStore.setState({view:null}));
    assert.deepEqual(readStreetParts(crew).patrol,savedCrew);
    for(const other of [{copy:2},{slot:"two"},{owner:"other"}]){
      await show({id:crew,...other});
      assert.deepEqual(state.preview,stock);
    }
    await show({id:crew});
    assert.deepEqual(state.preview.patrol,savedCrew);
    await openParts("[data-border-set]");
    await click("[data-border-set]");
    assert.deepEqual(state.preview.patrol,fullPatrol);
    assert.equal(get(policeGuard).getAttribute("aria-pressed"),"false");
    await openParts(policeBar);
    await click(policeBar);
    assert.deepEqual(state.preview.patrol,{...fullPatrol,policeLightbar:true});
    assert.deepEqual(state.paint,pickupPatrol(crew).paint);
    assert.equal(get("[data-border-set]").getAttribute("aria-pressed"),"false");
    assert.equal(get("[data-border-part=lightbar]").getAttribute("aria-pressed"),"false");
    await openParts("[data-border-part=lightbar]");
    await click("[data-border-part=lightbar]");
    assert.deepEqual(state.preview.patrol,fullPatrol);
    await click("[data-street-discard]");
    assert.deepEqual(state.preview.patrol,savedCrew);
    await click("[data-border-clear]");
    assert.equal(state.preview.patrol,undefined);
    await click("[data-street-reset]");
    await click("[data-street-apply]");
    assert.deepEqual(readStreetParts(crew),stock);
    assert.deepEqual(readStreetParts(tacoma),stock);
  } finally {
    if(root) await act(async()=>root.unmount());
    await server?.close();
    window.close();
    for(const [key,value] of old){
      if(value) Object.defineProperty(globalThis,key,value);
      else delete globalThis[key];
    }
  }
});
