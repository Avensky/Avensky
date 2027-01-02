import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { auditF150Bed } from "./helpers/f150-bed-clearance.mjs";
import { crewFits, includeCrewPatrolBounds } from "../src/vehicles/cosmetics/crewPatrolFit.ts";
import { crewEquipment, needsCrewEquipment } from "../src/vehicles/cosmetics/crewEquipment.ts";
import { hidePickupProps, pickupEquipment, togglePickupProp } from "../src/vehicles/cosmetics/pickupEquipment.ts";
import { coloradoPatrolId as z71, centennialPatrolId as silverado, crewPatrolId as crew,
  fullPatrol, pickupPatrol } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { factoryStreet, parseStreetLook, streetPackage } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { mountPickupPatrol } from "../src/vehicles/tools/borderPatrol.ts";
import { fitStreetGrille } from "../src/vehicles/tools/streetGrille.ts";

const trucks=[[z71,"Canyon 71",["spots","cargo","steps"]],[silverado,"Summit 18",["rack","spare","winch","steps"]],[crew,"Ridge 62",[]]];

function fixture(id) {
  const fit=crewFits.get(id);
  const root=new Group(), shell=new Group();
  shell.name=fit.shell;
  root.add(shell);
  function add(parent,name,count) {
    const node=count ? new Mesh(undefined,new MeshStandardMaterial({name:fit.paint})) : new Group();
    if(count)node.geometry.setAttribute("position",new Float32BufferAttribute(3*count,3));
    node.name=name;
    parent.add(node);
    return node;
  }
  for (const [name,[count]] of Object.entries(fit.panels)) add(shell,name,count);
  if (id===crew) {
    const bumper=add(shell,"F150_Graphite",67873);
    bumper.material.name="Graphite";
    bumper.geometry.setIndex(Array(197391).fill(0));
  }
  for (const socket of [fit.rack,fit.bumper]) if (socket) {
    const group=add(shell,socket.group);
    group.position.set(0,socket.y,socket.z);
    add(group,socket.mesh,socket.vertices);
  }
  for(const {node} of pickupEquipment(id))if(!root.getObjectByName(node))add(shell,node);
  return root;
}

function sockets(root,id,removed) {
  root.updateMatrixWorld(true);
  const fit=crewFits.get(id);
  const [foot,,z]=fit.rack && !removed.includes(id===z71?"spots":"rack") ? fit.rack.bar : fit.roof;
  const {x,y}=removed.includes("winch") ? fit.bumper.bare : fit.guard;
  const body=[];
  root.traverseVisible(node=>{if(node.isMesh)body.push(node);});
  const kit=mountPickupPatrol(root,id,fullPatrol);
  assert.ok(kit);
  const bounds=name=>new Box3().setFromObject(root.getObjectByName(name),true);
  const roof=bounds("Patrol lightbar"), guard=bounds("Border brush guard");
  for(const s of [-1,1]) {
    const top=new Raycaster(new Vector3(s*foot,3,z),new Vector3(0,-1,0)).intersectObjects(body,false)[0];
    const front=new Raycaster(new Vector3(s*x,y,4),new Vector3(0,0,-1)).intersectObjects(body,false)[0];
    assert.ok(top.point.y>roof.min.y && top.point.y-roof.min.y<.025,"Roof clamp "+top.point.y+" at "+roof.min.y);
    assert.ok(front.point.z>guard.min.z && front.point.z-guard.min.z<.025,"Guard foot "+front.point.z+" at "+guard.min.z);
    const door=new Raycaster(new Vector3(s*2,fit.base+.46,fit.door),new Vector3(-s,0,0)).intersectObjects(body,false)[0];
    assert.ok(Object.hasOwn(fit.panels,door.object.name) && Math.abs(door.point.x)>fit.edge);
  }
  kit.dispose();
}

function labelsFor(t) {
  const original=globalThis.document, labels=[];
  globalThis.document={createElement:()=>({getContext:()=>new Proxy({fillText:text=>labels.push(text)},
    {get:(target,prop)=>target[prop]??(()=>{})})})};
  t.after(()=>{ if(original)globalThis.document=original;else delete globalThis.document; });
  return labels;
}

function check(t,id,root,real=false) {
  const labels=labelsFor(t);
  const profile=pickupPatrol(id),fit=crewFits.get(id), equipment=pickupEquipment(id);
  const bed=real && id===crew ? auditF150Bed(root,{crew:true}) : undefined;
  if (bed) assert.equal(bed.cases.length,24);
  const materials=new Map();
  root.traverse(node=>{if(node.isMesh)materials.set(node,node.material);});
  const copy=root.clone(true);
  const restore=applyTrialPaint(root,id,profile.paint);
  if(real)assert.equal([...materials].filter(([node,m])=>node.material!==m).length,id===z71 ? 5 : id===crew ? 1 : 3);
  const paint=new Map([...materials.keys()].map(node=>[node,node.material]));
  for(let row=0;row<2**equipment.length;row++){
    const removed=equipment.filter((_,i)=>row&(1<<i)).map(item=>item.slot);
    const undo=hidePickupProps(root,id,removed);
    for (const {node,slot} of equipment) assert.equal(root.getObjectByName(node).visible,!removed.includes(slot));
    if(real && (row===0 || row===2**equipment.length-1))sockets(root,id,removed);
    for (let mask=0;mask<8;mask++) {
      const parts={graphics:!!(mask&1),guard:!!(mask&2),lightbar:!!(mask&4)};
      labels.length=0;
      const kit=mountPickupPatrol(root,id,parts);
      if (!mask) {assert.equal(kit,undefined);continue;}
      assert.ok(kit);
      assert.equal(mountPickupPatrol(root,id,fullPatrol),undefined);
      assert.equal(!!root.getObjectByName("Patrol lightbar"),parts.lightbar);
      assert.equal(!!root.getObjectByName("Border brush guard"),parts.guard);
      assert.equal(labels.filter(label=>label==="BP "+profile.unit).length,parts.graphics?2:0);
      if (bed && mask===7) assert.deepEqual(auditF150Bed(root,{crew:true}),bed,"Ridge 62 changed the stock bed");
      for(const name of Object.keys(fit.panels)){
        const mesh=root.getObjectByName(name);
        assert.equal(mesh.material!==paint.get(mesh),parts.graphics);
        assert.equal(mesh.material.map,materials.get(mesh).map);
        assert.equal(mesh.material.color.getHexString(),profile.paint.color.slice(1));
        assert.equal(copy.getObjectByName(name).material,materials.get(mesh));
        if(parts.graphics){
          const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <color_fragment>"};
          mesh.material.onBeforeCompile(shader,{});
          assert.ok(shader.uniforms.borderArt.value.isCanvasTexture);
        }
      }
      assert.equal(kit.update(0,true,false),parts.lightbar);
      if (parts.lightbar) {
        const red=root.getObjectByName("Patrol red"), blue=root.getObjectByName("Patrol blue");
        assert.ok(red.material.opacity>blue.material.opacity);
        kit.update(1/3,true,false);
        assert.ok(red.material.opacity<blue.material.opacity);
        assert.equal(kit.update(0,true,true),false);
        assert.equal(red.material.opacity,blue.material.opacity);
        kit.update(0,false,false);
        assert.ok(!red.visible && !blue.visible);
      }
      kit.dispose();
      kit.dispose();
      assert.equal(root.getObjectByName("Border Patrol"),undefined);
      for(const name of Object.keys(fit.panels))assert.equal(root.getObjectByName(name).material,paint.get(root.getObjectByName(name)));
    }
    undo();
    for(const {node} of equipment)assert.equal(root.getObjectByName(node).visible,true);
  }
  restore();
  if (bed) assert.deepEqual(auditF150Bed(root,{crew:true}),bed,"Removing Ridge 62 changed the stock bed");
  for(const [node,m] of materials)assert.equal(node.material,m);
  if(fit.rack){
    root.getObjectByName(fit.rack.group).position.y+=.02;
    assert.equal(mountPickupPatrol(root,id,fullPatrol),undefined);
  }
}

function policeFixture() {
  const source=new Group();
  for (const [group,materials] of [
    ["CrewPoliceGuard",[["CrewGuardFrame",2828,7206],["CrewGuardMount",887,1536]]],
    ["CrewPoliceLightbar",[["CrewBarHousing",2779,4782],["CrewBarPads",442,768],
      ["CrewLensRed",2525,3921],["CrewLensBlue",2543,3804],["CrewBarOptics",228,1176]]],
  ]) {
    const part=new Group();
    part.name=group;
    for (const [name,n,count] of materials) {
      const mesh=new Mesh(undefined,new MeshStandardMaterial({name}));
      mesh.name=name+"Part";
      mesh.geometry.setAttribute("position",new Float32BufferAttribute(3*n,3));
      mesh.geometry.setIndex(Array(count).fill(0));
      part.add(mesh);
    }
    source.add(part);
  }
  return source;
}

function lenses(root) {
  const result={};
  root.traverse(node=>{
    if (node.isMesh && /^CrewLens(Red|Blue)$/.test(node.material.name)) result[node.material.name]=node.material;
  });
  return [result.CrewLensRed,result.CrewLensBlue];
}

function checkPolice(t,root,source) {
  const labels=labelsFor(t), stock=root.getObjectByName("F150_Body").material;
  const original=lenses(source), initial=original.map(m=>m.emissiveIntensity);
  const envelope=new Box3(new Vector3(-1.23,0,-3.02),new Vector3(1.23,1.937,3.017));
  includeCrewPatrolBounds(envelope,crew);
  for (const graphics of [0,1,2]) for (const guard of [0,1,2]) for (const bar of [0,1,2]) {
    const parts={graphics:!!graphics,guard:!!guard,lightbar:!!bar,...(graphics===2 && {policeGraphics:true}),
      ...(guard===2 && {policeGuard:true}),...(bar===2 && {policeLightbar:true})};
    assert.equal(needsCrewEquipment(crew,parts),guard===2 || bar===2);
    labels.length=0;
    const kit=mountPickupPatrol(root,crew,parts,source);
    assert.equal(!!kit,!!(graphics || guard || bar));
    if (!kit) continue;
    assert.equal(mountPickupPatrol(root,crew,parts,source),undefined);
    assert.equal(labels.filter(text=>text==="BP 62").length,graphics===1?2:0);
    assert.equal(labels.filter(text=>text==="POLICE").length,graphics===2?2:0);
    assert.equal(labels.filter(text=>text==="62").length,graphics===2?2:0);
    for (const [name,enabled] of [["Border brush guard",guard===1],["Patrol lightbar",bar===1],
      ["CrewPoliceGuard",guard===2],["CrewPoliceLightbar",bar===2]]) {
      const node=root.getObjectByName(name);
      assert.equal(!!node,enabled,name);
      if (node) assert.ok(envelope.containsBox(new Box3().setFromObject(node,true)),name);
    }
    assert.equal(kit.update(0,true,false),!!bar);
    let released=0;
    if (bar===2) {
      const [red,blue]=lenses(root);
      assert.notEqual(red,original[0]);
      assert.notEqual(blue,original[1]);
      red.addEventListener("dispose",()=>released++);
      blue.addEventListener("dispose",()=>released++);
      assert.ok(red.emissiveIntensity>blue.emissiveIntensity);
      kit.update(1/3,true,false);
      assert.ok(red.emissiveIntensity<blue.emissiveIntensity);
      assert.equal(kit.update(0,true,true),false);
      assert.ok(red.emissiveIntensity>0 && red.emissiveIntensity===blue.emissiveIntensity);
      assert.equal(kit.update(0,false,false),false);
      assert.equal(red.emissiveIntensity+blue.emissiveIntensity,0);
    }
    kit.dispose();
    kit.dispose();
    assert.equal(released,bar===2?2:0);
    assert.equal(kit.update(0,true,false),false);
    assert.equal(root.getObjectByName("F150_Body").material,stock);
    assert.equal(root.getObjectByName("Border Patrol"),undefined);
    assert.deepEqual(original.map(m=>m.emissiveIntensity),initial);
  }
}

test("Raptor crew fits donor or Ridge parts independently, preserving paint and parked copies",t=>{
  const root=fixture(crew), source=policeFixture();
  checkPolice(t,root,source);
  const parts={graphics:false,guard:true,lightbar:true,policeGuard:true,policeLightbar:true};
  assert.equal(mountPickupPatrol(root,crew,parts),undefined);
  assert.equal(mountPickupPatrol(fixture(z71),z71,parts,source),undefined);
  const pending=mountPickupPatrol(root,crew,{...parts,policeLightbar:undefined});
  assert.ok(root.getObjectByName("Patrol lightbar"));
  assert.equal(root.getObjectByName("Border brush guard"),undefined);
  pending.dispose();
  const parked=fixture(crew);
  const first=mountPickupPatrol(root,crew,parts,source);
  const second=mountPickupPatrol(parked,crew,parts,source);
  first.update(0,true,false);
  assert.ok(lenses(parked).every(m=>m.emissiveIntensity===0));
  first.dispose();
  second.update(0,true,true);
  assert.ok(lenses(parked).every(m=>m.emissiveIntensity>0));
  second.dispose();
});

test("crew patrol hardware follows its supports and stops flashing when unseated",()=>{
  const source=policeFixture(), root=fixture(crew), body=root.getObjectByName("F150_Body");
  const parts={graphics:false,guard:true,lightbar:true,policeGuard:true,policeLightbar:true};
  const mount=()=>mountPickupPatrol(root,crew,parts,source);
  body.position.y=.02;
  assert.equal(mount(),undefined);
  body.position.y=0;
  const kit=mount(), guard=root.getObjectByName("CrewPoliceGuard"), bar=root.getObjectByName("CrewPoliceLightbar");
  const pad=bar.getObjectByName("CrewBarPadsPart");
  const check=(front,roof)=>{
    assert.equal(kit.update(0,true,false),roof);
    assert.equal(guard.visible,front);
    assert.equal(bar.visible,roof);
    assert.ok(lenses(root).every(m=>(m.emissiveIntensity>0)===roof));
  };
  check(true,true);
  pad.position.z=.02;
  check(true,false);
  pad.position.z=0;
  guard.rotation.x=.3;
  check(false,true);
  guard.rotation.x=0;
  const bumper=root.getObjectByName("F150_Graphite");
  bumper.position.z=-.04;
  check(false,true);
  bumper.position.z=0;
  check(true,true);
  body.visible=false;
  check(false,false);
  body.visible=true;
  const shell=body.parent;
  body.removeFromParent();
  check(false,false);
  shell.add(body);
  check(true,true);
  kit.dispose();

  bumper.visible=false;
  const barOnly=mount();
  assert.equal(root.getObjectByName("CrewPoliceGuard"),undefined);
  assert.equal(barOnly.update(0,true,false),true);
  barOnly.dispose();
  bumper.visible=true;
  const mixed=mountPickupPatrol(root,crew,{...parts,policeGuard:undefined},source);
  bumper.removeFromParent();
  assert.equal(mixed.update(0,true,false),true);
  assert.equal(root.getObjectByName("Border brush guard").visible,false);
  shell.add(bumper);
  mixed.update(0,true,false);
  assert.equal(root.getObjectByName("Border brush guard").visible,true);
  mixed.dispose();

  source.getObjectByName("CrewLensRedPart").removeFromParent();
  const guardOnly=mount();
  assert.ok(root.getObjectByName("CrewPoliceGuard"));
  assert.equal(root.getObjectByName("CrewPoliceLightbar"),undefined);
  assert.equal(guardOnly.update(0,true,false),false);
  guardOnly.dispose();
  source.getObjectByName("CrewGuardMountPart").scale.x=2;
  assert.equal(mount(),undefined);
});

test("Raptor preview covers both kits without shrinking larger models or reframing other cabs",()=>{
  const stock=new Box3(new Vector3(-1.23,0,-3.02),new Vector3(1.23,1.937,3.017));
  const box=stock.clone();
  includeCrewPatrolBounds(box,"review-cars3-ford-f-150-raptor");
  assert.deepEqual(box,stock);
  includeCrewPatrolBounds(box,crew);
  assert.ok(box.containsPoint(new Vector3(0,2.054,3.241)));
  box.max.set(1.23,2.5,3.5);
  includeCrewPatrolBounds(box,crew);
  assert.deepEqual(box.max.toArray(),[1.23,2.5,3.5]);
});

if(process.env.AVENSKY_RAPTOR_EQUIPMENT_GLB) {
  for (const key of ["AVENSKY_RAPTOR_CREW_GLB","AVENSKY_RAPTOR_CREW_DISTANCE_GLB"]) {
    test(key+" shares the release police pack across all 27 choices",async t=>{
      const bytes=await readFile(process.env.AVENSKY_RAPTOR_EQUIPMENT_GLB);
      assert.equal(bytes.length,crewEquipment.size);
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      assert.equal(Buffer.from(digest).toString("hex"),crewEquipment.sha256);
      const {scene:source}=await loadVehicleGeometry(bytes);
      const {scene}=await loadVehicleGeometry(await readFile(process.env[key]));
      const restore=prepareTrialSurfaces(crew,scene);
      try { checkPolice(t,scene,source); } finally { restore(); }
    });
  }
}

for (const [id,label,slots] of trucks) {
  test(label+" accepts only fitted props and preserves independent patrol choices",t=>{
    assert.equal(pickupPatrol(id).label,label);
    assert.equal(streetPackage(id),undefined);
    assert.deepEqual(pickupEquipment(id).map(item=>item.slot),slots);
    const read=patch=>parseStreetLook(JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,patrol:fullPatrol,...patch}}),id);
    for (const bad of [[],["steps","steps"],["CEN_Suspension"],["power"],null,"cargo"])assert.equal(read({removed:bad}),undefined);
    assert.equal(read({turbos:true}),undefined);
    for (const slot of ["rack","steps","spare","spots","cargo","winch"])assert.equal(!!read({removed:[slot]}),slots.includes(slot));
    assert.deepEqual(togglePickupProp(["winch","rack","spare"],"spare"),["winch"]);
    check(t,id,fixture(id));
  });
}
for(const [id,key] of [[z71,"AVENSKY_COLORADO_GLB"],[silverado,"AVENSKY_CENTENNIAL_GLB"],
  [crew,"AVENSKY_RAPTOR_CREW_GLB"],[crew,"AVENSKY_RAPTOR_CREW_DISTANCE_GLB"]]){
  if(process.env[key])test(key+" has measured sockets with and without stock props",async t=>{
    const {scene}=await loadVehicleGeometry(await readFile(process.env[key]));
    const restore=prepareTrialSurfaces(id,scene);
    try {
      check(t,id,scene,true);
      const grille=scene.getObjectByName("Street grille");
      assert.equal(!!grille,id===crew);
      if (grille) {
        assert.equal(grille.parent.name,"F150_Graphite");
        assert.equal(fitStreetGrille(crew,scene),undefined);
        scene.updateMatrixWorld(true);
        for(const x of [-.48,0,.48]) for(const y of [.936,.963,.99,1.017,1.044]){
          const hit=new Raycaster(new Vector3(x,y,3.5),new Vector3(0,0,-1)).intersectObject(grille)[0];
          assert.ok(hit && Math.abs(hit.point.z-(2.978-.179*(x+.006)**2))<.002);
        }
      }
    } finally { restore(); }
    assert.equal(scene.getObjectByName("Street grille"),undefined);
    if(id===crew){
      const pos=scene.getObjectByName("F150_Graphite").geometry.attributes.position;
      const center=pos.count===39671?6336:21860;
      pos.setZ(center,pos.getZ(center)+.02);
      assert.equal(fitStreetGrille(crew,scene),undefined,"a moved insert must be remeasured");
    }
  });
}
