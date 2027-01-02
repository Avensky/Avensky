import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { municipalEquipment } from "../src/vehicles/tools/municipalEquipment.ts";

function fixture() {
  const scene = new Group();
  function part(name, parent = scene, node = new Group()) {
    node.name = name;
    parent.add(node);
    return node;
  }
  part("stabilizer_pads").position.y = .2;
  part("stabilizer_shafts").userData.shaftLength = .5;
  const table = part("ladder_turntable"), base = part("ladder_base", table);
  const fly = part("ladder_fly_3", part("ladder_fly_2", part("ladder_fly_1", base)));
  for (const side of ["L", "R"]) {
    part("lift_ram_" + side + "_barrel", table);
    part("lift_ram_" + side + "_rod", base).position.z = 1;
  }
  const fixed = part("fittings");
  fixed.userData.responseOptics = "body";
  const material = new MeshStandardMaterial({name:"fire_lenses"});
  const lens = n => new Mesh(new BufferGeometry().setAttribute("uv",
    new Float32BufferAttribute(new Float32Array(2*n),2)),material);
  fixed.add(lens(1400));
  part("ladder_fly_3_fittings",fly,lens(48)).userData.responseOptics = "ladder";
  return scene;
}

function verify(root) {
  const id = "review-fire-engine";
  const fly = root.getObjectByName("ladder_fly_3"), tip = root.getObjectByName("ladder_fly_3_fittings");
  const original = tip.material, z = fly.position.z;
  const rig = municipalEquipment(id,root);
  assert.ok(rig?.road);
  const pixels = tip.material.emissiveMap.image.data;
  const lit = (row, col = 4) => pixels.slice(4*(8*row+col),4*(8*row+col)+3).some(Boolean);
  const off = {lights:"off", signal:"off", brake:false, reverse:false, work:false};
  rig.set(1);
  assert.ok(fly.position.z > z+1);
  rig.lights(true,true);
  rig.road({...off,signal:"left",reverse:true},true);
  assert.equal(rig.tick(.1),false);
  assert.deepEqual([lit(0),lit(2,0),lit(2),lit(3),lit(4),lit(6),lit(7),lit(8),lit(12)],
    [false,true,false,true,false,false,true,true,false]);
  rig.road({...off,lights:"high",signal:"right",brake:true,work:true},true);
  rig.tick(.1);
  assert.deepEqual([lit(0),lit(1),lit(2,0),lit(2),lit(3),lit(4),lit(6),lit(7),lit(12)],
    [true,true,false,true,false,true,true,true,true]);
  rig.lights(false,false);
  rig.road({...off,signal:"hazards"},false);
  assert.equal(rig.tick(.1),true);
  assert.ok(lit(3) && lit(4) && !lit(7) && !lit(8));
  rig.tick(.42);
  assert.ok(!lit(3) && !lit(4));
  rig.road(off,false);
  assert.equal(rig.tick(.01),false);
  rig.reset();
  assert.equal(fly.position.z,z);
  assert.equal(tip.material,original);
  assert.equal(rig.tick(.1),false);
}
test("aerial inspection separates road, work and warning lights during extension", () => verify(fixture()));
const donor = process.env.AVENSKY_FIRE_ENGINE_GLB;
test("aerial circuits on the fitted truck", {skip:!donor}, async () => {
  const {loadVehicleGeometry} = await import("../scripts/load-vehicle-geometry.mjs");
  const {scene} = await loadVehicleGeometry(await readFile(donor));
  verify(scene);
});
