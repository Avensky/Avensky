import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
import {loadVehicleGeometry} from "../scripts/load-vehicle-geometry.mjs";
import {vehicleModelUrl} from "../src/vehicles/assetCatalog.ts";
import {sportPanelFits} from "../src/vehicles/cosmetics/sportPanelFits.ts";

test("the R34 blade and stays are isolated from the trunk in the installed shell",async t=>{
  const bytes=await readFile(new URL("../public"+vehicleModelUrl("skyline34"),import.meta.url));
  if(bytes.toString("ascii",0,4)!=="glTF" && process.env.REQUIRE_GARAGE_GLB!=="1")return t.skip("Hydrate R34");
  const {scene}=await loadVehicleGeometry(bytes);
  const [fit]=sportPanelFits.skyline34.surfaces;
  const mesh=scene.getObjectByName(fit.mesh);
  assert.equal(mesh.material.name,fit.material);
  const {index,attributes:{position:p}}=mesh.geometry;
  assert.equal(p.count,fit.vertices);
  assert.equal(index.count,fit.indices);
  // An interval ends only if no triangle spans that boundary.
  const end=Array.from({length:p.count},(_,i)=>i);
  for(let i=0;i<index.count;i+=3){
    const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    const lo=Math.min(...ids);
    end[lo]=Math.max(end[lo],...ids);
  }
  const surfaces=[];
  for(let start=0;start<p.count;){
    let last=start,x=0,y=Infinity,Y=-Infinity,z=Infinity,Z=-Infinity;
    for(let j=start;j<=last;j++){
      last=Math.max(last,end[j]);
      x=Math.max(x,Math.abs(p.getX(j)));
      y=Math.min(y,p.getY(j));Y=Math.max(Y,p.getY(j));
      z=Math.min(z,p.getZ(j));Z=Math.max(Z,p.getZ(j));
    }
    if(z < -1.60 && Y > .21)surfaces.push([start,last,...[x,y,Y,z,Z].map(n=>Math.round(n*1000))]);
    start=last+1;
  }
  console.log("R34 paint groups",JSON.stringify(surfaces));
  assert.ok(surfaces.some(([, ,x,,top])=>x>500&&top>340));
});
