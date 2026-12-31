import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Box3, Vector3, Group, Mesh, PlaneGeometry } from "three";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { mountWorkshopPaint } from "../src/vehicles/cosmetics/panelFinish.ts";
import { normalizeHeroAppearance, heroAppearanceForSave } from "../src/vehicles/cosmetics/heroLoadouts.ts";
import { availableSlots } from "../src/vehicles/cosmetics/bodyKits.ts";
import { trimTravel } from "../src/vehicles/cosmetics/kitClearance.ts";

test("a nearby obstruction limits travel on either side of a transformed car",()=>{
  for (const direction of [-1,1]) {
    const root=new Group(),part=new Mesh(new PlaneGeometry(1,1,2,2));
    const obstacle=new Mesh(new PlaneGeometry(.5,.5));
    root.position.set(3,5,-7);
    root.rotation.y=.8;
    obstacle.position.z=direction*.015;
    root.add(part,obstacle);
    root.updateMatrixWorld();
    const travel=new Float32Array(9).fill(.045);
    trimTravel(root,part,new Set([part]),"z",direction,travel);
    assert.ok(Math.abs(travel[4]-.014)<.00001);
    assert.ok(travel[0]>.044);
  }
});

const fit = {
  brz: {spoiler:"TRUNK_SPOILER",frontBumper:"Mesh191_body_0",rearBumper:"BUMPER_REAR",exhaust:"MUFFLER_LEFT_01"},
  camaro: {spoiler:"TRUNK_WING",frontBumper:"FRONT_BUMPER",rearBumper:"REARBUMPER_2",exhaust:"MUFFLERS"},
  "supra-1998":{frontBumper:"bumper_f0001_3",rearBumper:"bumper_r0001_3"}
};
for (const [id,names] of Object.entries(fit)) test(id+" body kit fit, clearance and stock restoration",async t=>{
  const raw=await readFile(new URL("../public"+vehicleModelUrl(id),import.meta.url));
  if (raw.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1") return t.skip("Hydrate "+id);
  const {scene}=await loadVehicleGeometry(raw);
  const car=prepareVehicleVisual(scene,id);
  car.root.updateMatrixWorld(true);
  const center=name=>new Box3().setFromObject(car.root.getObjectByName(name)).getCenter(new Vector3());
  const forward=center(names.frontBumper).sub(center(names.rearBumper)).normalize();
  const originals=new Map();
  car.root.traverse(m=>{if(m.isMesh) originals.set(m,{geo:m.geometry,parent:m.parent});});
  const workshop=mountWorkshopPaint(car.root,id);
  assert.deepEqual(availableSlots(id),Object.keys(names));
  for (const style of ["sport","track"]) {
    const value=normalizeHeroAppearance(Object.fromEntries(Object.keys(names).map(k=>[k,style])),id);
    const saved=heroAppearanceForSave(value,id);
    assert.deepEqual(normalizeHeroAppearance(saved,id),value);
    await workshop.update(value);
    for (const [slot,name] of Object.entries(names)) {
      const mesh=car.root.getObjectByName(name);
      assert.ok(mesh?.isMesh,name);
      const {geo,parent}=originals.get(mesh);
      assert.equal(mesh.parent,parent);
      assert.ok(mesh.geometry!==geo,id+" "+name+" not installed");
      assert.equal(mesh.geometry.index.count,geo.index.count);
      const a=geo.attributes.position,b=mesh.geometry.attributes.position;
      const before=new Vector3(),after=new Vector3();
      let peak=0,fixed=0;
      for(let i=0;i<a.count;i++){
        const dx=b.getX(i)-a.getX(i),dy=b.getY(i)-a.getY(i),dz=b.getZ(i)-a.getZ(i);
        assert.equal(dx,0);
        if(slot!=="spoiler")assert.equal(dy,0);
        else assert.equal(dz,0);
        const distance=Math.hypot(dx,dy,dz);
        if(distance===0)fixed++;
        else {
          before.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);
          after.fromBufferAttribute(b,i).applyMatrix4(mesh.matrixWorld);
          const change=after.sub(before);
          assert.ok(change.y>=-1e-6,name+" lowers ground clearance");
          if (slot!=="spoiler") {
            const outward=change.dot(forward)*(slot==="frontBumper"?1:-1);
            assert.ok(outward>.95*change.length(),name+" moves toward axle");
          }
        }
        peak=Math.max(peak,distance);
      }
      console.log(id,slot,style,"fixed vertices",fixed,"peak mm",Math.round(peak*1000));
      assert.ok(fixed>0 && peak>.003 && peak<.067,name);
    }
  }
  if(names.exhaust) {
    for(const rearBumper of ["factory","sport","track"]) for(const exhaust of ["factory","sport","track"]) {
      await workshop.update(normalizeHeroAppearance({rearBumper,exhaust},id));
      for(const [slot,option] of Object.entries({rearBumper,exhaust})) {
        const mesh=car.root.getObjectByName(names[slot]);
        assert.equal(mesh.geometry===originals.get(mesh).geo,option==="factory",slot+" "+option);
      }
    }
  }
  await workshop.update(normalizeHeroAppearance({},id));
  for (const [mesh,{geo}] of originals) assert.equal(mesh.geometry===geo,true,mesh.name);
  workshop.dispose();
  car.dispose();
});

test("kit saves discard unavailable and unknown profiles",()=>{
  const style={spoiler:"sport",frontBumper:"sport",rearBumper:"unknown",exhaust:"track"};
  for(const car of ["mini","supra-1998"]){
    const saved=heroAppearanceForSave(normalizeHeroAppearance(style,car),car);
    assert.equal(saved.frontBumper,car==="mini"?undefined:"sport");
    for(const k of ["spoiler","rearBumper","exhaust"])assert.equal(saved[k],undefined);
  }
});
import { sharedUpgrades, wingGain } from "../src/vehicles/cosmetics/sharedUpgrades.ts";
import { hoodModels } from "../src/vehicles/cosmetics/hoodOptions.ts";

test("saved upgrade transfer intersects mounts and keeps unrelated draft choices",()=>{
  const source={spoiler:"track",frontBumper:"sport",rearBumper:"factory",exhaust:"sport",
    hoodShell:"power",hoodVents:"extractors",body:"#ffffff",plate:"DONOR",wheels:{}};
  const hood={hoodShell:"power",hoodVents:"extractors"};
  for(const from of hoodModels) for(const to of hoodModels){
    const patch=sharedUpgrades(from,to,source);
    const expected=from===to ? {} : {...hood};
    if(from!==to) for (const key of ["spoiler","frontBumper","exhaust"]) {
      if(availableSlots(from).includes(key)&&availableSlots(to).includes(key))expected[key]=source[key];
    }
    assert.deepEqual(patch,expected);
    assert.equal(({rearBumper:"track",...patch}).rearBumper,"track");
  }
  assert.deepEqual(sharedUpgrades("mini","brz",source),{});
  assert.deepEqual(sharedUpgrades("brz","mini",source),{});
  assert.deepEqual(sharedUpgrades("brz","camaro",{spoiler:"boost",hoodShell:"bad"}),{});
});
test("only supported wings receive a speed allowance",()=>{
  for(const model of hoodModels) {
    assert.equal(wingGain(model,"factory"),0);
    const fits=model==="brz" || model==="camaro";
    assert.equal(wingGain(model,"sport"),fits ? .005:0);
    assert.equal(wingGain(model,"track"),fits ? .01:0);
  }
});
