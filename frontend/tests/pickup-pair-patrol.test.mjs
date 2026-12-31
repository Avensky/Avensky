import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {Float32BufferAttribute, Group, Mesh, MeshStandardMaterial} from "three";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {f450PatrolId as ford, trxPatrolId as ram, fullPatrol, pickupPatrol} from "../src/vehicles/cosmetics/pickupPatrol.ts";
import {factoryStreet, parseStreetLook, streetPackage, streetPickup, streetSlotsFor} from "../src/vehicles/cosmetics/streetParts.ts";
import {applyTrialPaint} from "../src/vehicles/cosmetics/trialFinish.ts";
import {mountPickupPatrol} from "../src/vehicles/tools/borderPatrol.ts";

function truck(id) {
  const root=new Group();
  function group(parent,name,...position) {
    const g=Object.assign(new Group(),{name});
    if(position.length)g.position.set(...position);
    parent.add(g);
    return g;
  }
  function panel(parent,name,count,slot) {
    const m=new Mesh(undefined,new MeshStandardMaterial({name:slot}));
    m.name=name;
    m.geometry.setAttribute("position",new Float32BufferAttribute(count*3,3));
    parent.add(m);
  }
  if (id===ford) {
    const cab=group(root,"F450_Platinum");
    panel(cab,"F450_Body",6710,"Street_Paint");
    panel(group(cab,"Tailgate"),"Tailgate_Shell",691,"Street_Paint");
    panel(group(cab,"F450_Bumper_Front",0,.726,2.987),"Front_Guard",2502,"Graphite");
    panel(group(cab,"F450_Spare_Rack",0,2.0857,.189),"Rack_Frame",1899,"Graphite");
  } else {
    const cab=group(root,"TRX_Crew_Cab");
    for(const [name,count] of [["TRX_Body",13549],["TRX_Hood",1553],["TRX_Tailgate",1158]])
      panel(cab,name,count,"TRX_Paint");
    for(const [side,s] of [["Left",1],["Right",-1]]) {
      group(cab,"Socket_Roof"+side,s*.47,1.99381,.21);
      group(cab,"Socket_BrushGuard"+side,s*.48,.755,2.79961);
    }
  }
  return root;
}

function check(t,root,id) {
  const original=globalThis.document, labels=[];
  globalThis.document={createElement:()=>({getContext:()=>new Proxy({fillText:label=>labels.push(label)},
    {get:(target,key)=>target[key]??(()=>{})})})};
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  const heavy=id===ford, copy=root.clone(true);
  const profile=pickupPatrol(id), panel=heavy?"F450_Body":"TRX_Body";
  const body=root.getObjectByName(panel);
  const originals=new Map();
  root.traverse(m=>{if(m.isMesh)originals.set(m,m.material);});
  assert.equal(mountPickupPatrol(root,heavy?ram:ford,fullPatrol),undefined);
  const restore=applyTrialPaint(root,id,profile.paint);
  assert.equal([...originals].filter(([node,material])=>node.material!==material).length,heavy?2:3);
  const paint=body.material;
  for (let i=0;i<8;i++) {
    const parts={graphics:!!(i&1),guard:!!(i&2),lightbar:!!(i&4)};
    const kit=mountPickupPatrol(root,id,parts);
    if (!i) { assert.equal(kit,undefined); continue; }
    assert.ok(kit);
    assert.equal(mountPickupPatrol(root,id,parts),undefined);
    assert.equal(copy.getObjectByName(panel).material,originals.get(body));
    assert.equal(copy.getObjectByName("Border Patrol"),undefined);
    assert.equal(body.material!==paint,parts.graphics);
    assert.equal(body.material.color.getHexString(),profile.paint.color.slice(1));
    const frame=root.getObjectByName("Border Patrol");
    assert.equal(!!frame.getObjectByName(heavy?"BP45_BrushGuard":"Mesa brush guard"),parts.guard);
    let meshes=0, released=0;
    frame.traverse(m=>{
      if (!m.isMesh)return;
      meshes++;
      m.geometry.addEventListener("dispose",()=>released++);
      m.material.addEventListener("dispose",()=>released++);
    });
    assert.equal(meshes,(parts.guard ? heavy?4:1 : 0)+(parts.lightbar ? heavy?4:3 : 0));
    if (parts.graphics) {
      assert.equal(labels.filter(x=>x==="BP "+profile.unit).length,2);
      labels.length=0;
      const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <color_fragment>"};
      body.material.onBeforeCompile(shader,{});
      const art=shader.uniforms[heavy?"bpSheet":"trxArt"].value;
      art.addEventListener("dispose",()=>released++);
      assert.ok(shader.fragmentShader.includes("texture2D("));
    }
    assert.equal(kit.update(0,true,false),parts.lightbar);
    if (heavy && parts.guard) {
      const mount=root.getObjectByName("F450_Bumper_Front");
      const brush=frame.getObjectByName("BP45_BrushGuard");
      for (const attached of [false,true]) {
        mount.visible=attached;
        kit.update(0,true,false);
        assert.equal(brush.visible,attached);
      }
    }
    if (parts.lightbar) {
      const red=frame.getObjectByName(heavy?"BP45_Red":"Mesa red").material;
      const blue=frame.getObjectByName(heavy?"BP45_Blue":"Mesa blue").material;
      assert.ok(red.emissiveIntensity>blue.emissiveIntensity);
      kit.update(1/3,true,false);
      assert.ok(red.emissiveIntensity<blue.emissiveIntensity);
      assert.equal(kit.update(1,true,true),false);
      assert.equal(red.emissiveIntensity,blue.emissiveIntensity);
      assert.equal(kit.update(0,false,false),false);
      assert.equal(red.emissiveIntensity+blue.emissiveIntensity,0);
    }
    kit.dispose();
    kit.dispose();
    assert.equal(released,2*meshes+Number(parts.graphics));
    assert.equal(root.getObjectByName("Border Patrol"),undefined);
    assert.equal(body.material,paint);
  }
  restore();
  for (const [mesh,material] of originals) assert.equal(mesh.material,material);
  const anchor=root.getObjectByName(heavy?"F450_Spare_Rack":"Socket_RoofLeft");
  anchor.position.y+=.01;
  assert.equal(mountPickupPatrol(root,id,fullPatrol),undefined);
  assert.equal(root.getObjectByName("Border Patrol"),undefined);
  assert.equal(body.material,originals.get(body));
}

for (const [id,label] of [[ford,"Sierra 45"],[ram,"Mesa 38"]]) {
  test(label+" shares the copy editor without allowing street conversions or their audio",()=>{
    const preset=pickupPatrol(id);
    assert.equal(preset.label,label);
    assert.equal(streetPickup(id),false);
    assert.equal(streetPackage(id),undefined);
    assert.deepEqual(streetSlotsFor(id),[]);
    const valid={...factoryStreet,paint:preset.paint,parts:{...factoryStreet.parts,patrol:fullPatrol}};
    assert.deepEqual(parseStreetLook(JSON.stringify(valid),id),valid);
    for(const patch of [{turbos:true},{lowered:true},{rims:"bronze"}])
      assert.equal(parseStreetLook(JSON.stringify({...valid,parts:{...valid.parts,...patch}}),id),undefined);
  });
  test(label+" parts mount independently and restore shared resources",t=>check(t,truck(id),id));
}
for (const [id,source] of [[ford,"AVENSKY_F450_GLB"],[ram,"AVENSKY_TRX_GLB"],[ram,"AVENSKY_TRX_DISTANCE_GLB"]]) {
  if (!process.env[source])continue;
  test(source+" fitted release matches every patrol option",async t=>{
    const {scene}=await loadVehicleGeometry(await readFile(process.env[source]));
    check(t,scene,id);
  });
}
