import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Vector3, Group, Texture, TextureLoader } from "three";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { checkWheelClearance } from "../scripts/check-wheel-clearance.mjs";

import { mountGarageWrap } from "../src/vehicles/cosmetics/garageWrap.ts";
import { coastBuilds } from "../src/vehicles/cosmetics/bodyKits.ts";
import { mountBodyKit } from "../src/vehicles/cosmetics/mountBodyKit.ts";
import { mountWorkshopPaint } from "../src/vehicles/cosmetics/panelFinish.ts";
import { panelMeshNames } from "../src/vehicles/cosmetics/fleetPanelFits.ts";
import { batchStaticVehicleMeshes } from "../src/vehicles/tools/staticVehicleBatches.ts";

async function coupe(t) {
  const raw=await readFile(new URL("../public"+vehicleModelUrl("brz"),import.meta.url));
  if (raw.toString("ascii",0,4)!=="glTF") {
    if (process.env.REQUIRE_GARAGE_GLB==="1") assert.fail("Full BRZ model required");
    t.skip("Hydrate BRZ");
    return;
  }
  return (await loadVehicleGeometry(raw)).scene;
}

const arches=["Mesh73_body_0","Mesh194_body_0","Mesh167_body_0","Mesh168_body_0"];
test("full coupe fits all corners, restores geometry and keeps lights, UVs and pivots",async t=>{
  const scene=await coupe(t);
  if (!scene) return;
  const car=prepareVehicleVisual(scene,"brz"), {root}=car;
  const turntable=new Group();
  turntable.position.set(12,3,-5);
  turntable.rotation.y=1.3;
  turntable.scale.setScalar(.75);
  turntable.add(root);
  const batches=batchStaticVehicleMeshes(root,{protectedNames:panelMeshNames("brz")});
  const originals=new Map();
  root.traverse(m=>{if(m.isMesh) originals.set(m,{geometry:m.geometry,parent:m.parent,visible:m.visible});});
  const kit=mountWorkshopPaint(root,"brz");
  assert.ok(kit);
  const v=new Vector3();
  for (const profile of ["base","wide","base","wide"]) {
    await kit.update(coastBuilds[profile]);
    for(const name of arches) {
      const m=root.getObjectByName(name);
      assert.ok(m,name+" after batching");
      const before=originals.get(m).geometry, after=m.geometry;
      assert.ok(after!==before,name+" fitted "+profile);
      assert.ok(after.index===before.index && after.attributes.uv===before.attributes.uv);
      const a=before.attributes.position,b=after.attributes.position;
      const mat=root.matrixWorld.clone().invert().multiply(m.matrixWorld);
      let moved=0;
      for (let i=0;i<a.count;i++) {
        const {x,y,z}=v.fromBufferAttribute(a,i).applyMatrix4(mat);
        v.fromBufferAttribute(b,i).applyMatrix4(mat);
        const delta=(Math.abs(v.x)-Math.abs(x))*(profile==="base"?-1:1);
        assert.ok(delta>=-1e-5 && Math.abs(v.y-y)<1e-5 && Math.abs(v.z-z)<1e-5,name+" lateral only");
        if(delta>.01) moved++;
        assert.ok(Math.abs(v.fromBufferAttribute(after.attributes.normal,i).length()-1)<.01,name+" normals");
      }
      assert.ok(moved>10,name+" visible shoulder movement "+profile);
      const fitted=m.geometry;
      fitted.addEventListener("dispose",()=>{
        assert.ok(fitted.index===null && !fitted.attributes.uv,"release only instance-owned streams");
        assert.ok(before.index && before.attributes.uv,"stock buffers survive the change");
      });
      await kit.update({...coastBuilds[profile],body:"#223344"});
      assert.ok(m.geometry===fitted,"paint-only update must retain the fit");
    }
    for (const [m,o] of originals) {
      assert.ok(m.parent===o.parent && m.visible===o.visible,m.name+" pivot and visibility");
      if (/BODY_CHASSIS|glass|lamp|light|mirror|tyre|window|lens|seat|door|caliper|wheel|hood/i.test(m.name+" "+m.material.name))
        assert.ok(m.geometry===o.geometry,m.name+" protected part");
    }
  }
  await kit.update({});
  for (const [m,o] of originals) assert.ok(m.geometry===o.geometry,m.name+" stock reset");
  const download=t.mock.method(TextureLoader.prototype,"loadAsync",async()=>new Texture());
  await kit.update(coastBuilds.base);
  const wrap=mountGarageWrap(root,"brz","jade-dynasty");
  assert.ok(await wrap.ready);
  for(const style of [coastBuilds.wide,{},coastBuilds.base,{}]) {
    await wrap.refit(()=>kit.update(style));
    for(const name of arches) {
      const m=root.getObjectByName(name);
      assert.ok(m.geometry.attributes.avenskyPanel,name+" print retained");
      assert.equal(m.geometry.attributes.position===originals.get(m).geometry.attributes.position,
        !style.coupeBody,name+" no stacked offsets");
    }
  }
  assert.equal(download.mock.callCount(),1);
  wrap.dispose();
  for (const [m,o] of originals) assert.ok(m.geometry===o.geometry,m.name+" unwrap");
  await kit.update(coastBuilds.wide);
  kit.dispose();
  for (const [m,o] of originals) assert.ok(m.geometry===o.geometry,m.name+" dispose");
  batches.dispose();
  car.dispose();
});

for(const [label,profile] of [
  ["factory",undefined],["base",coastBuilds.base],["wide",coastBuilds.wide],
  ["base with track trim",{...coastBuilds.wide,coupeBody:"base"}],
  ["wide with stock trim",{coupeBody:"wide"}],
]) test(label+" coupe steering, camber and suspension travel",async t=>{
  const scene=await coupe(t);
  if (!scene) return;
  checkWheelClearance(scene,"brz",root=>{
    const kit=mountBodyKit(root,"brz");
    const original=root.getObjectByName(arches[0]).geometry;
    kit.update(profile);
    assert.equal(original===root.getObjectByName(arches[0]).geometry,!profile,"test the installed width");
    return kit.dispose;
  });
});
