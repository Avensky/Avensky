import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { checkRoadModel } from "../src/game/preview/fleetCheck.ts";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { roadMetadata, stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { bindLampFit, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const id = "review-sierra-2500-hd-double-cab";
const expected = {ok:true, headlights:352, brakes:362};
const digest = "3f520f2337d3bc6088b866495dc90972479556e9b3950922f8caf17c6a537fc4";

// Exercise the five regions and the shared red/clear edge without a model.
function fixture() {
  const p = new Float32BufferAttribute(629*3,3), index = [];
  function faces(count,a,b,c) {
    for (let i=0; i<count; i++) index.push(a,b,c);
  }
  for (const side of [-1,1]) {
    const start = side < 0 ? 0 : 8;
    const points = [[.104,-.067,.46],[.158,-.064,.48],[.117,-.017,.5],
      [.138,-.058,-.499],[.15,-.058,-.498],[.145,-.037,-.499],[.165,-.026,-.475]];
    points.forEach(([x,y,z],i)=>p.setXYZ(start+i,x*side,y,z));
    faces(176,start,start+1,start+2);
    faces(6,start+3,start+4,start+5);
    faces(181,start+4,start+5,start+6);
  }
  for (let i=16; i<19; i++) p.setXYZ(i,.1,.04,.08);
  faces(224,16,17,18);
  const pane = new Mesh(new BufferGeometry().setAttribute("position",p).setIndex(index),
    new MeshStandardMaterial({name:"Sierra_Window",transparent:true}));
  pane.name = "glasses_glass003";
  pane.position.set(0,1.665,-.153);
  pane.scale.setScalar(5.775);
  const root = new Group().add(pane), parent = new Group().add(root);
  parent.position.set(100,21,-300);
  parent.rotation.y = 1.3;
  parent.scale.setScalar(.6);
  return {root,pane};
}

function check(root) {
  assert.deepEqual(auditReviewLamps(id,root),expected);
  const draw = prepareReviewLampDraw(id,root);
  const {geometry,material} = draw.mesh;
  const {position,lensRole,turnEdge,lampState} = geometry.attributes;
  const counts = {1:[0,0],4:[0,0],11:[0,0]};
  for (const i of geometry.index.array) {
    const role = lensRole.getX(i), z = position.getZ(i);
    counts[role][Number(position.getX(i)>0)]++;
    assert.ok(role === 1 ? z > 2.46 : z < -2.78);
    if (role === 11) assert.equal(turnEdge.getX(i),0);
  }
  assert.deepEqual(counts,{1:[528,528],4:[543,543],11:[18,18]});
  const release = bindLampFit("driver",id,geometry);
  const mounts = fittedBeamMounts("driver",id);
  assert.ok(mounts[0][0]<-.6 && mounts[1][0]>.6);
  assert.ok(mounts.every(([,y,z])=>y>1.3 && y<1.55 && z>2.68 && z<2.8));
  for (const [mask,l,r] of [[0,0,0],[VehicleFlags.BLINKER_LEFT,1,0],[VehicleFlags.BLINKER_RIGHT,0,1],
    [VehicleFlags.HAZARDS,1,1]]) for (const phase of [1,2]) for (const brake of [0,1])
    for (const night of [0,1,2]) for (const back of [false,true]) {
      draw.update(mask | (night ? VehicleFlags.HEADLIGHTS : 0),
        (night === 2 ? 8 : 0) | brake*SERVICE_BRAKE_LAMP,phase === 2 ? .1 : .6,back);
      assert.deepEqual([...lampState.array],[night,brake,l*phase,r*phase]);
      assert.equal(material.uniforms.reversePower.value,Number(back));
      assert.equal(draw.mesh.visible,!!(night || brake || back || (mask && phase===2)));
    }
  release();
  assert.equal(fittedBeamMounts("driver",id),undefined);
  draw.dispose();
}

test("Sierra HD powers the same four housings before tint, after tint and after restoration",()=>{
  assert.equal(roadMetadata.get(id).sha256,digest);
  const {root,pane} = fixture(), {material,geometry} = pane;
  assert.equal(auditReviewLamps("sierra",root),null);
  check(root);
  const restore = prepareTrialSurfaces(id,root);
  pane.material[0].opacity = .84;
  assert.equal(pane.material[1].opacity,.14);
  check(root);
  restore();
  assert.equal(pane.material,material);
  assert.equal(pane.geometry,geometry);
  check(root);
});

test("Sierra HD declines hidden, repeated, incomplete and misaligned glass",()=>{
  const {root,pane} = fixture();
  const reject = ()=>assert.equal(prepareReviewLampDraw(id,root),undefined);
  pane.visible = false;
  reject();
  pane.visible = true;
  const copy = pane.clone();
  root.add(copy);
  reject();
  copy.removeFromParent();
  pane.position.y -= .4;
  reject();
  pane.position.y += .4;
  pane.geometry.setDrawRange(0,2847);
  reject();
  pane.geometry.setDrawRange(0,Infinity);
  pane.geometry.index.setX(176*3,6);
  reject();
});

if (process.env.AVENSKY_SIERRA_HD_GLB) test("installed HD preserves the approved lights in the fleet check",async()=>{
  const bytes = await readFile(process.env.AVENSKY_SIERRA_HD_GLB);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),digest);
  const {scene} = await loadVehicleGeometry(bytes);
  check(scene);
  checkRoadModel(scene,stagingTestVehicle(id));
});
