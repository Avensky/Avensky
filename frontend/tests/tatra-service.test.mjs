import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Group, Matrix4, Vector3 } from "three";
import { VehicleFlags } from "../src/store/input/protocol/inputMasks.ts";
import { prepareTatraBed, showTatraBed } from "../src/vehicles/tatraBed.ts";
import { measureTatraLamps } from "../src/vehicles/tools/tatraLamps.ts";
import { prepareReviewLampDraw } from "../src/vehicles/tools/reviewLampDraw.ts";
import { bindLampFit, fittedBeamMounts } from "../src/vehicles/tools/completeRoadLamps.ts";
import { SERVICE_BRAKE_LAMP } from "../src/vehicles/tools/roadLensData.ts";
import { auditReviewLamps } from "../src/vehicles/tools/reviewLamps.ts";

const id = "stage-tatra-815";
const named = name => Object.assign(new Group(), { name });
test("Tatra rejects broken lamp and hinge hierarchies and handles empty or stale payloads", () => {
  const root = new Group(), bed = named("TatraBedPivot"), gate = named("TatraTailgatePivot");
  root.add(bed, gate);
  assert.equal(prepareTatraBed(root), undefined);
  assert.equal(measureTatraLamps(root), undefined);
  bed.add(gate);
  const rig = prepareTatraBed(root);
  assert.ok(rig);
  showTatraBed(rig, .10, .3, 1);
  assert.ok(rig.load.visible && bed.rotation.x < 0 && gate.rotation.x === 0);
  showTatraBed(rig, 2, 500, 1);
  assert.ok(Math.abs(bed.rotation.x + .78) < 1e-6 && Math.abs(gate.rotation.x - .95) < 1e-6);
  assert.ok(rig.load.scale.y < 1.35);
  showTatraBed(rig, NaN, NaN, 1);
  assert.ok(!rig.load.visible && Math.abs(bed.rotation.x) < 1e-6 && Math.abs(gate.rotation.x) < 1e-6);
});

const file = process.env.AVENSKY_TATRA_GLB;
test("Tatra real lenses, controls, moving spare mounts and gate clearances", { skip: !file }, async () => {
  const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
  const { MeshBVH } = await import("three-mesh-bvh");
  const { scene } = await loadVehicleGeometry(await readFile(file));
  const car = scene.clone(true), parent = new Group();
  parent.position.set(10, 2, -9);
  parent.rotation.y = .49;
  parent.add(car);
  const rig = prepareTatraBed(car);
  assert.ok(rig);
  const spares = ["Object_41","Object_43","Object_45"].map(name => car.getObjectByName(name));
  const tail = car.getObjectByName("TatraTailgate");
  const cab = ["Object_4","Object_8"].map(name => car.getObjectByName(name));
  const trees = cab.map(part => new MeshBVH(part.geometry, { indirect: true }));
  for (const part of [...spares,tail]) part.geometry.boundsTree = new MeshBVH(part.geometry, { indirect: true });
  for (const tire of spares) {
    assert.equal(tire.parent, rig.bed);
    assert.equal(scene.getObjectByName(tire.name).parent, scene);
    assert.equal(tire.geometry, scene.getObjectByName(tire.name).geometry);
  }
  const relative = new Matrix4();
  for (const angle of [0, .035, .16, .35, .55, .65, .78, 0]) {
    showTatraBed(rig, angle, angle < .55 ? 9.38 : 0, 1);
    parent.updateMatrixWorld(true);
    assert.equal(rig.load.visible, angle < .55);
    assert.ok(Math.abs(rig.bed.rotation.x + angle) < 1e-6);
    assert.ok(new Box3().setFromObject(tail,true).min.y > parent.position.y + 1);
    for (const part of [...spares,tail]) for (const [i, chassis] of cab.entries()) {
      relative.copy(chassis.matrixWorld).invert().multiply(part.matrixWorld);
      assert.equal(trees[i].intersectsGeometry(part.geometry, relative), false, part.name);
    }
  }
  assert.deepEqual(auditReviewLamps(id, car), { ok: true, headlights: 492, brakes: 12 });
  const draw = prepareReviewLampDraw(id, car);
  const { geometry, material } = draw.mesh;
  const { lensRole, turnEdge, lampState, position } = geometry.attributes;
  assert.equal(geometry.index.count, 884 * 3);
  assert.ok(turnEdge.array.every(x => x === 0));
  for (const [role, side] of [[6,1],[7,-1]]) {
    const zones = new Set();
    for (let i = 0; i < lensRole.count; i++) if (lensRole.getX(i) === role) {
      assert.ok(position.getX(i) * side > 0);
      zones.add(position.getZ(i) < 0 ? "rear" : position.getZ(i) > 3 ? "front" : "side");
    }
    assert.deepEqual(zones,new Set(["front","side","rear"]));
  }
  assert.ok(lensRole.array.some(r => r === 11) && lensRole.array.some(r => r === 12));
  const unbind = bindLampFit("haul-test", id, geometry);
  const beams = fittedBeamMounts("haul-test", id);
  assert.ok(beams.length === 2 && beams.every(p => Math.abs(p[1]-.947) < .003 && Math.abs(p[2]-3.568)<.003));
  unbind();
  assert.equal(fittedBeamMounts("haul-test", id), undefined);
  const { HEADLIGHTS, BLINKER_LEFT, BLINKER_RIGHT, HAZARDS } = VehicleFlags;
  for (const [mask, cluster, t, reverse, expected] of [
    [HEADLIGHTS,0,0,false,[1,0,0,0]],
    [BLINKER_LEFT,0,0,false,[0,0,2,0]],
    [BLINKER_RIGHT,0,.6,false,[0,0,0,1]],
    [HAZARDS,8|SERVICE_BRAKE_LAMP,.2,true,[2,1,2,2]],
    [0,0,0,true,[0,0,0,0]],
    [0,0,0,false,[0,0,0,0]],
  ]) {
    draw.update(mask,cluster,t,reverse);
    assert.deepEqual(Array.from(lampState.array),expected);
    assert.equal(material.uniforms.reversePower.value,Number(reverse));
    assert.equal(draw.mesh.visible,reverse || !!(expected[0] || expected[1] || expected[2] === 2 || expected[3] === 2));
  }
  draw.dispose();
  const pane = car.getObjectByName("Object_6");
  pane.position.add(new Vector3(.01,0,0));
  assert.equal(measureTatraLamps(car),undefined);
  pane.position.x -= .01;
  car.add(pane.clone());
  assert.equal(measureTatraLamps(car),undefined);
});
