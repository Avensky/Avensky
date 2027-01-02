import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { ExtendedTriangle } from "three-mesh-bvh";
import { cargoEquipment, equipmentBounds } from "../src/vehicles/tools/cargoEquipment.ts";
import { worldWorkEquipment } from "../src/vehicles/tools/worldWorkEquipment.ts";
import { measureCarrierLamps } from "../src/vehicles/tools/carrierLamps.ts";
import { fitLensCoordinates } from "../src/vehicles/tools/fitLensCoordinates.ts";
import { supportsWorkEquipment, workTool } from "../src/vehicles/tools/workVehicles.ts";
import { workBinding } from "../src/vehicles/workControls.ts";
import { validWorkPose } from "../src/net/workSnapshot.ts";

const model = "stage-heavy-truck-02", file = process.env.AVENSKY_AUTO_TRANSPORTER_GLB;
const privateModel = { skip: file ? false : "Set AVENSKY_AUTO_TRANSPORTER_GLB for the licensed model checks" };
async function load() {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { scene } = await loadVehicleGeometry(await readFile(file));
  scene.updateMatrixWorld(true);
  return { root:scene, mesh:scene.getObjectByName("BigTruck01_BigTruck02_0") };
}

test("transporter needs its own confirmed, stationary and supported work pose", () => {
  const parked = { id:"one", vehicle_id:model, rotation:[0,0,0,1], speed:0, work_pose:0,
    cockpit_mask:(1 << 26) | (1 << 11), wheels:Array.from({length:4},() => ({ grounded:true })) };
  assert.ok(supportsWorkEquipment(model) && validWorkPose(parked));
  assert.equal(workTool(model, 0).position, "Stowed");
  assert.equal(workTool(model, 255).position, "Ground");
  assert.equal(workBinding(parked,"KeyI").flag,64);
  assert.equal(workBinding(parked,"KeyK"),undefined);
  for (const changes of [{work_pose:undefined},{speed:1},{wheels:[]},{cockpit_mask:0},{rotation:[1,0,0,0]}]) {
    assert.equal(workBinding({...parked,...changes},"KeyI"),undefined);
  }
  assert.equal(workBinding({...parked,work_pose:128,wheels:[]},"KeyK").flag,128);
  assert.equal(validWorkPose({...parked,work_pose:256}),false);
  const stock = new Box3(new Vector3(-1,0,-4.609), new Vector3(1,3.5,4.609));
  assert.ok(equipmentBounds(stock,model).min.z < -6.7 && stock.min.z === -4.609);
});

test("a name alone never grants a geometry or material fit", () => {
  const root = new Group(), mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({name:"BigTruck02"}));
  mesh.name = "BigTruck01_BigTruck02_0";
  root.add(mesh);
  const before = mesh.geometry;
  assert.equal(cargoEquipment(model,root),undefined);
  assert.equal(measureCarrierLamps(root),undefined);
  assert.equal(mesh.geometry,before);
});

function triangle(g,i) {
  const v = [0,1,2].map(j => new Vector3().fromBufferAttribute(g.attributes.position,g.index.getX(3*i+j)));
  const tri = new ExtendedTriangle(...v);
  return { tri, box:new Box3().setFromPoints(v), i };
}

test("both plates clear the frame at every byte and reset exactly without extra draws", privateModel, async () => {
  const {root,mesh} = await load(), source = mesh.geometry, stock = source.attributes.position.array.slice();
  const rig = cargoEquipment(model,root);
  assert.equal(rig.seconds,5);
  assert.equal(mesh.geometry,source);
  rig.set(.5);
  const g = mesh.geometry, fixed = [];
  assert.notEqual(g,source);
  assert.equal(g.groups.length,0);
  assert.equal(cargoEquipment(model,root),undefined);
  assert.ok(measureCarrierLamps(root));
  const sweep = new Box3(new Vector3(-87,387,-6),new Vector3(87,841,66.5));
  for (let t = 0; t < g.index.count / 3; t++) {
    if (t >= 4871 && t <= 4894) continue;
    const part = triangle(g,t);
    if (sweep.intersectsBox(part.box)) fixed.push(part);
  }
  let half;
  for (let byte = 1; byte <= 255; byte++) {
    rig.set(byte/255);
    const p = g.attributes.position;
    if (byte === 125) half = p.array.slice();
    for (let i = 6374; i < 6426; ++i) {
      const v = new Vector3().fromBufferAttribute(p,i);
      assert.ok(g.boundingBox.containsPoint(v));
      assert.ok(v.applyMatrix4(mesh.matrixWorld).y > -.00001);
    }
    for (let t = 4871; t <= 4894; ++t) {
      const ramp = triangle(g,t);
      for (const other of fixed) if (ramp.box.intersectsBox(other.box)) {
        assert.ok(!ramp.tri.intersectsTriangle(other.tri), "pose "+byte+" ramp "+t+" at face "+other.i);
      }
    }
  }
  for (const i of [6399,6425]) {
    const v = new Vector3().fromBufferAttribute(g.attributes.position,i).applyMatrix4(mesh.matrixWorld);
    assert.ok(Math.abs(v.y) < .00001 && v.z < -6.58);
  }
  rig.set(125/255);
  assert.deepEqual(g.attributes.position.array,half);
  assert.deepEqual(g.attributes.uv.array.subarray(0,source.attributes.uv.array.length),source.attributes.uv.array);
  assert.deepEqual(source.attributes.position.array,stock);
  let disposed = 0;
  g.addEventListener("dispose",() => ++disposed);
  rig.reset(); rig.reset(); rig.set(1);
  assert.equal(disposed,1);
  assert.equal(mesh.geometry,source);
});

test("out-of-range, missing and wrong-entity snapshots release only the local model",privateModel,async () => {
  const {root,mesh} = await load(), source = mesh.geometry;
  const state = { id:"one", vehicle_id:model, work_pose:255 };
  const world = worldWorkEquipment(root,model,"one");
  for (const [changes, distance] of [[{id:"two"},0],[{work_pose:undefined},0],[{work_pose:NaN},0],[{},91*91]]) {
    world.update(state,0,1/60);
    assert.notEqual(mesh.geometry,source);
    world.update({...state,...changes},distance,1/60);
    assert.equal(mesh.geometry,source);
  }
  world.reset();
});

test("transport optics stay on the measured apertures through parent transforms and fail closed on reindexing",privateModel,async () => {
  const {root,mesh} = await load(), parent = new Group();
  parent.add(root);
  parent.position.set(33,44,-7); parent.rotation.y = .78; parent.scale.setScalar(.85);
  const {geometry:g, headlights, brakes} = measureCarrierLamps(root);
  assert.equal(brakes,16);
  assert.equal(headlights,106);
  const {position:p,lensRole:roles} = g.attributes;
  assert.equal(g.userData.reverseLamps,true);
  assert.deepEqual(new Set(roles.array),new Set([1,6,7,8,9,11,12,15]));
  assert.ok(fitLensCoordinates(g).array.every(Number.isFinite));
  for (let i = 0; i < g.index.count; i += 3) {
    const t = triangle(g,i/3);
    assert.ok(t.tri.getArea() > 0);
    const a = roles.getX(g.index.getX(i));
    assert.equal(a,roles.getX(g.index.getX(i+1)));
    assert.equal(a,roles.getX(g.index.getX(i+2)));
  }
  for (let i = 0; i < p.count; ++i) {
    const role = roles.getX(i), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (role === 6 || role === 7) assert.ok(z > 4.3 && (role === 6 ? x > .96 : x < -.96));
    if (role === 8 || role === 9) assert.ok(z < -4.27 && (role === 8 ? x > .88 : x < -.88));
    if (role === 11) assert.ok(Math.abs(z + 4.2646) < .001 && y > .76 && y < .79 && Math.abs(x) > .89 && Math.abs(x) < 1);
  }
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.index.setX(0,mesh.geometry.index.getX(1));
  assert.equal(measureCarrierLamps(root),undefined);
  assert.equal(cargoEquipment(model,root),undefined);
});

test("prepared glass, wheel finishes, mirror mask and switched lamps coexist with extended ramps",privateModel,async () => {
  const {root,mesh} = await load(), original = mesh.geometry;
  const {prepareTrialSurfaces} = await import("../src/vehicles/tools/trialSurfaces.ts");
  const {prepareReviewLampDraw} = await import("../src/vehicles/tools/reviewLampDraw.ts");
  const {SERVICE_BRAKE_LAMP} = await import("../src/vehicles/tools/roadLensData.ts");
  const {VehicleFlags} = await import("../src/store/input/protocol/inputMasks.ts");
  const draw = prepareReviewLampDraw(model,root);
  assert.ok(draw);
  const restore = prepareTrialSurfaces(model,root);
  const prepared = mesh.geometry, mask = prepared.attributes.mirrorPane.array;
  assert.ok(mask instanceof Uint8Array && mask.some(Boolean));
  const glass = root.getObjectByName("BigTruck01_BigTruck02Alpha_0");
  const lines = root.getObjectByName("BigTruck01_BigTruck02Cutout_0");
  assert.ok(glass.material.transparent && !glass.material.depthWrite && !glass.material.alphaTest);
  assert.ok(lines.material.map && lines.material.alphaTest > 0 && !lines.material.transparent);
  for (const name of ["WheelFL010","WheelFR009","WheelBL011","WheelBR011"]) {
    const wheel = root.getObjectByName(name + "_BigTruck02_0");
    assert.ok(wheel.material.map && wheel.material !== mesh.material);
  }
  const rig = cargoEquipment(model,root);
  rig.set(1);
  assert.deepEqual(mesh.geometry.attributes.mirrorPane.array.subarray(0,mask.length),mask);
  assert.ok(measureCarrierLamps(root));
  for (const [flags,cluster,phase,reverse,state,visible] of [
    [VehicleFlags.HEADLIGHTS,0,0,false,[1,0,0,0],true],
    [0,8,0,false,[2,0,0,0],true],
    [0,SERVICE_BRAKE_LAMP,0,false,[0,1,0,0],true],
    [VehicleFlags.HAZARDS,0,.1,false,[0,0,2,2],true],
    [VehicleFlags.HAZARDS,0,.75,false,[0,0,1,1],false],
    [0,0,0,true,[0,0,0,0],true],
    [0,0,0,false,[0,0,0,0],false],
  ]) {
    draw.update(flags,cluster,phase,reverse);
    assert.deepEqual([...draw.mesh.geometry.attributes.lampState.array],state);
    assert.equal(draw.mesh.material.uniforms.reversePower.value,Number(reverse));
    assert.equal(draw.mesh.visible,visible);
  }
  rig.reset();
  assert.equal(mesh.geometry,prepared);
  draw.dispose();
  restore();
  assert.equal(mesh.geometry,original);
});
