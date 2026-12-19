// Static vertical casts through the Gardens seam. A hit below the upper road
// records the lower level without counting it as support for the GPS turn.
import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import {footprint,gardensPaths} from "./gardensFootprint.mjs";
import {makeWorld} from "./threeCityCollisionWorld.mjs";

export function castSurface(world,point) {
  const ray=new RAPIER.Ray({...point,y:point.y+0.7},{x:0,y:-1,z:0});
  const hit=world.castRayAndGetNormal(ray,65,true);
  if (!hit) return null;
  const dropM=hit.toi-0.7;
  return {id:hit.collider.parent().userData.id,dropM,
    supportsGps:Math.abs(dropM)<0.16 && hit.normal.y>0.8};
}

export async function measureGardensCrossing() {
  const {layout,paths,metadata}=gardensPaths();
  // Identify the directed movement by endpoints, independent of lane array order.
  const near=(p,x,z)=>Math.hypot(p.x-x,p.z-z)<0.01;
  const matches=paths.filter(row=>near(row.start,442.857,481.195) && near(row.end,458.234,473.134));
  assert.equal(matches.length,1,"review the installed Gardens GPS movement");
  const station=8.85;
  const pose=matches[0].path.find(p=>Math.abs(p.stationM-station)<=p.cellM/2);
  assert.ok(pose,"probe station must lie inside the turn");
  const tires=footprint(pose,2.6,1.7);
  await RAPIER.init();
  const cast=objects=>{
    const world=makeWorld({...layout,objects});
    try {return tires.map(point=>castSurface(world,point));}
    finally {world.free();}
  };
  const intact=cast(layout.objects);
  assert.ok(intact.every(hit=>hit?.supportsGps),"intact control lost upper-deck support");
  const closed=cast(layout.objects.filter(o=>o.id!==metadata.removed));
  return {...metadata,basis:"synthetic_static",pose,tires,intact,closed};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const report=await measureGardensCrossing();
  console.log(JSON.stringify(report,null,2));
  if (process.argv.includes("--require-support") && !report.closed.every(hit=>hit?.supportsGps))
    process.exitCode=1;
}
