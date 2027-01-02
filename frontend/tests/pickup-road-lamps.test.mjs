import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { fullPatrol, pickupPatrol } from "../src/vehicles/cosmetics/pickupPatrol.ts";
import { streetPackage } from "../src/vehicles/cosmetics/streetParts.ts";
import { applyTrialPaint } from "../src/vehicles/cosmetics/trialFinish.ts";
import { stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";
import { mountPickupPatrol } from "../src/vehicles/tools/borderPatrol.ts";
import { bindLampFit, fittedBeamHeight, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { normalizedWheels } from "../src/vehicles/tools/normalizedWheels.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { fitStreetPickup, streetDrop } from "../src/vehicles/tools/streetPickup.ts";
import { prepareTrialSurfaces } from "../src/vehicles/tools/trialSurfaces.ts";

const tacoma = "review-tacoma-single-cab", ford = "review-cars3-ford-f-150-raptor";
const red = "Plastic_Red_R0.15_SphericalNormalMap";

// Synthetic triangles at the measured bounds exercise signature checks in
// ordinary CI. No truck model or texture is needed.
function pane(name, count, indices, left, right, bottom, top, back, front) {
  const position = new Float32BufferAttribute(count * 3, 3);
  for (let i = 0; i < count; i++) {
    const x = i % 6 < 3 ? left : right;
    position.setXYZ(i, i % 3 === 1 ? .89*x : x, i % 3 === 2 ? top : bottom, i % 3 === 2 ? back : front);
  }
  const g = new BufferGeometry().setAttribute("position", position);
  g.setIndex(Array.from({length:indices}, (_, i) => i % 6));
  return new Mesh(g, new MeshStandardMaterial({name}));
}

function check(root, id, stops = 0, fittedFront = false) {
  const draw = prepareReviewLampDraw(id, root);
  assert.ok(draw);
  const {geometry} = draw.mesh;
  const {lensRole, position, lensLocal, lampState} = geometry.attributes;
  const counts = id === ford ? {1:0, 4:0, 5:0, 6:0, 7:0, 11:0} : {1:0, 4:0, 5:0};
  const signals = {6:[0,0,0], 7:[0,0,0]};
  for (const vertex of geometry.index.array) {
    const code = lensRole.getX(vertex);
    counts[code]++;
    if (id === ford && (code !== 1 || fittedFront)) assert.equal(geometry.attributes.turnEdge.getX(vertex),0);
    if (code === 6 || code === 7) {
      assert.equal(position.getX(vertex) > 0, code === 6);
      const z = position.getZ(vertex);
      if (z < 0) assert.ok(position.getY(vertex) < .91 || position.getY(vertex) > 1.17);
      else assert.ok(z > 2.12 && z < 2.28);
      signals[code][z < 0 ? 0 : Math.abs(position.getX(vertex)) < 1 ? 1 : 2]++;
    }
    if (code === 11) assert.ok(position.getY(vertex) > .92 && position.getY(vertex) < 1.01);
    if (code === 1) assert.ok(position.getZ(vertex) > 2 && position.getY(vertex) > .85);
    if (code === 4) assert.ok(position.getZ(vertex) < -2.3 && Math.abs(position.getX(vertex)) > .6);
    if (code === 5) assert.ok(position.getY(vertex) > 1.72 && Math.abs(position.getX(vertex)) < .17);
  }
  if (id === ford) {
    for (const side of [6,7]) assert.deepEqual(signals[side],fittedFront ? [114,18,312] : [114,0,0]);
  }
  const turns = fittedFront ? 444 : 114;
  assert.deepEqual(counts, id === ford ? {1:666, 4:420, 5:12, 6:turns, 7:turns, 11:48} : {1:7464, 4:3144, 5:stops});
  assert.ok(lensLocal.array.every(Number.isFinite));
  for (const [mask, cluster, night, brake] of [
    [0, 0, 0, 0], [VehicleFlags.HEADLIGHTS, 0, 1, 0], [0, 8, 2, 0],
    [0, SERVICE_BRAKE_LAMP, 0, 1], [VehicleFlags.HEADLIGHTS, SERVICE_BRAKE_LAMP, 1, 1], [0, 0, 0, 0],
  ]) {
    draw.update(mask, cluster);
    assert.equal(draw.mesh.visible, !!(night || brake));
    assert.deepEqual([...lampState.array], [night, brake, 0, 0]);
  }
  if (id === ford) {
    assert.deepEqual(auditReviewLamps(id,root),{ok:true, headlights:222, brakes:144});
    for (const [mask,left,right] of [
      [0,0,0],[VehicleFlags.BLINKER_LEFT,1,0],[VehicleFlags.BLINKER_RIGHT,0,1],[VehicleFlags.HAZARDS,1,1],
    ]) for (const phase of [2,1]) for (const reverse of [true,false]) for (const brake of [1,0]) for (const beam of [0,1,2]) {
      draw.update(mask | (beam ? VehicleFlags.HEADLIGHTS : 0),
        brake*SERVICE_BRAKE_LAMP | (beam===2 ? 8 : 0),phase === 2 ? .15 : .65,reverse);
      assert.deepEqual([...lampState.array],[beam,brake,left*phase,right*phase]);
      assert.equal(draw.mesh.material.uniforms.reversePower.value,Number(reverse));
      assert.equal(draw.mesh.visible,!!(beam || brake || reverse || (mask && phase===2)));
    }
  }
  draw.dispose();
}

test("Single Cab Tacoma uses the red cells, skips auxiliary bulbs and allows a missing roof stop", () => {
  const scene = new Group();
  const cover = pane("Clear polycarbonate lamp cover",1440,7464,-.875,.877,.963,1.171,2.116,2.514);
  const stop = pane(red,438,1680,-.159,.162,1.733,1.773,-.259,-.228);
  scene.add(cover, stop, pane(red,874,3144,-.833,.835,.909,1.239,-2.535,-2.371),
    pane("Light_White_E05.0_",1464,4704,-.781,.784,.920,1.226,-2.504,-2.413),
    pane("Light_White_E50.0_",656,2304,-.446,.448,.682,.701,2.639,2.655));
  check(scene, tacoma, 1680);
  stop.removeFromParent();
  check(scene, tacoma);
  cover.position.y -= .02;
  assert.equal(prepareReviewLampDraw(tacoma, scene), undefined);
});

test("F-150 uses both stacked red chambers and rejects mixed trim, duplicates and shifted donors", () => {
  const scene = new Group();
  const tail = pane("Tail",5469,19341,-.92862,.94117,.50626,1.22530,-2.49552,1.71612);
  const {index, attributes:{position}} = tail.geometry;
  for (const [start,end,v,left,right,bottom,top,back,front] of [
    [0,144,6,.8576,.9321,1.0369,1.1670,-2.4822,-2.3902],
    [744,888,9,-.9178,-.8429,1.0369,1.1670,-2.4862,-2.3946],
    [1536,1602,12,.8878,.9395,.9254,1.0077,-2.4692,-2.3930],
    [1602,1668,15,-.9242,-.8721,.9229,1.0072,-2.4744,-2.3968],
    [8748,8772,18,.8630,.8855,.9266,1.0068,-2.4924,-2.4752],
    [8820,8844,21,-.8690,-.8465,.9263,1.0052,-2.4945,-2.4805],
    [18567,18615,24,.8568,.9309,1.1783,1.1942,-2.4681,-2.3686],
    [18954,19002,27,-.9149,-.8382,1.1784,1.1947,-2.4750,-2.3752],
    [18723,18789,30,.8563,.9374,.8916,.9075,-2.4679,-2.3513],
    [19110,19176,33,-.9219,-.8376,.8913,.9076,-2.4739,-2.3568],
  ]) {
    position.setXYZ(v,left,bottom,back);
    position.setXYZ(v+1,right,bottom,front);
    position.setXYZ(v+2,right,top,front);
    for (let i=start;i<end;i++) index.setX(i,v+i%3);
  }
  scene.add(pane("Projectors",238,666,-.830,.819,.863,1.169,2.188,2.371),tail);
  const body = pane("Street_Paint",35636,157620,-.6,.6,1.84,1.90,-.565,-.592);
  body.name = "F150_Body";
  const header = body.geometry.attributes.position;
  header.setXYZ(0,-.55,1.84,-.592);
  header.setXYZ(1, .55,1.84,-.592);
  header.setXYZ(2,0,1.91,-.56);
  scene.name = "F150_Single_Cab";
  scene.add(body);
  check(scene, ford);
  body.position.z += .02;
  assert.deepEqual(auditReviewLamps(ford,scene),{ok:false, headlights:222, brakes:140});
  body.position.z = 0;
  for (const i of [8748,18954]) {
    const before = index.getX(i);
    index.setX(i,0);
    assert.deepEqual(auditReviewLamps(ford,scene),{ok:false, headlights:222, brakes:144});
    index.setX(i,before);
  }
  const duplicate = tail.clone();
  scene.add(duplicate);
  assert.equal(prepareReviewLampDraw(ford, scene), undefined);
  duplicate.removeFromParent();
  tail.position.x += .01;
  assert.equal(prepareReviewLampDraw(ford, scene), undefined);
  tail.position.x = 0;
  index.setX(3,0);
  assert.equal(prepareReviewLampDraw(ford, scene), undefined);
});

for (const [id,file] of [[tacoma,process.env.AVENSKY_STREET_TACOMA_GLB],[ford,process.env.AVENSKY_STREET_F150_GLB]]) {
  if (!file) continue;
  test(id + " installed stock, patrol and lowered drive rigs retain the same lamp fit", async () => {
    const {scene} = await loadVehicleGeometry(await readFile(file));
    const axles = new Group();
    assert.equal(normalizedWheels(scene,stagingTestVehicle(id),axles).length,4);
    const stop = id === tacoma ? 1680 : 0;
    check(scene,id,stop,id === ford);
    const surface = prepareTrialSurfaces(id,scene,axles);
    const repaint = applyTrialPaint(scene,id,pickupPatrol(id).paint);
    const gear = mountPickupPatrol(scene,id,fullPatrol);
    assert.ok(gear);
    check(scene,id,stop,id === ford);
    const draw = prepareReviewLampDraw(id,scene);
    const unbind = bindLampFit("driver",id,draw.mesh.geometry,0,scene.position);
    const pair = fittedBeamMounts("driver",id);
    assert.ok(pair[0][0] < -.6 && pair[1][0] > .6);
    assert.ok(pair.every(([,y,z]) => y > .9 && y < 1.2 && z > 2.3 && z < 2.53));
    const seated = scene.position.y;
    const restore = fitStreetPickup(scene,id,streetPackage(id).look.parts,axles);
    assert.ok(restore);
    assert.equal(fittedBeamHeight("driver",id),seated-streetDrop(id));
    check(scene,id,stop,id === ford);
    scene.position.y = -.018;
    assert.equal(fittedBeamHeight("driver",id),-.018);
    assert.equal(fittedBeamHeight("observer",id),0);
    assert.equal(fittedBeamHeight("driver","other"),0);
    unbind();
    assert.equal(fittedBeamHeight("driver",id),0);
    draw.dispose();
    restore();
    gear.dispose();
    repaint();
    surface();
    check(scene,id,stop,id === ford);
  });
}
