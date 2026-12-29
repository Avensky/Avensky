import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { Vector3 } from "three";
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
  const p=new Vector3(), corners=new Set();
  root.traverseVisible(m=>{
    if (!m.isMesh) return;
    const attr=m.geometry.attributes.position;
    const near=new Set(), outer=new Set();
    for (let i=0;i<attr.count;i++) {
      p.fromBufferAttribute(attr,i).applyMatrix4(m.matrixWorld);
      const r=Math.hypot(p.z-(p.z>0?1.313:-1.299),p.y-.33);
      if (r<.32 || r>.57 || p.y<.17 || Math.abs(p.x)<.855) continue;
      const corner=(p.z>0?"F":"R")+(p.x>0?"+":"-");
      near.add(corner);
      if (Math.abs(p.x)>.94) outer.add(corner);
      if (/body/i.test(m.name)) corners.add(corner);
    }
    if (near.size) t.diagnostic(["arch-zone",m.name,m.material.name,near.size,outer.size].join(" "));
  });
  assert.equal(corners.size,4);
});

test("BRZ reference wheels clear the full-detail shell",async t=>{
  const scene=await coupe(t);
  if (scene) checkWheelClearance(scene,"brz");
});
