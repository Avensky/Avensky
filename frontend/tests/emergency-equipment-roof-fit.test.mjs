import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import { measureRoof, measureDonor } from "../scripts/measure-emergency-roof-fit.mjs";
import { patrolEquipmentPilots } from "../src/vehicles/equipment/patrolEquipmentPilot.ts";

test("roof geometry gate accepts seated pads, rejects floating feet and housing penetration, leaves donor intact",()=>{
  const survey=patrolEquipmentPilots[0], y=survey.sockets[0].origin[1];
  const root=new Group(), roof=new Mesh(new BoxGeometry(1.4,.1,.7),new MeshBasicMaterial());
  roof.position.set(0,y-.05,-.15);root.add(roof);
  assert.equal(measureRoof(root,survey).ok,true);
  assert.deepEqual(root.children,[roof]);
  roof.position.y-=.01;
  assert.equal(measureRoof(root,survey).ok,false);
  roof.position.y+=.08;
  assert.equal(measureRoof(root,survey).ok,false);
  assert.deepEqual(root.children,[roof]);
  root.remove(roof);roof.geometry.dispose();roof.material.dispose();
});
for(const [survey,env] of [[patrolEquipmentPilots[0],"AVENSKY_CAMRY_GLB"],[patrolEquipmentPilots[1],"AVENSKY_SIGMA4_GLB"]]){
  test("private roof geometry: "+survey.vehicleId,{skip:!process.env[env]},async()=>{
    const result=await measureDonor(survey.vehicleId,process.env[env]);
    assert.ok(result.ok,JSON.stringify(result));
    console.log(JSON.stringify(result));
  });
}
