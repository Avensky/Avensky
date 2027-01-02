import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { crewPatrolId, fullPatrol, patrolSelected, pickupPatrol, servicePatrol, toggleServiceBar, togglePatrolPart, valleyId,
  valleyKit, valleyPolice, transportId, transportKit } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { factoryStreet, parseStreetLook, streetPackage } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareValleySurfaces, mountValleyAppearance } from "../src/vehicles/tools/valleyAppearance.ts";
import { valleyServices, serviceBarColors } from "../src/vehicles/valley/services.ts";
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
  // These style flags now also describe a Crew Cab with the Ridge guard.
  assert.deepEqual(parse({patrol:valleyPolice},crewPatrolId).parts.patrol,valleyPolice);
  for(const id of ["review-tacoma-single-cab","review-lightbody-85"])
    assert.equal(parse({patrol:valleyPolice},id),undefined);
  for(const extras of [{turbos:true},{rims:"bronze"},{removed:["guard"]}])assert.equal(parse(extras),undefined);
});

test("service slots are confined to the SUV and do not leak into other patrol builds",()=>{
  for (const service of valleyServices) {
    const patrol=servicePatrol(service);
    assert.deepEqual(parse({patrol}).parts.patrol,patrol);
    for (const id of [transportId,crewPatrolId,"review-colorado-z71","stage-van"])assert.equal(parse({patrol},id),undefined);
    for (const invalid of [{graphics:false},{policeGraphics:true},{service:"__proto__"},{service:{}},
      {serviceLightbar:"blue"},{serviceLightbar:"amber",policeLightbar:true},{lightbar:false}]) {
      assert.equal(parse({patrol:{...patrol,...invalid}}),undefined);
    }
    assert.equal(patrolSelected(patrol,"graphics"),false);
    assert.equal(patrolSelected(patrol,"graphics",true),false);
    const guard=togglePatrolPart(patrol,"guard");
    assert.equal(guard.service,service.id);
    assert.equal(guard.guard,!service.guard);
    const changed=togglePatrolPart(patrol,"graphics",true);
    assert.equal(changed.service,undefined);
    assert.equal(changed.serviceLightbar,patrol.serviceLightbar);
    assert.deepEqual(parse({patrol:changed}).parts.patrol,changed);
    const bar=toggleServiceBar(patrol,"amber");
    assert.equal(bar.policeLightbar,undefined);
    assert.equal(bar.service,service.id);
    assert.deepEqual(parse({patrol:bar}).parts.patrol,bar);
    assert.equal(togglePatrolPart(bar,"lightbar").serviceLightbar,undefined);
  }
});

test("service prints and alternating roof lights are local to one fitted copy",t=>{
  const root=new Group();
  const part=(name,parent=root)=>{
    const mesh=new Mesh(undefined,new MeshStandardMaterial());
    mesh.name=mesh.material.name=name;
    parent.add(mesh);
    return mesh;
  };
  const art=part("Valley_Print"),bar=part("Lightbar"),guard=part("BrushGuard");
  const original=art.material;
  original.map=new Texture();
  original.map.channel=1;
  const lenses=[part("beaconL",bar),part("beaconR",bar)];
  const other=root.clone(true);
  const restore=prepareValleySurfaces(root);
  // If a canvas is unavailable, never expose the underlying patrol sheet.
  const noCanvas=mountValleyAppearance(root,servicePatrol(valleyServices[0]));
  assert.equal(art.visible,false);
  noCanvas.dispose();
  const words=[];
  const ink=new Proxy({fillText:word=>words.push(word)},{get:(o,key)=>o[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ink})};
  t.after(()=>{delete globalThis.document;});
  for(const service of valleyServices){
    words.length=0;
    const fit=mountValleyAppearance(root,servicePatrol(service));
    const map=art.material.map;
    assert.equal(map.channel,1);
    assert.equal(map.repeat.y,2);
    assert.equal(map.flipY,false);
    assert.equal(guard.visible,service.guard);
    assert.equal(art.visible,true);
    for(const word of service.label.toUpperCase().split(" "))assert.equal(words.filter(w=>w===word).length,2);
    assert.equal(other.getObjectByName("Valley_Print").material,original);
    assert.deepEqual(lenses.map(l=>l.material.emissive.getHex()),serviceBarColors[service.bar]);
    fit.update(.1,true,false);
    assert.ok(lenses[0].material.emissiveIntensity>lenses[1].material.emissiveIntensity);
    fit.update(.8,true,false);
    assert.ok(lenses[1].material.emissiveIntensity>lenses[0].material.emissiveIntensity);
    assert.equal(fit.update(.8,true,true),false);
    assert.deepEqual(lenses.map(l=>l.material.emissiveIntensity),[2,2]);
    fit.update(.8,false,false);
    assert.deepEqual(lenses.map(l=>l.material.emissiveIntensity),[0,0]);
    let disposed=0;
    map.addEventListener("dispose",()=>disposed++);
    fit.dispose();fit.dispose();
    assert.equal(disposed,1);
    assert.equal(art.visible,false);
    assert.equal(art.material,original);
  }
  restore();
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

test("Sentinel 44 validates the same slots and keeps the stock guard independent",()=>{
  assert.equal(transportId,"review-tactical-44");
  assert.equal(pickupPatrol(transportId).unit,"44");
  assert.equal(streetPackage(transportId),undefined);
  for(const {patrol} of combinations()){
    assert.deepEqual(parse({patrol},transportId).parts.patrol,patrol);
    assert.equal(needsCrewEquipment(transportId,patrol),false);
    assert.equal(parse({patrol:{...patrol,policeGuard:true}},transportId),undefined);
  }
  for(const bad of [{policeGraphics:true,graphics:false},{policeLightbar:true,lightbar:false},{role:"swat"}])
    assert.equal(parse({patrol:{...fullPatrol,...bad}},transportId),undefined);
});

test("the transport keeps all four markings on their hinges and isolates the two units",{
  skip:!process.env.AVENSKY_TACTICAL_GLB,
},async()=>{
  const {scene}=await loadVehicleGeometry(await readFile(process.env.AVENSKY_TACTICAL_GLB));
  const first=scene.clone(true),second=scene.clone(true);
  const reset=prepareValleySurfaces(first,true),restore=prepareValleySurfaces(second,true);
  const other=mountValleyAppearance(second,valleyPolice,true);
  const doors=["Door_FL","Door_FR","Door_RL","Door_RR"];
  const prints=["Body",...doors].map(name=>{
    const panel=first.getObjectByName("Marking_"+name);
    assert.equal(panel.parent,first.getObjectByName(name));
    assert.equal(panel.parent,first.getObjectByName("Armor_"+name).parent);
    assert.equal(panel.visible,false);
    return panel;
  });
  const glass=[];
  first.traverse(n=>{if(n.material?.userData.cabinWindow)glass.push(n);});
  assert.equal(glass.length,5);
  const stock=prints[0].material;
  for(const {graphics,lightbar,guard,patrol} of combinations()){
    const paint=applyTrialPaint(first,transportId,transportKit.paint);
    const fit=mountValleyAppearance(first,patrol,true);
    const art=prints[0].material;
    for(const panel of prints){
      assert.equal(panel.visible,!!graphics);
      assert.equal(panel.material,art);
      assert.equal(second.getObjectByName(panel.name).material.map.offset.y,.5);
      assert.notEqual(second.getObjectByName(panel.name).material,art);
    }
    assert.equal(art.map.offset.y,graphics===2 ? .5 : 0);
    assert.equal(stock.map.offset.y,0);
    assert.equal(first.getObjectByName("Bumper2").visible,guard);
    assert.ok(first.getObjectByName("Bumper1").visible);
    assert.equal(first.getObjectByName("Lightbar").visible,!!lightbar);
    assert.equal(fit.update(.6,true,false),!!lightbar);
    assert.equal(fit.update(.6,true,true),false);
    for(const name of ["Body",...doors]){
      const key="Armor_"+name;
      assert.equal(first.getObjectByName(key).material.color.getHexString(),"f4f6f2");
      assert.equal(second.getObjectByName(key).material.color.getHexString(),"586269");
    }
    fit.dispose();
    paint();
    for(const panel of prints){
      assert.equal(panel.visible,false);
      assert.equal(panel.material,stock);
    }
  }
  other.dispose();
  restore();
  reset();
});

for(const [id,kit] of [[valleyId,valleyKit],[transportId,transportKit]])
test(kit.label+" previews, applies and discards equipment per owned copy",async()=>{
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
    assert.equal(lawClass({id:id,group:id===transportId?"Trucks":"SUVs",access:"trial"}),"Patrol");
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
    await show(false);
    assert.equal(get("[data-border-set]"),null);
    await show(true);
    await copy(1);
    assert.equal(get("[aria-label='Body tint']").value,kit.stock);
    assert.match(get(".street-kit summary").textContent,new RegExp('Border Patrol · '+kit.label));
    await click(".street-kit summary");
    const cards=[...document.querySelectorAll(".street-kit .kit-card")];
    assert.equal(cards.length,9);
    if(id===transportId){
      assert.match(get("[data-police-set]").textContent,/SWAT kit/);
      assert.match(get("[data-border-part=guard]").textContent,/Grille guard/);
    }
    for(const card of cards)assert.ok(card.hasAttribute("aria-pressed") && card.querySelector(".vehicle-choice-art svg"));
    const originalPortrait=portrait;
    await click("[data-border-set]");
    assert.deepEqual(shown.parts.patrol,fullPatrol);
    assert.equal(shown.paint.color,kit.paint.color);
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
    assert.equal(shown.paint.color,kit.policePaint.color);
    await click("[data-street-apply]");
    assert.notEqual(portrait,originalPortrait);
    assert.deepEqual(saved.parts.patrol,mixed);
    assert.equal(writes().length,1);
    assert.deepEqual(parseStreetLook(localStorage.getItem(writes()[0]),id),saved);
    await click("[data-border-clear]");
    assert.equal(shown.parts.patrol,undefined);
    assert.equal(shown.paint.color,kit.policePaint.color);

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
    assert.equal(saved.paint.color,kit.paint.color);
    if(id===transportId)assert.equal(get(".service-kit"),null);
    else {
      await click(".service-kit summary");
      for(const service of valleyServices){
        const selector="[data-service-set="+service.id+"]";
        assert.ok(get(selector).querySelector("svg"));
        await click(selector);
        assert.equal(get(selector).getAttribute("aria-pressed"),"true");
        assert.deepEqual(shown.parts.patrol,servicePatrol(service));
        assert.deepEqual(saved.parts.patrol,fullPatrol);
        await click("[data-street-discard]");
        assert.deepEqual(shown,saved);
      }
      await click("[data-service-set=animal]");
      await click("[data-service-bar=amber]");
      assert.equal(shown.parts.patrol.lightbar,false);
      await click("[data-street-apply]");
      assert.equal(saved.parts.patrol.service,"animal");
      assert.deepEqual(parseStreetLook(localStorage.getItem(writes()[1]),id),saved);
      await copy(1);
      assert.deepEqual(shown,factoryStreet);
      await copy(2);
      assert.equal(shown.parts.patrol.service,"animal");
      await click("[data-street-reset]");
      await click("[data-street-apply]");
      assert.deepEqual(saved,factoryStreet);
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
