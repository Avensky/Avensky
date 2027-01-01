import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Mesh, MeshStandardMaterial } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags as F } from "../src/store/input/protocol/inputMasks.ts";
import { emsBeamX, inspectionBeams } from "../src/vehicles/ems/beams.ts";
import { bindLampFit, fittedBeamHeight, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { mountVehicleBeacons } from "../src/vehicles/ems/optics.ts";
import { emergencyFrame } from "../src/vehicles/emergency/emergencySignals.ts";
import { auditReviewLamps, reviewBeamMounts } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";

const vans=[
  ["review-vito-ambulance",process.env.AVENSKY_VITO_GLB,304,618],
  ["review-shvan-92",process.env.AVENSKY_SHVAN_GLB,32,152],
];

test("inspection and driver beams share the fitted sockets and switch off cleanly",()=>{
  for (const [id] of vans) {
    const vito=id==="review-vito-ambulance";
    const sockets=reviewBeamMounts.get(id);
    const pad=inspectionBeams(id,sockets[0],-.03);
    const root=new Group();
    root.add(pad.mesh);
    assert.equal(pad.mesh.visible,false);
    assert.ok(pad.mesh.position.y>-.03 && pad.mesh.position.y<0);
    for (const high of [false,true,false]) {
      const x=vito?.65:high?.583:.743;
      pad.update(true,high);
      assert.ok(pad.mesh.visible);
      assert.equal(pad.mesh.material.uniforms.high.value,Number(high));
      assert.ok(Math.abs(pad.mesh.material.uniforms.center.value-x)<.001);
      for(const [origin] of sockets) {
        assert.ok(Math.abs(emsBeamX(id,origin,high)-Math.sign(origin)*x)<.001);
      }
    }
    pad.update(false,false);
    assert.equal(pad.mesh.visible,false);
    pad.dispose();
    assert.equal(root.children.length,0);
  }
});

test("the two vans require the complete fitted set and cannot borrow a generic lamp pair",()=>{
  for (const [id] of vans) {
    const root=new Group();
    root.add(new Mesh(undefined,new MeshStandardMaterial({name:"headlights"})));
    assert.deepEqual(auditReviewLamps(id,root),{ok:false,headlights:0,brakes:0});
    assert.equal(prepareReviewLampDraw(id,root),undefined);
    assert.equal(mountVehicleBeacons(root,id),undefined);
    assert.equal(root.children.length,1);
    const [a,b]=reviewBeamMounts.get(id);
    assert.ok(a[0]<0 && b[0]===-a[0] && a[1]===b[1] && a[2]===b[2] && a[2]>2.46);
  }
});

for (const [id,file,headlights,brakes] of vans) {
  test(id+" keeps four independent signal chambers, reverse, brakes and the roof banks through motion",
    {skip: !file && "requires fitted ambulance GLB"},async()=>{
    const {scene:root}=await loadVehicleGeometry(await readFile(file));
    const shell=new Group(), donor=root.clone(true), vito=id==="review-vito-ambulance";
    shell.position.set(2,-1,4);
    shell.rotation.y=.98;
    shell.add(root);
    root.position.y=vito?.04:.02;
    const count=root.children.length;
    assert.deepEqual(auditReviewLamps(id,root),{ok:true,headlights,brakes});
    const a=prepareReviewLampDraw(id,root), b=prepareReviewLampDraw(id,donor);
    const {geometry,material}=a.mesh;
    const release=bindLampFit("ems-1",id,geometry,0,root.position);
    assert.equal(fittedBeamMounts("ems-1",id),reviewBeamMounts.get(id));
    assert.equal(fittedBeamHeight("ems-1",id),root.position.y);
    root.position.y-=.02;
    assert.equal(fittedBeamHeight("ems-1",id),root.position.y);
    assert.equal(fittedBeamHeight("ems-1","another-model"),0);
    release();
    assert.equal(fittedBeamMounts("ems-1",id),undefined);
    const {position,lensRole,lampState}=geometry.attributes;
    const corners=new Map();
    for(const i of geometry.index.array) {
      const role=lensRole.getX(i), left=position.getX(i)>0, front=position.getZ(i)>0;
      if(role===6 || role===7)assert.equal(left,role===6);
      if(role===1)assert.ok(front);
      if(role===11 || role===4 || role===5)assert.ok(!front);
      if(role===5)assert.ok(vito && position.getY(i)>1.78);
      const slot=role+":"+(left?"L":"R")+(front?"F":"B");
      corners.set(slot,(corners.get(slot)??0)+1);
    }
    for(const side of ["L","R"]) {
      const turn=side==="L"?"6:L":"7:R";
      assert.equal(corners.get(turn+"F")/3,vito?(side==="L"?75:72):14);
      assert.equal(corners.get(turn+"B")/3,vito?17:44);
      assert.equal(corners.get("11:"+side+"B")/3,vito?21:50);
      if(vito) assert.equal(corners.get("13:"+side+"B")/3,2);
      assert.ok(corners.get("4:"+side+"B")>0 && corners.get("1:"+side+"F")>0);
    }
    const light=mountVehicleBeacons(root,id);
    const roof=root.getObjectByName("EMS roof emitters");
    assert.equal(roof.geometry.index.count/3,vito?3356:268);
    const glow=roof.getObjectByName("EMS warning halos");
    assert.equal(glow.geometry.index.count/6,vito?10:22);
    assert.ok(glow.material.depthTest && !glow.material.depthWrite);
    assert.equal(glow.material.uniforms,roof.material.uniforms);
    assert.equal(glow.parent,roof);
    let releases=0;
    for(const part of [glow.geometry,glow.material])part.addEventListener("dispose",()=>releases++);
    const signal=(ms,steady=false)=>emergencyFrame({mode:"lights",receivedAtMs:ms,changedAtMs:0},ms,steady);
    const banks=()=>[roof.material.uniforms.negative.value,roof.material.uniforms.positive.value];
    assert.ok(!roof.visible);
    a.update(F.BLINKER_LEFT|F.HEADLIGHTS,SERVICE_BRAKE_LAMP,0,true);
    assert.deepEqual([...lampState.array],[1,1,2,0]);
    assert.equal(material.uniforms.reversePower.value,1);
    assert.equal(b.mesh.material.uniforms.reversePower.value,0);
    assert.ok(!b.mesh.visible);
    light.update(signal(0)); assert.deepEqual(banks(),[1,0]);
    light.update(signal(450)); assert.deepEqual(banks(),[0,1]);
    assert.deepEqual([...lampState.array],[1,1,2,0]);
    a.update(F.BLINKER_RIGHT,8,0,false);
    assert.deepEqual([...lampState.array],[2,0,0,2]);
    a.update(F.HAZARDS,0,.7);
    assert.ok(!a.mesh.visible && roof.visible);
    assert.deepEqual(banks(),[0,1]);
    light.update(signal(740,true)); assert.deepEqual(banks(),[.55,.55]);
    assert.equal(light.update(signal(10,true)),false);
    light.update(emergencyFrame(null,755)); assert.ok(!roof.visible);
    a.dispose(); b.dispose(); light.dispose(); light.dispose();
    assert.equal(releases,2);
    assert.equal(root.children.length,count);
    assert.equal(donor.getObjectByName("EMS roof emitters"),undefined);
    const tail=root.getObjectByName(vito?"Body_tailights":"Reverse");
    const bar=root.getObjectByName(vito?"Body_Glass_girofar2":"Lightbar_Ambulance_2");
    bar.visible=false;
    assert.equal(auditReviewLamps(id,root).ok,false);
    assert.equal(mountVehicleBeacons(root,id),undefined);
    const backup=prepareReviewLampDraw(id,root);
    assert.ok(backup); backup.dispose();
    bar.visible=true;
    const original=tail.geometry;
    tail.geometry=original.clone();
    const index=tail.geometry.index;
    index.setX(0,index.getX(1));
    assert.equal(prepareReviewLampDraw(id,root),undefined);
    tail.geometry.dispose();
    tail.geometry=original;
    tail.position.y+=.02;
    assert.equal(prepareReviewLampDraw(id,root),undefined);
  });
}
