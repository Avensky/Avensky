import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Box3, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { crewFits } from "../src/vehicles/cosmetics/crewPatrolFit.ts";
import { hidePickupProps, pickupEquipment, togglePickupProp } from "../src/vehicles/cosmetics/pickupEquipment.ts";
import { coloradoPatrolId as z71, centennialPatrolId as silverado, crewPatrolId as crew,
  fullPatrol, pickupPatrol } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { factoryStreet, parseStreetLook, streetPackage } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { mountPickupPatrol } from "../src/vehicles/tools/borderPatrol.ts";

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

function check(t,id,root,real=false) {
  const original=globalThis.document, labels=[];
  globalThis.document={createElement:()=>({getContext:()=>new Proxy({fillText:text=>labels.push(text)},
    {get:(target,prop)=>target[prop]??(()=>{})})})};
  t.after(()=>{ if(original)globalThis.document=original;else delete globalThis.document; });
  const profile=pickupPatrol(id),fit=crewFits.get(id), equipment=pickupEquipment(id);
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
  for(const [node,m] of materials)assert.equal(node.material,m);
  if(fit.rack){
    root.getObjectByName(fit.rack.group).position.y+=.02;
    assert.equal(mountPickupPatrol(root,id,fullPatrol),undefined);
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
    try { check(t,id,scene,true); } finally { restore(); }
  });
}
