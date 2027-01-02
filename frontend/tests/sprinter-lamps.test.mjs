import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Group} from "three";
import {cleanTouringIdentity} from "../src/vehicles/tools/touringIdentity.ts";
import {trialPlateMounts} from "../src/vehicles/cosmetics/trialPlateFit.ts";
import {measureSprinterLamps} from "../src/vehicles/tools/sprinterLamps.ts";
import {prepareReviewLampDraw} from "../src/vehicles/tools/reviewLampDraw.ts";
import {auditReviewLamps} from "../src/vehicles/tools/reviewLamps.ts";
import {cargoEquipment} from "../src/vehicles/tools/cargoEquipment.ts";
import {VehicleFlags} from "../src/store/input/protocol/inputMasks.ts";
import {SERVICE_BRAKE_LAMP} from "../src/vehicles/tools/roadLensData.ts";

const id = "review-sprinter-2006";
test("a van missing its pillar atlas cannot receive generic cabin lamps", () => {
  const root = new Group();
  assert.equal(measureSprinterLamps(root),undefined);
  assert.equal(prepareReviewLampDraw(id,root),undefined);
  assert.equal(auditReviewLamps(id,root).ok,false);
});

const donor = process.env.AVENSKY_SPRINTER_GLB;
test("Sprinter road circuits stay on their pillars when both cargo doors move", {skip:!donor}, async () => {
  const {loadVehicleGeometry} = await import("../scripts/load-vehicle-geometry.mjs");
  const {scene} = await loadVehicleGeometry(await readFile(donor));
  const container = new Group();
  container.position.set(10,-2,3);
  container.rotation.y = .81;
  container.add(scene);
  const rest = measureSprinterLamps(scene);
  assert.ok(rest && rest.headlights > 0 && rest.brakes > 0);
  const role = rest.geometry.attributes.lensRole, p = rest.geometry.attributes.position;
  assert.deepEqual([...new Set(role.array)].sort((a,b)=>a-b),[1,4,5,6,7,11,12,15]);
  for (const side of [-1,1]) {
    for (const code of [1,4,11,12,15]) {
      assert.ok(role.array.some((value,i) => value === code && side*p.getX(i)>0));
    }
    for (const end of [-1,1]) {
      assert.ok(role.array.some((value,i) => value === (side > 0 ? 6 : 7) && side*p.getX(i)>0 && end*p.getZ(i)>0));
    }
  }
  const rig = cargoEquipment(id,scene);
  assert.ok(rig);
  rig.set(1);
  const draw = prepareReviewLampDraw(id,scene);
  assert.ok(draw);
  assert.deepEqual(draw.mesh.geometry.attributes.position.array,p.array);
  assert.ok(draw.mesh.geometry.attributes.turnEdge.array.every(n=>!n));
  draw.update(VehicleFlags.HEADLIGHTS | VehicleFlags.HAZARDS,SERVICE_BRAKE_LAMP|8,.1,true);
  assert.ok(draw.mesh.visible);
  assert.equal(draw.mesh.material.uniforms.reversePower.value,1);
  draw.update(0,0);
  assert.equal(draw.mesh.visible,false);
  draw.dispose();
  rest.geometry.dispose();
  rig.reset();
  scene.getObjectByName("Vitre").visible=false;
  assert.equal(measureSprinterLamps(scene),undefined);
});

test("Sprinter trim cleanup preserves lamp, door and plate geometry", {skip:!donor}, async () => {
  const {loadVehicleGeometry} = await import("../scripts/load-vehicle-geometry.mjs");
  const {scene} = await loadVehicleGeometry(await readFile(donor));
  const cells = new Map([
    ["Autre",[[1167,1295],[3456,3457]]], ["Mesh004_1",[[0,138]]], ["Mesh004",[[0,15]]],
    ["Mesh003_1",[[94,231]]], ["Mesh003",[[710,725]]],
  ]);
  const source = new Map([...cells.keys()].map(name => [name, scene.getObjectByName(name).geometry]));
  const parked = measureSprinterLamps(scene);
  const restore = cleanTouringIdentity(id,scene);
  assert.ok(restore);
  for (const [name,original] of source) {
    const changed = scene.getObjectByName(name).geometry;
    assert.notEqual(changed,original);
    for (const [key,attribute] of Object.entries(original.attributes)) assert.equal(changed.attributes[key],attribute);
    const expected = original.index.array.slice();
    for (const [a,b] of cells.get(name)) expected.fill(original.index.getX(0),3*a,3*b);
    assert.deepEqual(changed.index.array,expected);
  }
  const rig = cargoEquipment(id,scene);
  for (const t of [0,.45,1,0]) {
    rig.set(t);
    const plates = trialPlateMounts(scene,id);
    assert.deepEqual(plates.map(p=>p.host.name).sort(),["Autre","Mesh004"]);
    const lit = measureSprinterLamps(scene);
    assert.deepEqual(lit.geometry.attributes.position.array,parked.geometry.attributes.position.array);
    assert.deepEqual(lit.geometry.attributes.lensRole.array,parked.geometry.attributes.lensRole.array);
    lit.geometry.dispose();
  }
  parked.geometry.dispose();
  rig.reset();
  restore();
  for (const [name,g] of source) assert.equal(scene.getObjectByName(name).geometry,g);
  scene.getObjectByName("Mesh003").visible=false;
  assert.equal(cleanTouringIdentity(id,scene),undefined);
  for (const [name,g] of source) assert.equal(scene.getObjectByName(name).geometry,g);
});
