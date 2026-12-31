import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Box3, Group, Matrix4, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { assembleAe86Parts } from "../src/vehicles/tools/ae86Parts.ts";
import { fitFactoryWheels } from "../src/vehicles/tools/factoryWheelFit.ts";

const all = {wing:"pandem", arches:"pandem", skirts:"pandem", hood:"mesa", fogs:"mesa"};
const full = {ae86_parts:all};
async function read(id) {
  const url = new URL("../public/models/vehicles/land/sports-cars/" + id + "/model.glb",import.meta.url);
  const bytes = await readFile(url).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (!bytes || bytes.toString("utf8",0,7) === "version") return;
  return (await loadVehicleGeometry(bytes)).scene;
}

test("the stock AE86 owns no kit geometry and incomplete donors fail closed", () => {
  const rig = assembleAe86Parts({});
  rig.choose({});
  assert.equal(rig.root.children.length,0);
  rig.dispose();
  assert.throws(() => assembleAe86Parts({mesa:new Group()}), /Missing AE86 hood/);
  assert.throws(() => assembleAe86Parts({pandem:new Group()}), /Missing AE86 wing/);
});

test("real AE86 packs support all five independent parts without changing a donor or hero", async t => {
  const [hero, pandem, mesa] = await Promise.all(["ae86","ae86-pandem","ae86-mesa"].map(read));
  if (!hero || !pandem || !mesa) return t.skip("Requires full AE86 and both private parts packs");
  const donors = new Set();
  for (const scene of [pandem,mesa]) scene.traverse(m => {
    if (m.isMesh) { donors.add(m.material); donors.add(m.geometry); }
  });
  const rig = assembleAe86Parts({pandem,mesa});
  t.after(() => rig.dispose());
  const slots = Object.keys(all);
  const visible = new Set();
  for (let i=0; i<32; i++) {
    const entries = Object.entries(all).filter((_,k) => i & (1 << k));
    rig.choose({ae86_parts:Object.fromEntries(entries)});
    const ids = [];
    rig.root.traverseVisible(m => { if (m.isMesh) ids.push(m.name); });
    visible.add(ids.join());
    for (const slot of slots) assert.equal(rig.root.getObjectByName("ae86-"+slot).visible,entries.some(([k])=>k===slot));
  }
  assert.equal(visible.size,32);
  rig.choose(full, (3 << 4) | (3 << 12));
  assert.equal(rig.hood.visible,false);
  assert.equal(rig.root.getObjectByName("ae86-fogs").visible,false);
  assert.equal(rig.wing.visible,true);
  const paint = new MeshStandardMaterial({color:"#166367",metalness:.53,roughness:.28});
  rig.choose(full,0,paint);
  const arches = rig.root.getObjectByName("ae86-arches-159-7");
  assert.equal(arches.material.color.getHexString(),"166367");
  assert.equal(arches.material.metalness,.53);
  assert.equal(rig.hood.visible,true);
  const owned = new Set(), disposed = new Set();
  rig.root.traverse(m => {
    if (!m.isMesh) return;
    for (const resource of [m.material,m.geometry]) {
      assert.ok(!donors.has(resource));
      owned.add(resource);
      resource.addEventListener("dispose", () => { assert.ok(!disposed.has(resource)); disposed.add(resource); });
    }
  });
  assert.equal(owned.size,26);
  assert.equal(rig.hood.children[0].geometry.attributes.position.count,413);
  assert.equal(rig.hood.children[0].geometry.index.count,2232);
  await t.test("carbon follows the stock crown without exposing the original paint", () => {
    hero.updateMatrixWorld(true);
    const skin = hero.getObjectByName("Plane012_3");
    const ray = new Raycaster();
    for (const x of [-.57,-.36,-.18,0,.18,.36,.57]) for (const z of [.89,1.10,1.30,1.48,1.66,1.74]) {
      ray.set(new Vector3(x-.02925,2,z),new Vector3(0,-1,0));
      const y = object => ray.intersectObject(object,true)[0].point.y;
      const gap = y(rig.hood) - y(skin);
      assert.ok(gap > 0 && gap < .011, "hood clearance " + [x,z,gap]);
    }
  });
  await t.test("both pop-ups clear every attached part through 60 degrees of travel", () => {
    const lids = hero.getObjectByName("Headlights");
    lids.attach(hero.getObjectByName("HeadlightLenses"));
    const lamp = [];
    lids.traverse(m => {
      if (!m.isMesh) return;
      const geometry = m.geometry.clone();
      geometry.boundsTree = new MeshBVH(geometry);
      lamp.push({m,geometry});
    });
    const shell = new MeshBVH(rig.hood.children[0].geometry.clone());
    for (let i=0;i<=60;i++) {
      lids.rotation.x = -i*Math.PI/180;
      lids.updateMatrixWorld(true);
      for (const {m,geometry} of lamp) assert.ok(!shell.intersectsGeometry(geometry,m.matrixWorld));
    }
  });
  await t.test("the installed flares and liners clear all four tires over steering and bump", () => {
    fitFactoryWheels(hero,"ae86");
    hero.updateMatrixWorld(true);
    const surfaces = [];
    rig.root.traverse(m => {
      if (!m.isMesh) return;
      const g = m.geometry.clone();
      g.computeBoundingBox();
      surfaces.push({tree:new MeshBVH(g),bounds:g.boundingBox,name:m.name});
    });
    // Stress poses cover -50..+60 mm relative to the mounted hub.
    // They do not change or prescribe the game's suspension settings.
    for (const corner of ["FL","FR","RL","RR"]) {
      const wheel = hero.getObjectByName("Wheel_"+corner);
      const tire = wheel.children.find(m => m.material.name === "TireMaterial.002");
      const g = tire.geometry.clone().applyMatrix4(tire.matrixWorld);
      g.computeBoundingBox();
      const center = g.boundingBox.getCenter(new Vector3());
      g.translate(-center.x,-center.y,-center.z);
      g.boundsTree = new MeshBVH(g);
      const lock = corner[0] === "F" ? 17 : 0;
      for (let n=-lock;n<=lock;n++) for (let h=-5;h<=6;h++) for (const roll of [0,.73]) {
        const pose = new Matrix4().makeTranslation(center.x,center.y+h/100,center.z)
          .multiply(new Matrix4().makeRotationY(n*.04)).multiply(new Matrix4().makeRotationX(roll));
        const box = new Box3().copy(g.boundingBox).applyMatrix4(pose);
        for (const {tree,bounds,name} of surfaces) if (box.intersectsBox(bounds))
          assert.ok(!tree.intersectsGeometry(g,pose),[corner,n,h,roll,name].join(" "));
      }
    }
  });
  rig.dispose();
  assert.equal(disposed.size,owned.size);
  paint.dispose();
});
