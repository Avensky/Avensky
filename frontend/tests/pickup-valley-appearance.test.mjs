import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { crewPatrolId, fullPatrol, patrolSelected, pickupPatrol, togglePatrolPart, valleyId,
  valleyKit, valleyPolice } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { factoryStreet, parseStreetLook, streetPackage } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareValleySurfaces, mountValleyAppearance } from "../src/vehicles/tools/valleyAppearance.ts";
import { needsCrewEquipment } from "../src/vehicles/cosmetics/crewEquipment.ts";

const parse=(parts,id=valleyId)=>parseStreetLook(JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,...parts}}),id);

function* combinations(){
  for(const graphics of [0,1,2])for(const lightbar of [0,1,2])for(const guard of [false,true]){
    const patrol={graphics:!!graphics,lightbar:!!lightbar,guard};
    if(graphics===2)patrol.policeGraphics=true;
    if(lightbar===2)patrol.policeLightbar=true;
    yield {graphics,lightbar,guard,patrol};
  }
}

test("Valley 32 saves all 18 combinations without borrowing crew hardware or street upgrades",()=>{
  assert.equal(valleyId,"review-valley-32");
  assert.equal(pickupPatrol(valleyId).unit,"32");
  assert.equal(streetPackage(valleyId),undefined);
  for(const {graphics,lightbar,guard,patrol} of combinations()){
    assert.deepEqual(parse({patrol}).parts.patrol,patrol);
    assert.equal(needsCrewEquipment(valleyId,patrol),false);
    for(const [slot,style] of [["graphics",graphics],["lightbar",lightbar],["guard",Number(guard)]]){
      for(const police of slot==="guard"?[false]:[false,true]){
        const active=style===(police?2:1);
        assert.equal(patrolSelected(patrol,slot,police),active);
        const changed=togglePatrolPart(patrol,slot,police);
        assert.equal(!!changed?.[slot],!active);
        for(const key of ["graphics","lightbar","guard"]){
          if(key===slot)continue;
          for(const alt of [false,true])assert.equal(!!changed && patrolSelected(changed,key,alt),patrolSelected(patrol,key,alt));
        }
        assert.deepEqual(parse({patrol:changed}).parts.patrol,changed);
      }
    }
  }
  for(const bad of [{policeGuard:true},{policeGraphics:false},{policeGraphics:"true"},{policeGraphics:true,graphics:false},
    {policeLightbar:true,lightbar:false},{role:"police"},{police:true}])
    assert.equal(parse({patrol:{...fullPatrol,...bad}}),undefined);
  for(const id of [crewPatrolId,"review-tacoma-single-cab","review-lightbody-85"])
    assert.equal(parse({patrol:valleyPolice},id),undefined);
  for(const extras of [{turbos:true},{rims:"bronze"},{removed:["guard"]}])assert.equal(parse(extras),undefined);
});

test("SUV finish isolates shell paint and leaves the cabin, painted rims and optics intact",()=>{
  const root=new Group();
  const names=["Paint","Cabin","RimPaint","redCover","Glass"];
  const originals=names.map(name=>Object.assign(new MeshStandardMaterial({map:new Texture()}),{name}));
  for(const material of originals)root.add(new Mesh(undefined,material));
  const copy=root.clone();
  const restore=applyTrialPaint(root,valleyId,valleyKit.policePaint);
  assert.equal(root.children[0].material.color.getHexString(),"122538");
  assert.equal(root.children[0].material.map,originals[0].map);
  originals.forEach((m,i)=>{
    assert.equal(copy.children[i].material,m);
    if(i)assert.equal(root.children[i].material,m);
  });
  restore();
  originals.forEach((m,i)=>assert.equal(root.children[i].material,m));
});

test("the private SUV restores the donor after each independent paint and equipment fit",{
  skip:!process.env.AVENSKY_VALLEY_GLB,
},async()=>{
  const {scene}=await loadVehicleGeometry(await readFile(process.env.AVENSKY_VALLEY_GLB));
  const root=scene.clone(true);
  const find=name=>root.getObjectByName(name);
  const painted=find("Valley_Paint"),art=find("Valley_Print"),bar=find("Lightbar"),guard=find("BrushGuard");
  const original=painted.material,print=art.material;
  assert.equal(original.color.getHexString(),"2a3d49");
  const lenses={};
  bar.traverse(n=>{if(n.isMesh)lenses[n.material.name]=n;});
  const [left,right]=[lenses.beaconL,lenses.beaconR];
  const prior=[left.material,right.material];
  const release=prepareValleySurfaces(root);
  // Keep another copy in service while the first cycles through every combination.
  const other=scene.clone(true);
  const releaseOther=prepareValleySurfaces(other);
  const repaint=applyTrialPaint(other,valleyId,valleyKit.policePaint);
  const police=mountValleyAppearance(other,valleyPolice);
  police.update(0,true,true);
  const otherLeft=other.getObjectByName(left.name);
  for(const {graphics,lightbar,patrol} of combinations()){
    const unpaint=applyTrialPaint(root,valleyId,valleyKit.paint);
    const fit=mountValleyAppearance(root,patrol);
    assert.equal(art.visible,!!graphics);
    assert.equal(guard.visible,patrol.guard);
    assert.equal(bar.visible,!!lightbar);
    assert.equal(art.material.map.offset.y,graphics===2 ? .5 : 0);
    assert.equal(print.map.offset.y,0);
    assert.equal(painted.material.color.getHexString(),"eff3ee");
    assert.equal(scene.getObjectByName("Valley_Paint").material,original);
    assert.equal(fit.update(0,true,false),!!lightbar);
    if(lightbar){
      const [red,blue]=lightbar===2?[left,right]:[right,left];
      assert.equal(red.material.emissive.getHex(),0xff1428);
      assert.equal(blue.material.emissive.getHex(),0x146bff);
      assert.ok(red.material.emissiveIntensity>blue.material.emissiveIntensity);
      fit.update(.6,true,false);
      assert.ok(red.material.emissiveIntensity<blue.material.emissiveIntensity);
      assert.equal(fit.update(0,true,true),false);
      assert.equal(red.material.emissiveIntensity,blue.material.emissiveIntensity);
      fit.update(0,false,false);
      assert.equal(red.material.emissiveIntensity+blue.material.emissiveIntensity,0);
    }
    fit.dispose();
    unpaint();
    assert.ok(!art.visible && !guard.visible && !bar.visible);
    assert.equal(painted.material,original);
    assert.equal(art.material,print);
    assert.equal(left.material,prior[0]);
    assert.equal(right.material,prior[1]);
    for(const name of ["Valley_Print","Lightbar","BrushGuard"])assert.ok(other.getObjectByName(name).visible);
    assert.equal(other.getObjectByName("Valley_Paint").material.color.getHexString(),"122538");
    assert.equal(other.getObjectByName("Valley_Print").material.map.offset.y,.5);
    assert.notEqual(otherLeft.material,left.material);
    assert.equal(otherLeft.material.emissiveIntensity,2);
  }
  police.dispose();
  repaint();
  releaseOther();
  release();
});

test("the Valley garage previews, applies and discards equipment per owned SUV copy",async()=>{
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
    server=await createServer({configFile:false,appType:"custom",logLevel:"error",cacheDir:"node_modules/.vite-valley-test",
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
    const load=p=>server.ssrLoadModule("/src/"+p);
    const {useSocialStore}=await load("store/social/socialStore.ts");
    const {setGarageCopyContext}=await load("net/garageCopyContext.ts");
    const {lawClass}=await load("game/heroes/workshopGroups.ts");
    assert.equal(lawClass({id:valleyId,group:"SUVs",access:"trial"}),"Patrol");
    const {TrialPaint}=await load("vehicles/cosmetics/TrialPaint.tsx");
    const {useStreetLook}=await load("vehicles/cosmetics/useStreetParts.ts");
    const {useTrialPortraitKey}=await load("vehicles/cosmetics/useTrialPaint.ts");
    const get=css=>document.querySelector(css);
    const click=css=>act(async()=>{assert.ok(get(css),css);get(css).click();});
    const writes=()=>Object.keys(localStorage).filter(k=>k.includes("avensky.street.1."));
    let shown,saved,portrait;
    function Inspector(){
      shown=useStreetLook(valleyId,true)??factoryStreet;
      saved=useStreetLook(valleyId,false)??factoryStreet;
      portrait=useTrialPortraitKey(valleyId);
      return h(TrialPaint,{id:valleyId});
    }
    root=createRoot(get("main"));
    const show=owned=>act(async()=>{
      useSocialStore.setState({registeredProfile:true,profileOwner:"owner",view:{profile:{id:"owner",
        active_character_id:"first",progression:{garage_vehicles:owned?[valleyId]:[],garage_collection:{active:{}}}}}});
      root.render(h(Inspector));
    });
    const copy=n=>act(async()=>setGarageCopyContext("owner","first",{[valleyId]:n}));
    await show(false);
    assert.equal(get("[data-border-set]"),null);
    await show(true);
    await copy(1);
    assert.equal(get("[aria-label='Body tint']").value,"#2a3d49");
    assert.match(get(".street-kit summary").textContent,/Border Patrol · Valley 32/);
    await click(".street-kit summary");
    const cards=[...document.querySelectorAll(".street-kit .kit-card")];
    assert.equal(cards.length,9);
    for(const card of cards)assert.ok(card.hasAttribute("aria-pressed") && card.querySelector(".vehicle-choice-art svg"));
    const originalPortrait=portrait;
    await click("[data-border-set]");
    assert.deepEqual(shown.parts.patrol,fullPatrol);
    assert.equal(shown.paint.color,"#eff3ee");
    assert.deepEqual(saved,factoryStreet);
    assert.equal(portrait,originalPortrait);
    assert.deepEqual(writes(),[]);
    await click("[data-street-discard]");
    assert.deepEqual(shown,factoryStreet);

    await click("[data-police-set]");
    assert.deepEqual(shown.parts.patrol,valleyPolice);
    await click("[data-border-part=lightbar]");
    await click("[data-border-part=guard]");
    const mixed={graphics:true,lightbar:true,guard:false,policeGraphics:true};
    assert.deepEqual(shown.parts.patrol,mixed);
    assert.equal(shown.paint.color,"#122538");
    await click("[data-street-apply]");
    assert.notEqual(portrait,originalPortrait);
    assert.deepEqual(saved.parts.patrol,mixed);
    assert.equal(writes().length,1);
    assert.deepEqual(parseStreetLook(localStorage.getItem(writes()[0]),valleyId),saved);
    await click("[data-border-clear]");
    assert.equal(shown.parts.patrol,undefined);
    assert.equal(shown.paint.color,"#122538");

    await copy(2);
    assert.deepEqual(shown,factoryStreet);
    await click("[data-border-set]");
    await click("[data-street-apply]");
    assert.deepEqual(saved.parts.patrol,fullPatrol);
    assert.equal(writes().length,2);
    await copy(1);
    assert.deepEqual(shown.parts.patrol,mixed);
    await click("[data-street-reset]");
    assert.deepEqual(shown,factoryStreet);
    await click("[data-street-apply]");
    assert.deepEqual(saved,factoryStreet);
    await copy(2);
    assert.deepEqual(saved.parts.patrol,fullPatrol);
    assert.equal(saved.paint.color,"#eff3ee");
  }finally{
    if(root)await act(async()=>root.unmount());
    await server?.close();
    window.close();
    for(const [k,value] of previous){
      if(value)Object.defineProperty(globalThis,k,value);else delete globalThis[k];
    }
  }
});
