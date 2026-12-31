// Offline cross-sections of the two straight road_narrow instances. Keep
// the curb and asphalt distinct even when the terrain also covers the gap.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {landSurvey} from "../../frontend/src/worldBuilder/generation/landSurvey.ts";
import {roadAsset,roleSolid,validateRoad} from "../../frontend/src/worldBuilder/roads/roadCatalog.ts";
import {fixture} from "./coastal-shoulders.mjs";

const catalog = new URL("../../avenlab-server/src/assets/roads/road-colliders.json", import.meta.url);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function triangles(item, role) {
  const asset = roadAsset(item.road.asset);
  if (!roleSolid(role,item.road)) throw Error("Inactive collider "+role);
  return asset.colliders.filter(c=>c.role===role).flatMap(c=>{
    const points = c.vertices.map(p=>p.map((v,i)=>v*item.size[i]/asset.size[i]));
    return c.indices.map(face=>face.map(i=>points[i]));
  });
}

// A short interruption can fall between stations. Project each triangle onto
// the longitudinal axis and check its union over the full asphalt extent.
// This detects fully absent sections, not local holes within a strip.
export function coverage(mesh, start, end) {
  const spans = mesh.map(face => {
    const zs = face.map(p => p[2]);
    return [Math.min(...zs), Math.max(...zs)];
  }).sort(([a],[b]) => a-b);
  const gaps = [];
  let cursor = start;
  for (const [lo,hi] of spans) {
    if (lo >= end) break;
    if (lo > cursor) gaps.push({stationM:cursor-start, lengthM:lo-cursor});
    cursor = Math.max(cursor, hi);
  }
  if (cursor < end) gaps.push({stationM:cursor-start, lengthM:end-cursor});
  return gaps.sort((a,b) => b.lengthM-a.lengthM);
}

// Intersect actual triangle edges with the local station plane. Extreme
// lateral coordinates give the asphalt boundary and the first curb face.
function section(mesh, z, direction) {
  let best;
  for (const face of mesh) {
    for (let i=0;i<3;i++) {
      const a=face[i], b=face[(i+1)%3];
      if ((a[2]>z)===(b[2]>z)) continue;
      const t=(z-a[2])/(b[2]-a[2]), x=a[0]+t*(b[0]-a[0]);
      if (!best || direction*x>direction*best.x) best={x,y:a[1]+t*(b[1]-a[1])};
    }
  }
  return best;
}

export function measureApproaches(objects) {
  const ground = landSurvey(objects.filter(o=>!o.id.startsWith("u4-coastal-road-")));
  return ["harbor","hillside"].flatMap(name=>{
    const id="u4-coastal-road-"+name, matches=objects.filter(o=>o.id===id);
    const road=matches[0];
    if (matches.length!==1 || !road.solid || road.road?.asset!=="road_narrow")
      throw Error("Expected one active measured approach "+id);
    validateRoad(road.road);
    if (!road.size.every(n=>Number.isFinite(n) && n>0) || !Number.isFinite(road.yaw))
      throw Error("Invalid approach transform "+id);
    const asphalt=triangles(road,"surface");
    const zs=asphalt.flat().map(p=>p[2]), start=Math.min(...zs), length=Math.max(...zs)-start;
    const count=Math.ceil(length/.25);
    if (!Number.isFinite(count) || count<=0 || count>10000) throw Error("Invalid approach length");
    const yaw=road.yaw*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
    const asphaltGaps=coverage(asphalt,start,start+length);
    return [-1,1].map(sign=>{
      const side=sign<0?"left":"right", curb=triangles(road,side+"-curb");
      let worstStep, worstGap;
      for (let i=0;i<count;i++) {
        const stationM=length*(i+.5)/count, z=start+stationM;
        const edge=section(asphalt,z,sign), lip=section(curb,z,-sign);
        if (!edge || !lip) throw Error(`Missing ${side} collider at ${id} station ${stationM}`);
        const point = u => [road.position[0]+u*c+z*s, road.position[2]+z*c-u*s];
        const [x,w]=point(edge.x), y=road.position[1]+edge.y;
        const supportY=ground(x,w), stepM=y-supportY;
        const gapM=sign*(lip.x-edge.x);
        if (![stepM,gapM].every(Number.isFinite)) throw Error("Missing terrain support at "+id);
        if (!worstStep || Math.abs(stepM)>Math.abs(worstStep.stepM))
          worstStep={stationM,x,y,z:w,supportY,stepM};
        const [mx,mz]=point((edge.x+lip.x)/2);
        const midY=ground(mx,mz);
        if (gapM>0 && !Number.isFinite(midY)) throw Error("Unsupported curb gap at "+id);
        if (!worstGap || gapM>worstGap.gapM)
          worstGap={stationM,gapM,x:mx,z:mz,supportY:midY??null};
      }
      return {id,side,count,lengthM:length,spacingM:length/count,worstStep,worstGap,
        asphaltGaps,curbGaps:coverage(curb,start,start+length)};
    });
  });
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const bytes=readFileSync(fixture);
  const edges=measureApproaches(JSON.parse(bytes).authored_layout.objects);
  console.log(JSON.stringify({fixtureSHA256:digest(bytes),catalogSHA256:digest(readFileSync(catalog)),edges},null,2));
}
