import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { fullPatrol, valleyPolice } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { stagingTestVehicle, tacticalId } from "../src/vehicles/stagingTestVehicles.ts";
import { prepareTacticalWheels } from "../src/vehicles/tactical/wheels.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";
import { mountValleyAppearance } from "../src/vehicles/tools/valleyAppearance.ts";

const corners=["FL","FR","BL","BR"];
const panel=(root,tag,slot)=>root.getObjectByName("Wheel_"+tag+"_Shell").children.find(m=>m.material.name===slot);
const vehicle=stagingTestVehicle(tacticalId);

function fixture() {
  const root=new Group();
  const alloy=new MeshStandardMaterial({name:"alloy",map:new Texture()});
  const rubber=new MeshStandardMaterial({name:"rubber",map:Object.assign(new Texture(),{channel:1})});
  const hardware=new MeshStandardMaterial({name:"Hub hardware"});
  for(const tag of corners) {
    const group=new Group();
    group.name="Wheel_"+tag+"_Shell";
    for(const [slot,count,n] of [[alloy,tag[0]==="F"?163:127,648],[rubber,283,1080],[hardware,1806,3672]]) {
      const geometry=new BufferGeometry();
      geometry.setAttribute("position",new Float32BufferAttribute(new Float32Array(count*3),3));
      if(slot===rubber)geometry.setAttribute("uv1",new Float32BufferAttribute(new Float32Array(count*2),2));
      geometry.setIndex(Array(n).fill(0));
      group.add(new Mesh(geometry,slot));
    }
    root.add(group);
  }
  return root;
}

test("tactical wheels preserve the texture channel, wheel radius and hub hardware on both axles",()=>{
  const root=fixture(), copy=root.clone();
  const restore=prepareTacticalWheels(root);
  assert.equal(typeof restore,"function");
  assert.equal(prepareTacticalWheels(root),undefined);
  const band=panel(root,"FL","rubber").geometry;
  const {position,uv1}=band.attributes;
  let max=0;
  for(let i=0;i<position.count;i++) {
    max=Math.max(max,Math.hypot(position.getY(i),position.getZ(i)));
    assert.ok(uv1.getX(i)>.5 && uv1.getX(i)<1 && uv1.getY(i)>0 && uv1.getY(i)<.5);
  }
  assert.ok(Math.abs(max-vehicle.wheelRadius)<1e-6);
  const resources=new Set();
  for(const tag of corners) {
    const rim=panel(root,tag,"alloy"), tire=panel(root,tag,"rubber");
    const original=panel(copy,tag,"rubber");
    assert.equal(tire.material.map,original.material.map);
    assert.equal(tire.material.bumpMap,original.material.map);
    assert.equal(original.material.bumpMap,null);
    assert.equal(tire.geometry,band);
    assert.equal(panel(root,tag,"Hub hardware").geometry,panel(copy,tag,"Hub hardware").geometry);
    assert.ok(rim.geometry.attributes.color && rim.material.vertexColors);
    assert.match(rim.material.customProgramCacheKey(),/turned-alloy/);
    const outward=new Vector3(1,0,0).applyQuaternion(rim.quaternion);
    assert.equal(Math.sign(outward.x),tag.endsWith("L")?1:-1);
    for(const m of [rim,tire])resources.add(m.geometry).add(m.material);
  }
  assert.equal(resources.size,5);
  let disposed=0;
  for(const resource of resources) resource.addEventListener("dispose",()=>disposed++);
  restore(); restore();
  assert.equal(disposed,5);
  for(const tag of corners)for(const role of ["rubber","alloy"]) {
    const mesh=panel(root,tag,role), base=panel(copy,tag,role);
    assert.equal(mesh.geometry,base.geometry);
    assert.equal(mesh.material,base.material);
    assert.ok(mesh.quaternion.equals(base.quaternion));
  }
});

test("a wrong tire atlas, mismatched rim or incomplete hub leaves the whole rig untouched",()=>{
  for(const change of [
    root=>{panel(root,"BR","rubber").material.map.channel=0;},
    root=>panel(root,"BL","alloy").geometry.setIndex([0,1,2]),
    root=>panel(root,"FR","Hub hardware").removeFromParent(),
  ]) {
    const root=fixture(), original=panel(root,"FL","alloy").geometry;
    change(root);
    assert.equal(prepareTacticalWheels(root),undefined);
    assert.equal(panel(root,"FL","alloy").geometry,original);
  }
});

test("the installed transport keeps the fitted wheels under all three equipment configurations", {
  skip: !process.env.AVENSKY_TACTICAL_GLB,
},async()=>{
  const {scene}=await loadVehicleGeometry(await readFile(process.env.AVENSKY_TACTICAL_GLB));
  for(const kit of [undefined,fullPatrol,valleyPolice]) {
    const root=scene.clone(), steering=new Group();
    const hubs=normalizedWheels(root,vehicle,steering);
    assert.equal(hubs.length,4);
    const undo=prepareTrialSurfaces(tacticalId,root,steering);
    const parts=mountValleyAppearance(root,kit,true);
    assert.ok(parts);
    for(const {spin,pivot,definition} of hubs) {
      const tag=definition.name.slice(-2);
      const rim=panel(spin,tag,"alloy"), tire=panel(spin,tag,"rubber");
      assert.notEqual(rim.geometry,panel(scene,tag,"alloy").geometry);
      assert.equal(tire.material.map,panel(scene,tag,"rubber").material.map);
      const p=tire.geometry.attributes.position, v=new Vector3();
      for(const steer of [-Math.PI/6,0,Math.PI/6]) {
        pivot.rotation.y=definition.steers ? steer : 0;
        spin.rotation.x+=Math.PI/48;
        tire.updateWorldMatrix(true,false);
        assert.ok(v.setFromMatrixPosition(tire.matrixWorld).distanceTo(new Vector3(...definition.center))<1e-6);
        let ground=Infinity;
        for(let i=0;i<p.count;i++)ground=Math.min(ground,v.fromBufferAttribute(p,i).applyMatrix4(tire.matrixWorld).y);
        assert.ok(ground>=-1e-6 && ground<.0011);
      }
    }
    parts.dispose();
    undo();
  }
});
