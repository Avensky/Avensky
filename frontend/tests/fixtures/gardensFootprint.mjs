// Matched static footprints on one directed turn, without a suspension model.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { laneTurn } from "../../src/navigation/lanes/drivingLanes.ts";
import { liveDrivingMap } from "../../src/navigation/lanes/liveDrivingMap.ts";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const removed="inner-viaduct-ring-1", from="inner-viaduct-gardens-approach", to="inner-viaduct-ring-0";
const root=new URL("../../../",import.meta.url);
const file=new URL("avenlab-server/src/assets/blocks/american_three_cities_colliders.json",root);

export function footprint(pose,wheelbaseM,trackM) {
  if (![wheelbaseM,trackM].every(n=>Number.isFinite(n)&&n>0)) throw Error("Invalid footprint");
  const {x,y,z,yaw}=pose, s=Math.sin(yaw), c=Math.cos(yaw);
  return [1,-1].flatMap(axle=>[-1,1].map(side=>({
    x:x+(axle*wheelbaseM*s+side*trackM*c)/2, y,
    z:z+(axle*wheelbaseM*c-side*trackM*s)/2,
  })));
}

function poses(points) {
  const result=[];
  let station=0;
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], dx=b.x-a.x, dz=b.z-a.z;
    const length=Math.hypot(dx,dz), n=Math.ceil(length/.05);
    if (!Number.isSafeInteger(n) || n<1 || Math.abs(b.y-points[0].y)>.001)
      throw Error("Expected level Gardens turn");
    for (let k=0;k<n;k++) {
      const t=(k+.5)/n;
      result.push({x:a.x+dx*t,y:a.y+(b.y-a.y)*t,z:a.z+dz*t,yaw:Math.atan2(dx,dz),
        stationM:station+length*t,cellM:length/n});
    }
    station+=length;
  }
  return result;
}

function owner(world,{x,y,z}) {
  const hit=world.castRayAndGetNormal(new RAPIER.Ray({x,y:y+.7,z},{x:0,y:-1,z:0}),1.2,true);
  return hit && hit.normal.y>.8 && Math.abs(hit.toi-.7)<.16 ? hit.collider.parent().userData.id : null;
}

export function summarize(samples) {
  const counts=[0,0,0,0,0], gaps=[];
  for (const [i,{pose,owners}] of samples.entries()) {
    if (owners.length!==4 || !(pose.cellM>0)) throw Error("Invalid sample");
    const supported=owners.filter(Boolean).length;
    counts[supported]++;
    if (supported) continue;
    let gap=gaps.at(-1);
    if (!gap || gap.first+gap.samples!==i) {
      gap={first:i,startM:pose.stationM-pose.cellM/2,samples:0,lengthM:0,pose};
      gaps.push(gap);
    }
    gap.samples++;
    gap.lengthM+=pose.cellM;
  }
  return {counts,gaps};
}

export function gardensPaths() {
  const bytes=readFileSync(file), source=JSON.parse(bytes), layout=source.authored_layout;
  const {lanes}=liveDrivingMap(source,removed);
  if (lanes.some(l=>l.road===removed)) throw Error("Closure ignored");
  const routes=[];
  for (const a of lanes.filter(l=>l.road===from)) {
    for (const b of a.next.map(i=>lanes[i]).filter(l=>l.road===to))
      routes.push([a.end,...laneTurn(a,b)]);
  }
  if (routes.length!==4 || layout.objects.filter(o=>o.id===removed&&o.solid).length!==1)
    throw Error("Review Gardens layout or GPS contract");
  return {layout,paths:routes.map(points=>({start:points[0],end:points.at(-1),path:poses(points)})),
    metadata:{revision:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
      sha256:createHash("sha256").update(bytes).digest("hex"),from,to,removed}};
}

export async function gardensFootprint() {
  await RAPIER.init();
  const {layout,paths,metadata}=gardensPaths();
  const open=makeWorld(layout);
  try {
    const closed=makeWorld({...layout,objects:layout.objects.filter(o=>o.id!==removed)});
    try {
      const trials=[];
      for (const {start,end,path} of paths) {
        for (const [wheelbaseM,trackM] of [[2.6,1.7],[6,2.3]]) {
          const samples=path.map(pose=>{
            const rays=footprint(pose,wheelbaseM,trackM);
            const intact=rays.map(p=>owner(open,p)), owners=rays.map(p=>owner(closed,p));
            if (owners.includes(removed)) throw Error("Closed deck returned");
            return {pose,owners,intact};
          });
          const baseline=summarize(samples.map(({pose,intact})=>({pose,owners:intact})));
          const lost=samples.filter(s=>s.owners.every(id=>!id));
          trials.push({start,end,wheelbaseM,trackM,open:baseline,
            closed:summarize(samples),allLostFromRemoved:lost.filter(s=>s.intact.every(id=>id===removed)).length});
        }
      }
      return {...metadata,basis:"synthetic_static",trials};
    } finally { closed.free(); }
  } finally { open.free(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const report=await gardensFootprint();
  console.log(JSON.stringify(report,null,2));
  if (report.trials.some(t=>t.open.counts.slice(0,4).some(Boolean) ||
      (process.argv.includes("--strict") && t.closed.counts.slice(0,4).some(Boolean)))) process.exitCode=1;
}
