import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Group, Matrix4, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { hasWorkLampPlan } from "../src/vehicles/tools/workLampLenses.ts";
import { bindLampFit, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { serviceEquipment } from "../src/vehicles/tools/serviceEquipment.ts";

const donors = [
  ["van","Van01_Van01_0",16,60,[1,4,6,7,8,9,11]],
  ["heavy-truck-03","BigTruck002_BigTruck03_0",8,26,[1,5,6,7,8,9,11,15]],
  ["garbage-truck","GarbageTruck01_GarbageTruck01_0",24,96,[1,4,5,6,7,11,15,16]],
];

test("work lamp plans reject empty scenes, inherited keys and unrelated vehicle IDs", () => {
  for (const [slug] of donors) {
    const id = "stage-"+slug, root = new Group();
    assert.ok(hasWorkLampPlan(id));
    assert.deepEqual(auditReviewLamps(id,root), {ok:false, headlights:0, brakes:0});
    assert.equal(prepareReviewLampDraw(id,root),undefined);
  }
  assert.equal(hasWorkLampPlan("constructor"),false);
  assert.equal(hasWorkLampPlan("stage-medium-truck"),false);
});

function checkTravel(root, body, position) {
  const rig = serviceEquipment("stage-garbage-truck",root);
  assert.ok(rig);
  const gate = body.getObjectByName("Refuse hopper");
  const parked = position.array.slice();
  const frame = root.parent.matrixWorld.clone().invert().multiply(body.matrixWorld);
  for (const t of [1,.5,.2,1,0,.65]) {
    rig.set(t);
    gate.updateMatrix();
    const movement = new Matrix4().copy(frame).multiply(gate.matrix).multiply(frame.clone().invert());
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromArray(parked,i*3);
      if (p.z < -3) p.applyMatrix4(movement);
      assert.ok(p.distanceTo(new Vector3().fromBufferAttribute(position,i)) < 1e-6);
    }
  }
  rig.reset();
  assert.deepEqual(position.array,parked);
}

// Directed runs receive the private traffic folder. No vehicle bytes are
// copied into the client, test fixtures or build output.
const folder = process.env.AVENSKY_WORK_LAMP_MODELS;
for (const [slug, name, headlights, brakes, expected] of donors) {
  test(slug+" fits the real atlas and separates lighting, equipment and clones", {skip: !folder}, async () => {
    const id = "stage-"+slug;
    const {scene:root} = await loadVehicleGeometry(await readFile(join(folder,slug+".glb")));
    const parent = new Group();
    parent.position.set(97,-5,31);
    parent.rotation.y = .82;
    parent.scale.setScalar(.51);
    parent.add(root);
    const body = root.getObjectByName(name), original = body.geometry, source = body.material;
    assert.deepEqual(auditReviewLamps(id,root), {ok:true,headlights,brakes});
    const draw = prepareReviewLampDraw(id,root), copy = prepareReviewLampDraw(id,root.clone(true));
    assert.ok(draw && copy);
    const {geometry,material} = draw.mesh;
    const {lensRole,position,lampState,lensLocal,turnEdge} = geometry.attributes;
    const stable = copy.mesh.geometry.attributes.position.array.slice();
    assert.deepEqual([...new Set(lensRole.array)].sort((a,b)=>a-b), expected);
    assert.ok(lensLocal.array.every(Number.isFinite));
    assert.ok(turnEdge.array.every(n=>n===0),"no fallback flash over a dedicated turn lamp");
    assert.ok(geometry.index.count < 900);
    for (let i=0; i<geometry.index.count; i+=3) {
      const a = geometry.index.getX(i), role = lensRole.getX(a);
      for (let j=0; j<3; j++) {
        const k = geometry.index.getX(i+j);
        assert.equal(lensRole.getX(k),role);
        if ([6,8].includes(role)) assert.ok(position.getX(k)>0);
        if ([7,9].includes(role)) assert.ok(position.getX(k)<0);
        if (role===1) assert.ok(position.getZ(k)>2.5);
        if ([4,5,8,9,11,16].includes(role)) assert.ok(position.getZ(k)<-2.5);
      }
    }
    const unbind = bindLampFit("work",id,geometry);
    const beams = fittedBeamMounts("work",id);
    assert.ok(beams[0][0]<-.65 && beams[1][0]>.65);
    assert.ok(beams.every(([,y,z])=>y>.9 && y<1.5 && z>2.5 && z<4.1));
    draw.update(VehicleFlags.HEADLIGHTS,0);
    assert.deepEqual([...lampState.array],[1,0,0,0]);
    draw.update(VehicleFlags.BLINKER_LEFT,8|SERVICE_BRAKE_LAMP,.15,true);
    assert.deepEqual([...lampState.array],[2,1,2,0]);
    assert.equal(material.uniforms.reversePower.value,1);
    draw.update(VehicleFlags.BLINKER_RIGHT,0,.23);
    assert.deepEqual([...lampState.array],[0,0,0,2]);
    assert.equal(material.uniforms.reversePower.value,0);
    draw.update(VehicleFlags.HAZARDS,0,.2);
    assert.deepEqual([...lampState.array],[0,0,2,2]);
    draw.update(VehicleFlags.HAZARDS,0,.8);
    assert.equal(draw.mesh.visible,false);
    draw.update(0,0,0,true);
    assert.equal(draw.mesh.visible,true);
    draw.update(0,0);
    assert.equal(draw.mesh.visible,false);
    if (slug==="garbage-truck") checkTravel(root,body,position);
    if (slug==="heavy-truck-03") {
      const rig=serviceEquipment(id,root);
      rig.set(1);
      assert.deepEqual(position.array,stable);
      rig.reset();
    }
    assert.deepEqual(copy.mesh.geometry.attributes.position.array,stable);
    assert.equal(copy.mesh.visible,false);
    assert.equal(body.geometry,original);
    assert.equal(body.material,source);
    unbind();
    assert.equal(fittedBeamMounts("work",id),undefined);
    draw.dispose();
    copy.dispose();
    body.position.x+=5;
    assert.equal(prepareReviewLampDraw(id,root),undefined);
    body.position.x-=5;
    body.geometry=original.clone();
    const index=body.geometry.index;
    const last=index.getX(index.count-1);
    index.setX(index.count-1,last===0 ? 1 : 0);
    assert.equal(prepareReviewLampDraw(id,root),undefined);
    index.setX(index.count-1,last);
    const uv=body.geometry.attributes.uv;
    for (let i=0;i<uv.count;i++) uv.setX(i,0);
    assert.equal(prepareReviewLampDraw(id,root),undefined);
    body.geometry.dispose();
    body.geometry=original;
    body.parent.add(body.clone());
    assert.equal(prepareReviewLampDraw(id,root),undefined);
  });
}
