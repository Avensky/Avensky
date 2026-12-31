import { test } from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { mountHood } from "../src/vehicles/cosmetics/hoodFit.ts";
import { heroAppearanceForSave, normalizeHeroAppearance } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { sharedUpgrades } from "../src/vehicles/cosmetics/sharedUpgrades.ts";
import { mountRoadFlaps } from "../src/vehicles/tools/wrxRally.ts";
import { flapModels, hoodModels } from "../src/vehicles/cosmetics/hoodOptions.ts";
import { ridePresets, rideFor, ridePayload, saveRide } from "../src/net/rideSetup.ts";

test("an FR-S and Sierra can exchange supported gear without replacing a body kit or registration",()=>{
  const look=normalizeHeroAppearance({trailKit:"baja",coast_base:"frs",coast_kit:"v2"},"brz");
  const saved=heroAppearanceForSave(look,"brz");
  assert.equal(saved.coast_base,"frs");
  assert.equal(saved.coast_kit,"v2");
  for(const model of hoodModels) {
    const donor=model==="brz"?"sierra":"brz";
    assert.deepEqual(sharedUpgrades(donor,model,saved),{trailKit:"baja"});
  }
  for(const model of ["tank","timecar","unknown"]) {
    assert.deepEqual(sharedUpgrades("brz",model,saved),{});
    assert.deepEqual(sharedUpgrades(model,"brz",saved),{});
    assert.equal(heroAppearanceForSave(look,model).trailKit,undefined);
  }
  assert.equal(normalizeHeroAppearance({trailKit:"baja",ae86_parts:{hood:"mesa"}},"ae86").trailKit,"factory");
  assert.equal(heroAppearanceForSave({...look,trailKit:"factory"},"brz").trailKit,undefined);
  assert.equal(normalizeHeroAppearance({trailKit:"bad"},"brz").trailKit,"factory");
});

test("rail needs both supports, follows the hood, responds to lights and leaves no duplicates",()=>{
  for(const [car,sign] of [["brz",-1],["sierra",1]]) {
    const mesh=new Mesh(new BoxGeometry(1.4,.03,1.15).translate(0,.7,sign*1.4),new MeshStandardMaterial());
    const original=mesh.geometry;
    const rig=mountHood(mesh,car,[1.4,.65,1.15,.7],true);
    for(const trailKit of ["rally","baja","rally"]) {
      rig.update({trailKit});
      rig.update({trailKit});
      const rail=mesh.getObjectByName("Avensky Rally hardware");
      assert.ok(rail && rail.position.z * sign > 1.4);
      assert.equal(rail.parent.children.length,1);
      assert.equal(rail.parent.parent,mesh);
      const lens=rail.getObjectByName("Rally optic");
      rig.setLights(false);
      assert.equal(lens.material.emissiveIntensity,0);
      rig.setLights(true);
      assert.ok(lens.material.emissiveIntensity>1);
    }
    rig.update({trailKit:"factory"});
    assert.equal(mesh.children.length,0);
    rig.dispose();
    assert.equal(mesh.geometry,original);
  }
  const half=new Mesh(new BoxGeometry(.55,.03,1).translate(.3,.7,1.4));
  const failed=mountHood(half,"sierra",[1.4,.6,1,.7],true);
  failed.update({trailKit:"baja"});
  assert.equal(half.children.length,0);
  failed.dispose();
});

test("measured chassis receive four guards in the neutral body frame and restore cleanly",()=>{
  const root = new Group();
  for (const id of flapModels) {
    const fit = mountRoadFlaps(root,id);
    const rubber = fit.group.getObjectByName("Rally rubber");
    rubber.geometry.computeBoundingBox();
    const {min,max} = rubber.geometry.boundingBox;
    assert.ok(min.x < -.65 && max.x > .65 && min.z < -1.4 && max.z > .7,id);
    if (id==="sierra") {
      assert.ok(max.z < 1.54 && max.z > 1.48);
      assert.ok(min.z < -2.17 && min.z > -2.28);
      assert.ok(min.y > -1.04 && min.y < -.97);
    }
    fit.dispose();
    assert.equal(root.children.length,0);
  }
  assert.equal(mountRoadFlaps(root,"tank"),undefined);
});

test("Rally and Baja use the ordinary ride protocol and revert without active suspension flags",()=>{
  for(const model of ["brz","sierra","camaro","ae86"]) {
    for(const name of ["Rally","Baja"]) {
      saveRide(model,ridePresets[name]);
      const ride=rideFor(model);
      assert.equal(ride.height,2);
      assert.ok(ride.rebound>0 && ride.front<0 && ride.rear<0);
      assert.deepEqual(ridePayload(model),{ride});
      assert.equal(ride.compression, name==="Baja"?1:-1);
    }
    saveRide(model,ridePresets.Stock);
    assert.deepEqual(ridePayload(model),{});
  }
});
test("the two 86 bodies share a chassis but keep independent tire and suspension choices per copy",async()=>{
  const { commitGear, trailPackage, installedGear } = await import("../src/game/heroes/buildRecipe.ts");
  const { setGarageCopyContext } = await import("../src/net/garageCopyContext.ts");
  const { applyRoadSetup, saveTires, saveBuild } = await import("../src/net/rideSetup.ts");
  const { stockTires } = await import("../src/net/tireSetup.ts");
  const old = globalThis.localStorage;
  const storage = new Map();
  globalThis.localStorage = {
    getItem:key=>storage.get(key) ?? null,
    setItem:(key,value)=>storage.set(key,value),
    removeItem:key=>storage.delete(key),
  };
  const choose = copy => setGarageCopyContext("racer","slot",{brz:copy});
  const at = {compound:"all-terrain",front:0,rear:0};
  try {
    for (const [copy,base,kit,preset,tread] of [[1,"frs","rally","Rally","at"],[2,"gt86","baja","Baja","mud"]]) {
      choose(copy);
      saveBuild("brz",{stages:{tires:2,suspension:1},gearbox:"sport"});
      const before = installedGear("brz");
      const look = normalizeHeroAppearance({coast_base:base,coast_kit:"v1"},"brz");
      const bundle = trailPackage("brz",look,kit);
      assert.deepEqual(installedGear("brz"),before);
      assert.equal(bundle.look.wheels.front.tread,tread);
      assert.equal(bundle.look.wheels.rear.tread,tread);
      assert.equal(commitGear("brz",bundle.gear,[]),true);
      assert.deepEqual(ridePayload("brz").ride,{...ridePresets[preset],tire_setup:at,
        stages:{tires:2,suspension:1},gearbox:"sport"});
    }
    choose(1);
    assert.equal(ridePayload("brz").ride.spring,-2);
    assert.equal(saveTires("brz",stockTires),true);
    assert.equal(ridePayload("brz").ride.tire_setup,undefined);
    assert.deepEqual(rideFor("brz"),ridePresets.Rally);
    choose(2);
    const reloaded = await import("../src/net/tireSetup.ts?trail-reload");
    assert.deepEqual(reloaded.tiresFor("brz"),at);
    assert.deepEqual(rideFor("brz"),ridePresets.Baja);
    saveRide("brz",ridePresets.Stock);
    assert.deepEqual(ridePayload("brz").ride.tire_setup,at);
    assert.equal(applyRoadSetup("brz","factory"),true);
    assert.equal(ridePayload("brz").ride.tire_setup,undefined);
    assert.equal(ridePayload("brz").ride.gearbox,"sport");
  } finally {
    setGarageCopyContext(null,null,{});
    if (old === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = old;
  }
});
