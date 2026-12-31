import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from "three";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { applyShowroomPaint } from "../src/game/preview/garageVehiclePaint.ts";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { isCamaroFenderDecal, prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";

test("only the measured Camaro fender decals disappear on an owned car", () => {
  const scene = new Group();
  const badges = new MeshStandardMaterial({transparent:true});
  badges.name = "badges.001";
  const geometry = new BufferGeometry().setIndex([0,1,2, 2,1,3, 4,5,6, 6,5,7]);
  const decal = new Mesh(geometry,badges);
  decal.name = "BODY_badges";
  const grille = decal.clone();
  grille.name = "GRILL";
  scene.add(decal,grille);
  const camaro = prepareVehicleVisual(scene,"camaro");
  const other = prepareVehicleVisual(scene,"brz");
  assert.equal(camaro.root.children[0].visible,false);
  assert.equal(camaro.root.children[1].visible,true);
  assert.equal(camaro.root.children[1].material.transparent,true);
  assert.equal(other.root.children[0].visible,true);
  assert.equal(decal.visible,true);
  assert.equal(decal.material,badges);
  decal.add(new Group());
  assert.equal(isCamaroFenderDecal(decal),false,"Never hide nested trim");
  decal.clear();
  geometry.setIndex([0,1,2]);
  assert.equal(isCamaroFenderDecal(decal),false,"Review different mesh revisions");
  camaro.dispose();
  other.dispose();
  geometry.dispose();
  badges.dispose();
});

test("both Camaro fender graphics have solid body paint underneath", async t => {
  const bytes = await readFile(new URL("../public" + vehicleModelUrl("camaro"),import.meta.url));
  if (bytes.toString("ascii",0,4) !== "glTF") {
    if (process.env.REQUIRE_GARAGE_GLB === "1") assert.fail("Missing Camaro LFS model");
    return t.skip("Install the Camaro GLB to check fender coverage");
  }
  const {scene} = await loadVehicleGeometry(bytes);
  const car = prepareVehicleVisual(scene,"camaro");
  t.after(() => car.dispose());
  car.root.updateMatrixWorld(true);
  const decal = car.root.getObjectByName("BODY_badges");
  const body = car.root.getObjectByName("BODY");
  assert.equal(decal.visible,false);
  assert.equal(scene.getObjectByName(decal.name).visible,true);
  for (const name of ["REARBUMPER_badges","CHEVY_EMBLEM"]) {
    assert.equal(car.root.getObjectByName(name).visible,false,name);
    assert.equal(scene.getObjectByName(name).visible,true,name+" remains on the cached source");
  }
  for (const name of ["GRILL","BODY"]) {
    assert.equal(car.root.getObjectByName(name).visible,true,name);
  }
  applyShowroomPaint(car.root,"camaro","factory","#cc3344");
  assert.equal(body.material.color.getHex(),0xcc3344);
  assert.equal(body.material.transparent,false);
  const rays = new Raycaster(), sides = new Set();
  const positions = decal.geometry.getAttribute("position");
  for (let i=0; i<positions.count; i++) {
    const corner = new Vector3().fromBufferAttribute(positions,i).applyMatrix4(decal.matrixWorld);
    const side = Math.sign(corner.x);
    sides.add(side);
    const inward = new Vector3(-side,0,0);
    rays.set(corner.addScaledVector(inward,-.025),inward);
    const [hit] = rays.intersectObject(body,false);
    assert.ok(hit && Math.abs(hit.distance-.025)<.006,"Expected a painted fender within 6 mm");
  }
  assert.deepEqual(sides,new Set([-1,1]));
});
