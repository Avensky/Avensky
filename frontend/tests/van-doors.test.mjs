import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Group, Matrix4 } from "three";
import { vanDoors } from "../src/vehicles/tools/vanDoors.ts";
import { measureWorkLamps } from "../src/vehicles/tools/workLampLenses.ts";
import { fitVehicleMirrors } from "../src/vehicles/tools/vehicleMirrors.ts";

test("van doors need both original cargo skins and glazing", () => {
  const fake = new Group();
  fake.add(Object.assign(new Group(), {name:"Van01_Van01_0"}));
  assert.equal(vanDoors(fake), undefined);
  fake.add(Object.assign(new Group(), {name:"Van01_Van01Glass_0"}));
  assert.equal(vanDoors(fake), undefined);
});

const file = process.env.AVENSKY_VAN_GLB;
test("full van door sweep preserves the actual sheet metal, glass, stationary lamps and stock restoration",
  { skip: !file }, async () => {
    const { loadVehicleGeometry } = await import("../scripts/load-vehicle-geometry.mjs");
    const { MeshBVH } = await import("three-mesh-bvh");
    const { scene } = await loadVehicleGeometry(await readFile(file));
    const van = scene.clone(true);
    const shell = van.getObjectByName("Van01_Van01_0"), glass = van.getObjectByName("Van01_Van01Glass_0");
    const original = shell.geometry, windows = glass.geometry;
    const restore = fitVehicleMirrors(van, "stage-van");
    const stock = shell.geometry;
    assert.ok(stock.hasAttribute("mirrorPane"));
    const atRest = measureWorkLamps("stage-van",van);
    const rig = vanDoors(van);
    assert.ok(rig);
    assert.equal(shell.geometry,stock);
    rig.set(1);
    van.updateMatrixWorld(true);
    const l = van.getObjectByName("Van cargo left"), r = van.getObjectByName("Van cargo right");
    assert.ok(l && r && van.getObjectByName("Cargo hinges").count === 12);
    for (const [i,door] of [l,r].entries()) {
      const bounds = new Box3().setFromObject(door,true);
      assert.ok(bounds.min.z < -3.8 && bounds.min.z > -3.9);
      assert.ok(i ? bounds.max.x < -.79 : bounds.min.x > .79);
      const panel = door.getObjectByName("Cargo door"), pane = door.getObjectByName("Cargo glazing");
      assert.equal(panel.geometry.index.count,(i ? 135 : 94)*3);
      assert.equal(pane.geometry.index.count,60);
      assert.equal(pane.material,glass.material);
      assert.equal(panel.material,shell.material);
      assert.ok(panel.geometry.attributes.mirrorPane.array.every(n => n === 0));
      for (const [part,source] of [[panel,stock],[pane,windows]]) {
        const uv = source.attributes.uv;
        const keys = new Set(Array.from({length:uv.count}, (_,j) => [uv.getX(j),uv.getY(j)].join(",")));
        const selected = part.geometry.attributes.uv;
        for (let j = 0; j < selected.count; j++) assert.ok(keys.has([selected.getX(j),selected.getY(j)].join(",")));
      }
    }
    const deployed = measureWorkLamps("stage-van",van);
    assert.deepEqual(deployed.geometry.attributes.position.array,atRest.geometry.attributes.position.array);
    atRest.geometry.dispose();
    deployed.geometry.dispose();
    const parked = [shell,glass,van.getObjectByName("Cargo jamb")];
    const parts = [...parked,...l.children,...r.children];
    const trees = new Map(parts.map(part => [part,new MeshBVH(part.geometry,{indirect:true})]));
    const matrix = new Matrix4();
    // Exclude the zero-area slots left behind to preserve the lamp and mirror
    // triangle addresses. Check each original surface and the new edge folds.
    function clear(a,b) {
      matrix.copy(a.matrixWorld).invert().multiply(b.matrixWorld);
      const hit = trees.get(a).bvhcast(trees.get(b),matrix,{
        intersectsTriangles(u,v) {
          return u.getArea() > 1e-11 && v.getArea() > 1e-11 && u.intersectsTriangle(v);
        },
      });
      assert.equal(hit,false,a.name + " touched " + b.name);
    }
    for (let byte = 1; byte <= 255; byte++) {
      rig.set(byte/255);
      van.updateMatrixWorld(true);
      for (const base of parked) for (const part of [...l.children,...r.children]) clear(base,part);
      for (const a of l.children) for (const b of r.children) clear(a,b);
    }
    rig.set(.3);
    rig.set(0);
    assert.equal(shell.geometry,stock);
    assert.equal(glass.geometry,windows);
    assert.equal(van.getObjectByName("Cargo hinges"),undefined);
    assert.equal(scene.getObjectByName(shell.name).geometry,original);
    rig.set(.64);
    rig.reset();
    rig.reset();
    restore();
    assert.equal(shell.geometry,original);
    const wrong = original.clone();
    wrong.index.setX(0,wrong.index.getX(0)+1);
    shell.geometry = wrong;
    assert.equal(vanDoors(van),undefined);
    wrong.dispose();
    shell.geometry = original;
    glass.position.x += .125;
    assert.equal(vanDoors(van),undefined);
  });
