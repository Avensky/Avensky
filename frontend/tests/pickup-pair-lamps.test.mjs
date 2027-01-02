import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial} from "three";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {VehicleFlags} from "../src/store/input/protocol/inputMasks.ts";
import {stagingTestVehicle} from "../src/vehicles/stagingTestVehicles.ts";
import {auditReviewLamps} from "../src/vehicles/tools/reviewLamps.ts";
import {prepareReviewLampDraw} from "../src/vehicles/tools/reviewLampDraw.ts";
import {SERVICE_BRAKE_LAMP} from "../src/vehicles/tools/roadLensData.ts";
import {normalizedWheels} from "../src/vehicles/tools/normalizedWheels.ts";
import {bindLampFit, fittedBeamMounts, fittedBeamHeight} from "../src/vehicles/tools/completeRoadLamps.ts";
import {prepareTrialSurfaces} from "../src/vehicles/tools/trialSurfaces.ts";

const ford="review-f450-platinum", ram="review-cars3-2021-ram-1500-trx";

// Synthetic measured corners let ordinary CI check the full switch path
// without opening a private vehicle or relying on a browser.
function fixture() {
  const root=new Group(), cab=new Group();
  cab.name="F450_Platinum";
  root.add(cab);
  function pair(name,material,count,triangles,[x,y,z,X,Y,Z],stop=false){
    const xyz=new Float32BufferAttribute(count*3,3), index=[];
    for(const sign of stop?[1]:[-1,1]){
      const base=sign===-1?3:0;
      xyz.setXYZ(base,sign*x,y,z);
      xyz.setXYZ(base+1,sign*X,Y,Z);
      xyz.setXYZ(base+2,sign*X,y,Z);
      for(let i=0;i<triangles;i++)index.push(base,base+1,base+2);
    }
    const geo=new BufferGeometry().setAttribute("position",xyz).setIndex(index);
    const part=new Mesh(geo,new MeshStandardMaterial({name:material}));
    part.name=name;
    cab.add(part);
  }
  pair("F450_Headlamp","Headlamp_Projectors",189,60,[.6233,.9310,2.7554,.8549,1.3059,2.8911]);
  pair("F450_Tail","Brake_Lights",306,200,[.8161,.9242,-3.2012,.9580,1.3365,-2.9688]);
  pair("F450_Stop","Center_Stop",12,10,[-.2156,2.0333,-.5279,.2156,2.0898,-.5252],true);
  pair("F450_Reverse","Reverse_Insert",110,77,[.8161,1.0288,-3.1987,.9001,1.2610,-3.1624]);
  return root;
}

function check(root,id,headlights,brakes,stop,backup){
  assert.deepEqual(auditReviewLamps(id,root),{ok:true,headlights,brakes});
  const draw=prepareReviewLampDraw(id,root);
  assert.ok(draw);
  const {geometry,material}=draw.mesh;
  const {lensRole,position,lampState,turnEdge}=geometry.attributes;
  const roles={1:0,4:0,5:0,11:0}, extra={};
  for (const i of geometry.index.array) {
    const r=lensRole.getX(i);
    if (r in roles) roles[r]++;
    else extra[r]=(extra[r]??0)+1;
    if(r===1) assert.ok(position.getZ(i)>2 && position.getY(i)>.9);
    if(r===5) assert.ok(position.getY(i)>1.9);
    if(r===11) assert.ok(position.getZ(i)<-2.7 && turnEdge.getX(i)===0);
  }
  assert.deepEqual(roles,{1:3*headlights,4:3*(brakes-stop),5:3*stop,11:3*backup});
  if(id===ram) {
    const counts=headlights===359 ? [165,114,164,26,184] : [57,22,60,4,50];
    assert.deepEqual(extra,Object.fromEntries([3,10,13,14,15].map((role,i)=>[role,3*counts[i]])));
    assert.equal(material.defines.TRX_LAMPS,1);
  } else {
    assert.deepEqual(extra,{});
    assert.equal(material.defines.TRX_LAMPS,undefined);
  }
  const unbind=bindLampFit("rig",id,geometry,0,root.position);
  const mounts=fittedBeamMounts("rig",id);
  assert.equal(mounts.length,2);
  assert.ok(mounts[0][0]<-.6 && mounts[1][0]>.6);
  assert.ok(mounts.every(([,y,z])=>y>1.05 && y<1.25 && z>2.6 && z<3));
  root.position.y=.085;
  assert.equal(fittedBeamHeight("rig",id),.085);
  root.position.y=0;
  draw.update(0,0,0,true);
  assert.equal(draw.mesh.visible,true);
  assert.equal(material.uniforms.reversePower.value,1);
  assert.equal(lampState.getY(0),0);
  draw.update(0,0);
  assert.equal(draw.mesh.visible,false);
  draw.update(VehicleFlags.HEADLIGHTS,0);
  assert.equal(lampState.getX(0),1);
  draw.update(VehicleFlags.BLINKER_LEFT,SERVICE_BRAKE_LAMP|8,.2,true);
  assert.deepEqual([...lampState.array],[2,1,2,0]);
  assert.equal(material.uniforms.reversePower.value,1);
  draw.update(VehicleFlags.BLINKER_LEFT,SERVICE_BRAKE_LAMP|8,.2);
  assert.equal(material.uniforms.reversePower.value,0);
  unbind();
  assert.equal(fittedBeamMounts("rig",id),undefined);
  draw.dispose();
}

test("pickup light channels stay separate through steering, braking, reverse and removal",()=>{
  check(fixture(),ford,120,410,10,154);
});
test("a missing, duplicate or displaced pickup optic cannot light unrelated components",()=>{
  for (const change of [
    (m)=>m.removeFromParent(),(m)=>m.parent.add(m.clone()),(m)=>m.position.x+=.025,
    (m)=>m.geometry.setDrawRange(3,9),(m)=>m.visible=false,
  ]){
    const root=fixture();
    change(root.getObjectByName("F450_Tail"));
    assert.equal(prepareReviewLampDraw(ford,root),undefined);
  }
  assert.equal(prepareReviewLampDraw(ram,fixture()),undefined);
});

for (const [id,env,counts] of [
  [ford,"AVENSKY_F450_GLB",[120,410,10,154]],
  [ram,"AVENSKY_TRX_GLB",[359,1721,59,1200]],
  [ram,"AVENSKY_TRX_DISTANCE_GLB",[137,379,10,192]],
]){
  if(!process.env[env]) continue;
  test(env+" fits actual lenses, all four hubs, stationary calipers and moving rotors",async()=>{
    const {scene}=await loadVehicleGeometry(await readFile(process.env[env]));
    const steering=new Group();
    check(scene,id,...counts);
    const wheels=normalizedWheels(scene,stagingTestVehicle(id),steering);
    assert.equal(wheels.length,4);
    for(const {pivot,spin,definition} of wheels){
      const tag=definition.name.slice("Tire_Empty_".length);
      for(const prefix of ["Disc_","Wheel_","Rubber_"]) assert.ok(spin.getObjectByName(prefix+tag));
      assert.ok(pivot.getObjectByName("Caliper_"+tag));
      assert.equal(spin.getObjectByName("Caliper_"+tag),undefined);
      assert.equal(pivot.getObjectByName("Wheel_"+tag+"_Brake").children.length,1);
    }
    const restore=prepareTrialSurfaces(id,scene,steering);
    check(scene,id,...counts);
    restore();
    check(scene,id,...counts);
  });
}
