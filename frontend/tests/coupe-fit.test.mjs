import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Raycaster, Vector3 } from "three";
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import { loadVehicleGeometry } from "../scripts/load-vehicle-geometry.mjs";
import { prepareVehicleVisual } from "../src/vehicles/tools/vehicleMaterials.ts";
import { checkWheelClearance } from "../scripts/check-wheel-clearance.mjs";

async function coupe(t) {
  const raw=await readFile(new URL("../public"+vehicleModelUrl("brz"),import.meta.url));
  if (raw.toString("ascii",0,4)!=="glTF") {
    if (process.env.REQUIRE_GARAGE_GLB==="1") assert.fail("Full BRZ model required");
    t.skip("Hydrate BRZ");
    return;
  }
  return (await loadVehicleGeometry(raw)).scene;
}

test("BRZ shell has painted shoulders over both sides of both axles",async t=>{
  const scene=await coupe(t);
  if (!scene) return;
  const {root}=prepareVehicleVisual(scene,"brz");
  root.updateMatrixWorld(true);
  const p=new Vector3(), corners=new Set(), skin=[];
  root.traverseVisible(m=>{
    if (!m.isMesh) return;
    const attr=m.geometry.attributes.position;
    if (m.material.name==="body") skin.push(m);
    const near=new Set(), outer=new Set(), zones=new Set();
    for (let i=0;i<attr.count;i++) {
      p.fromBufferAttribute(attr,i).applyMatrix4(m.matrixWorld);
      const r=Math.hypot(p.z-(p.z>0?1.313:-1.299),p.y-.33);
      if (r<.32 || r>.57 || p.y<.17 || Math.abs(p.x)<.855) continue;
      const corner=(p.z>0?"F":"R")+(p.x>0?"+":"-");
      near.add(corner);
      zones.add(p.y>.635?"crown":p.y>.37?"side":"foot");
      if (Math.abs(p.x)>.94) outer.add(corner);
      if (/body/i.test(m.name)) corners.add(corner);
    }
    if (near.size && !/tyre/i.test(m.material.name)) t.diagnostic(["arch-zone",m.name,m.parent.name,[...near].join(","),[...zones].join(","),outer.size?"outer":"inner"].join(" "));
  });
  assert.equal(corners.size,4);
  // Does the visible shoulder have a second painted skin underneath?
  const cast=new Raycaster();
  for(const end of ["front","rear"]) for(const side of [-1,1]){
    const cover=new Map();
    for(let i=-9;i<=9;i++) for(let j=0;j<9;j++){
      const a=i*.16, r=.354+.017*j;
      cast.set(new Vector3(1.3*side,.33+Math.cos(a)*r,(end==="front"?1.313:-1.299)+Math.sin(a)*r),new Vector3(-side,0,0));
      const hits=cast.intersectObjects(skin,false).filter(h=>h.distance<.50);
      const outer=hits[0]?.object;
      if (!outer) continue;
      const under=hits.find(h=>h.object!==outer && h.distance>hits[0].distance+.004);
      const names=outer.name+" over "+(under?.object.name??"open");
      cover.set(names,(cover.get(names)??0)+1);
    }
    for(const [pair,n] of cover) t.diagnostic(["coverage",end,side,pair,n].join(" "));
  }
});

test("BRZ reference wheels clear the full-detail shell",async t=>{
  const scene=await coupe(t);
  if (scene) checkWheelClearance(scene,"brz");
});
