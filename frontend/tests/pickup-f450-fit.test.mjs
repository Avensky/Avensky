import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {Box3,BufferGeometry,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,Texture,Vector3} from "three";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import catalog from "../scripts/staging-truck-previews.json" with {type:"json"};
import {f450PatrolId as id,fullPatrol} from "../src/vehicles/cosmetics/pickupPatrol.ts";
import {hidePickupProps} from "../src/vehicles/cosmetics/pickupEquipment.ts";
import {factoryStreet,parseStreetLook} from "../src/vehicles/cosmetics/streetParts.ts";
import {fitF450Spare} from "../src/vehicles/tools/f450Spare.ts";
import {equipmentBounds} from "../src/vehicles/tools/cargoEquipment.ts";
import {mountF450Patrol} from "../src/vehicles/tools/sierra45.ts";
import {prepareTrialSurfaces} from "../src/vehicles/tools/trialSurfaces.ts";
import {normalizedWheels} from "../src/vehicles/tools/normalizedWheels.ts";
import {stagingTestVehicle} from "../src/vehicles/stagingTestVehicles.ts";

function fixture() {
  const root=new Group();
  function group(parent,name,...xyz) {
    const node=new Group();
    node.name=name;
    if (xyz.length) node.position.set(...xyz);
    parent.add(node);
    return node;
  }
  function part(parent,name,material,n,count=0) {
    const g=new BufferGeometry();
    g.setAttribute("position",new Float32BufferAttribute(n*3,3));
    g.setIndex(Array(count).fill(0));
    const m=new Mesh(g,new MeshStandardMaterial({name:material,map:new Texture()}));
    m.name=name;
    parent.add(m);
    return m;
  }
  const cab=group(root,"F450_Platinum");
  const rack=group(cab,"F450_Spare_Rack",0,2.0857,.189);
  const frame=part(rack,"Rack_Frame","F450_Trim",1899);
  const spare=part(rack,"Rack_Spare","F450_Undertray",157,714);
  const tire=part(group(root,"Tire_Rear_Left"),"Rubber_Rear_Left","Tire_Truck",1234,7104);
  part(cab,"F450_Body","Street_Paint",6710);
  part(cab,"Tailgate_Shell","Street_Paint",691);
  part(group(cab,"F450_Bumper_Front",0,.726,2.987),"Front_Guard","F450_Trim",2502);
  const uv=new Float32BufferAttribute(157*2,2);
  for(let i=0;i<157;i++){
    const outer=i<56;
    spare.geometry.attributes.position.setXYZ(i,outer ? .447:.2,i>=140 ? .0698:.205,0);
    uv.setXY(i,outer ? .495:.35,.75);
  }
  spare.geometry.setAttribute("uv",uv);
  // Two independent islands. Most of the rail is inside the tie-down
  // footprint, but its end connects to the outer edge of the carrier.
  const indices=[];
  for (const [start,n,triangles] of [[0,509,548],[509,1390,1654]]) {
    for(let i=0;i<n;i++)frame.geometry.attributes.position.setXYZ(start+i,.14,.12,.1);
    for(let i=0;i<triangles;i++)indices.push(start,start+1+i%(n-1),start+1+(i+1)%(n-1));
  }
  frame.geometry.attributes.position.setX(1898,.62);
  frame.geometry.setIndex(indices);
  return {root,rack,frame,spare,tire};
}

test("F-450 borrows the rolling tire finish and seats the underside on the rails without editing another copy",()=>{
  const {root,frame,spare,tire}=fixture(), peer=root.clone(true);
  const floor=spare.material, old=spare.geometry, rails=frame.geometry;
  let disposed=0;
  for (const item of [old,floor,tire.material,tire.material.map,rails])
    item.addEventListener("dispose",()=>assert.fail("shared resource disposed"));
  const restore=fitF450Spare(root);
  assert.equal(spare.material,tire.material);
  assert.equal(peer.getObjectByName("Rack_Spare").material,floor);
  assert.equal(peer.getObjectByName("Rack_Spare").geometry,old);
  assert.equal(fitF450Spare(root),undefined);
  assert.notEqual(spare.geometry,old);
  assert.deepEqual(spare.geometry.attributes.uv.array,old.attributes.uv.array);
  assert.ok(Math.abs(spare.geometry.boundingBox.min.y-.08686)<1e-6);
  assert.equal(spare.geometry.attributes.position.getY(0),old.attributes.position.getY(0));
  spare.geometry.addEventListener("dispose",()=>disposed++);
  const show=hidePickupProps(root,id,["spare"]);
  assert.equal(spare.visible,false);
  assert.equal(frame.visible,true);
  assert.equal(frame.geometry.index.count,1654*3);
  assert.ok(frame.geometry.index.array.every(i=>i>=509));
  assert.equal(peer.getObjectByName("Rack_Frame").geometry,rails);
  assert.equal(rails.index.count,6606);
  frame.geometry.addEventListener("dispose",()=>disposed++);
  show();show();
  assert.equal(spare.visible,true);
  assert.equal(frame.geometry,rails);
  restore();restore();
  assert.equal(disposed,2);
  assert.equal(spare.geometry,old);
  assert.equal(spare.material,floor);
});

test("F-450 rejects mismatched tire UVs, displaced mounts and a changed rack partition",()=>{
  const {root,rack,frame,spare}=fixture(),original=frame.geometry;
  rack.position.y+=.02;
  assert.equal(fitF450Spare(root),undefined);
  rack.position.y-=.02;
  spare.geometry.attributes.uv.setY(0,.2);
  assert.equal(fitF450Spare(root),undefined);
  frame.geometry.attributes.position.setX(1898,.1);
  hidePickupProps(root,id,["spare"])();
  assert.equal(spare.visible,true);
  assert.equal(frame.geometry,original);
  assert.equal(parseStreetLook(JSON.stringify({...factoryStreet,parts:{...factoryStreet.parts,
    removed:["rack"],patrol:fullPatrol}}),id),undefined);
});

test("rack and spare are distinct, and Sierra 45 hardware stays inside the frame at every fit",()=>{
  const {root,rack,spare}=fixture();
  const box=new Box3(new Vector3(-1.38,0,-3.329),new Vector3(1.38,2.44518,3.32819));
  const stock=box.clone(),envelope=equipmentBounds(box,id);
  assert.ok(box.equals(stock));
  assert.ok(equipmentBounds(box,"review-tacoma-single-cab").equals(stock));
  // Reserve the Centennial's open tailgate before checking that neither
  // the Ford guard nor its rack bar extends the other truck's frame.
  const camper=stock.clone();
  camper.min.z=-3.46;
  assert.ok(equipmentBounds(camper.clone(),"review-silverado-centennial").equals(camper));
  for(const guard of [false,true])for(const lightbar of [false,true]){
    if(!guard&&!lightbar)continue;
    const kit=mountF450Patrol(root,{guard,lightbar,graphics:false},"45");
    const hardware=new Box3().setFromObject(root.getObjectByName("Border Patrol"),true);
    assert.ok(!box.containsBox(hardware));
    assert.ok(envelope.containsBox(hardware));
    kit.update(.1,true);
    const restore=hidePickupProps(root,id,["rack","spare"]);
    kit.update(.2,true);
    assert.equal(rack.visible,false);
    if (lightbar) {
      assert.equal(root.getObjectByName("BP45_RackBar").visible,false);
      assert.equal(root.getObjectByName("BP45_Red").material.emissiveIntensity,0);
    }
    if (guard) assert.equal(root.getObjectByName("BP45_BrushGuard").visible,true);
    restore();
    kit.update(.3,true);
    if (lightbar) assert.equal(root.getObjectByName("BP45_RackBar").visible,true);
    assert.ok(spare.visible&&rack.visible);
    kit.dispose();
  }
});

// When projected rubber is active, the flat spare and upright duals
// share the same tire maps, but each needs its own sidewall axis.
test("F-450 keeps one set of truck tire textures across different wheel axes",()=>{
  const {root,spare,tire}=fixture(), steering=new Group();
  steering.add(tire.parent);
  const floor=spare.material, source=tire.material;
  const stowed=spare.geometry.attributes.position, rolling=tire.geometry.attributes.position;
  for(let i=0;i<56;i++){
    const theta=i*Math.PI/28;
    stowed.setXYZ(i,.447*Math.sin(theta),.3376,.447*Math.cos(theta)-.00281);
  }
  for(let i=0;i<rolling.count;i++){
    const theta=Math.floor(i/2)*Math.PI/32;
    rolling.setXYZ(i,i%2 ? -.27:.27,.45*Math.sin(theta),.45*Math.cos(theta));
  }
  for(const [mesh,n] of [[spare,56],[tire,128]]){
    const index=mesh.geometry.index;
    for(let i=0;i<index.count;i++)index.setX(i,i%n);
  }
  const restore=prepareTrialSurfaces(id,root,steering);
  assert.equal(spare.material.map,source.map);
  assert.equal(tire.material.map,source.map);
  if(spare.material!==tire.material){
    const uniforms=mesh=>{
      const shader={uniforms:{},vertexShader:"#include <begin_vertex>",fragmentShader:"#include <color_fragment>"};
      mesh.material.onBeforeCompile(shader,{});
      return shader.uniforms;
    };
    const flat=uniforms(spare), upright=uniforms(tire);
    assert.equal(flat.rubberAxle.value.y,1);
    assert.equal(upright.rubberAxle.value.x,1);
    assert.equal(flat.rubberLayout.value[0],0);
    assert.equal(upright.rubberLayout.value[0],.51);
    for(const key of ["treadColor","treadNormal","treadRough","wallColor","wallNormal","wallRough"])
      assert.equal(flat[key].value,upright[key].value);
  }
  restore();
  assert.equal(spare.material,floor);
  assert.equal(tire.material,source);
});

const source=process.env.AVENSKY_F450_GLB;
test("verified F-450 spare fits before and after separation of the driving hubs",{skip:!source},async()=>{
  const bytes=await readFile(source),row=catalog.find(v=>v.id===id);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),row.sha256);
  const {scene}=await loadVehicleGeometry(bytes), steering=new Group();
  for(const driving of [false,true]) {
    if(driving) assert.equal(normalizedWheels(scene,stagingTestVehicle(id),steering).length,4);
    const spare=scene.getObjectByName("Rack_Spare"), frame=scene.getObjectByName("Rack_Frame");
    const original=spare.geometry,floor=spare.material,frameGeometry=frame.geometry;
    const restore=prepareTrialSurfaces(id,scene,steering);
    assert.equal(spare.material.map,(driving?steering:scene).getObjectByName("Rubber_Rear_Left").material.map);
    assert.ok(Math.abs(spare.geometry.boundingBox.min.y-.08686)<1e-6);
    const show=hidePickupProps(scene,id,["spare"]);
    assert.equal(frame.geometry.index.count,4962);
    assert.equal(spare.visible,false);
    show();restore();
    assert.equal(spare.material,floor);
    assert.equal(spare.geometry,original);
    assert.equal(frame.geometry,frameGeometry);
  }
});
