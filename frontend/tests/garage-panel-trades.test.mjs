import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from "three";
import { servicePatch } from "../src/vehicles/cosmetics/workPrint.ts";
import { workChoice, workServices } from "../src/vehicles/cosmetics/workServices.ts";
import { factoryStreet, parseStreetLook, pickupBed } from "../src/vehicles/cosmetics/streetParts.ts";
import { equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { mountTradeGear } from "../src/vehicles/tools/tradeGear.ts";
import { mountLandscaping } from "../src/vehicles/tools/landscapeKit.ts";

const van="stage-van", tall="review-sprinter-2006", ford="review-cars3-ford-f-150-raptor";
const trades=[[van,"plumbing"],[van,"pest-control"],[tall,"electrician"],[tall,"hvac"]];

test("trade identities and saved personal art stay local to compatible vehicles",()=>{
  const print={art:"rodeo-rose",crop:"diamond"};
  for(const [id,service] of trades){
    const selected={...print,service};
    assert.deepEqual(workChoice(id,JSON.parse(JSON.stringify(selected))),selected);
    for (const other of [ford,van,tall,"stage-heavy-truck-03"].filter(k=>k!==id))
      assert.deepEqual(workChoice(other,selected),print);
    assert.ok(workServices(id).find(s=>s.id===service && s.equipment));
  }
  assert.deepEqual(workServices(van).filter(s=>s.equipment).map(s=>s.id),["plumbing","pest-control"]);
  assert.equal(workServices(tall).filter(s=>s.equipment).length,2);
});

test("landscaping and a cover replace each other in one draft and preserve previous saves",()=>{
  const read=(parts,id=ford)=>parseStreetLook(JSON.stringify({...factoryStreet,parts}),id);
  const original={...factoryStreet.parts,lowered:true,rims:"bronze"};
  const covered=pickupBed(original,"cover");
  const load=pickupBed(covered,"landscaping");
  assert.deepEqual(load,{...original,landscaping:true});
  assert.deepEqual(read(load).parts,load);
  assert.deepEqual(pickupBed(load,"cover"),covered);
  assert.deepEqual(pickupBed(load,"landscaping"),original);
  assert.deepEqual(read(covered).parts,covered);
  assert.equal(read(load,"review-tacoma-single-cab"),undefined);
  for (const patch of [{cover:true},{landscaping:false},{landscaping:1},{payload:"other"}])
    assert.equal(read({...load,...patch}),undefined);
  assert.equal(mountLandscaping(new Group(),ford),undefined);
});

test("two landscaping loads share only the immutable resources and free them once",()=>{
  const root=new Group(),host=new Group();
  host.name="F150_Single_Cab";
  root.add(host);
  for(const [name,vertices,indices] of [["F150_Graphite",67722,195867],["F150_Body",35636,157620],["F150_Smoke_Glass",2846,10410]]){
    const mesh=new Mesh();
    mesh.name=name;
    mesh.geometry.setAttribute("position",new Float32BufferAttribute(new Float32Array(vertices*3),3));
    mesh.geometry.setIndex(new Array(indices).fill(0));
    host.add(mesh);
  }
  const other=root.clone(),a=mountLandscaping(root,ford),b=mountLandscaping(other,ford);
  assert.ok(a && b);
  assert.equal(mountLandscaping(root,ford),undefined);
  assert.equal(a.group.children.length,2);
  let releases=0;
  for(const [i,mesh] of a.group.children.entries()){
    const copy=b.group.children[i];
    assert.notEqual(mesh,copy);
    for(const key of ["geometry","material"]){
      assert.equal(mesh[key],copy[key]);
      mesh[key].addEventListener("dispose",()=>releases++);
    }
  }
  a.group.position.y=1;
  assert.equal(b.group.position.y,0);
  a.dispose();a.dispose();
  assert.equal(releases,0);
  assert.equal(b.group.parent,other.children[0]);
  b.dispose();b.dispose();
  assert.equal(releases,4);
});

// Minimal signature fixtures exercise guards and lifecycle in public CI.
// The private tests below also use the full donor and the real panel search.
function fixture(id) {
  const root=new Group();
  function part(name,n,count,points) {
    const g=new BufferGeometry();
    const pos=new Float32BufferAttribute(new Float32Array(3*n),3);
    for(const [i,x,y,z] of points)pos.setXYZ(i,x,y,z);
    g.setAttribute("position",pos);
    g.setIndex(new Array(count).fill(0));
    const mesh=new Mesh(g);
    mesh.name=name;
    root.add(mesh);
  }
  if(id===van)part("Van01_Van01_0",3826,9831,[[911,.406133,2.153027,-2.370885],[898,-.733238,2.079148,.912611]]);
  else {
    part("Carrosserie",7319,22656,[[3552,-.529388,2.599883,-2.488133],[5298,.605374,2.581962,.436808]]);
    part("Interieur",4909,16590,[[305,.64184,.513246,-2.870972]]);
  }
  return root;
}

for(const [id,service] of trades)test(service+" obeys fit, framing, copy isolation and release limits",()=>{
  const root=fixture(id), other=root.clone();
  assert.equal(mountTradeGear(root,id,"public-works"),undefined);
  assert.equal(mountTradeGear(new Group(),id,service),undefined);
  root.children[0].scale.y=1.001;
  assert.equal(mountTradeGear(root,id,service),undefined);
  root.children[0].scale.y=1;
  other.position.set(2,1,-6);
  other.scale.setScalar(.31);
  other.rotation.y=1.3;
  const a=mountTradeGear(root,id,service), b=mountTradeGear(other,id,service);
  assert.ok(a && b);
  assert.equal(mountTradeGear(root,id,service),undefined);
  const meshes=a.group.children;
  assert.equal(meshes.length,3);
  let triangles=0, released=0;
  for(const [i,m] of meshes.entries()){
    assert.equal(m.geometry,b.group.children[i].geometry);
    assert.equal(m.material,b.group.children[i].material);
    assert.equal(m.material.map,null);
    m.geometry.addEventListener("dispose",()=>released++);
    m.material.addEventListener("dispose",()=>released++);
    triangles+=m.geometry.index.count/3;
  }
  assert.ok(triangles>0 && triangles<10000);
  const lid=a.group.getObjectByName("Tool case lid");
  const limit=equipmentBounds(new Box3(new Vector3(-1,0,-4),new Vector3(1,2.2,3)),id);
  for(let i=0;i<=20;i++){
    a.set(i/20);
    assert.ok(limit.containsBox(new Box3().setFromObject(a.group,true)));
  }
  assert.ok(lid.rotation.x>1.4);
  assert.equal(Math.abs(b.group.getObjectByName(lid.name).rotation.x),0);
  a.set(NaN);assert.equal(lid.rotation.x,0);
  a.set(1);a.dispose();a.dispose();
  assert.equal(lid.rotation.x,0);
  assert.equal(a.group.parent,null);
  assert.equal(released,0);
  b.dispose();b.dispose();
  assert.equal(released,meshes.length*2);
});

for(const [id,path] of [[van,process.env.AVENSKY_WORK_VAN_GLB],[tall,process.env.AVENSKY_SPRINTER_GLB]]) {
  if(!path)continue;
  test(id+" fits both signs and each tool assembly after the real finish pass",async()=>{
    const {loadVehicleGeometry}=await import("../scripts/load-vehicle-geometry.mjs");
    const {prepareTrialSurfaces}=await import("../src/vehicles/tools/trialSurfaces.ts");
    const {workPanels}=await import("../src/vehicles/cosmetics/workPanel.ts");
    const {scene}=await loadVehicleGeometry(await readFile(path));
    const reset=prepareTrialSurfaces(id,scene);
    const panels=workPanels(scene,id);
    assert.deepEqual(panels.map(p=>p.side),[1,-1]);
    const [a,b]=panels.map(servicePatch);
    assert.equal(a.span,-b.span);
    assert.equal(a.center.y,b.center.y);
    assert.equal(a.center.z,b.center.z);
    for(const service of workServices(id).filter(s=>s.equipment)){
      const load=mountTradeGear(scene,id,service.id);
      assert.ok(load);
      load.set(1);
      load.dispose();
    }
    reset();
  });
}
