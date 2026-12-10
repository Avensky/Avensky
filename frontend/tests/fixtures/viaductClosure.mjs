// Static Rapier rays only. The simulated closure removes the same section
// from the GPS graph and the temporary collision world.
import { pathToFileURL } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";
import { liveDrivingMap } from "../../src/navigation/lanes/liveDrivingMap.ts";
import { lanePath, routePoints } from "../../src/navigation/lanes/laneRoute.ts";
import world from "../../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json" with {type:"json"};

const ring="inner-viaduct-ring-4";
const from="inner-viaduct-chord-0", to="inner-viaduct-west-approach";

function passage(map) {
  const lane=road=>map.lanes.findIndex(l=>l.road===road && l.end.x<l.start.x);
  const first=lane("inner-viaduct-east-approach-0"), last=lane(to);
  if (first<0 || last<0) throw Error("Missing crossing approach");
  const path=lanePath(map,{lane:first,t:0},{lane:last,t:1});
  if (!path) return null;
  const lanes=path.map(i=>map.lanes[i]);
  const j=lanes.findIndex((l,i)=>l.road===from && lanes[i+1]?.road===to);
  if (j<0) return null;
  if (!lanes[j].next.includes(path[j+1])) throw Error("Illegal transition");
  return routePoints(map,path.slice(j,j+2),lanes[j].end,lanes[j+1].start);
}

export function probeTurn(physics,points) {
  const tracks=[-1.15,0,1.15].map(offset=>({offset,samples:0,misses:0,owners:{},gaps:[]}));
  let station=0;
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], dx=b.x-a.x, dz=b.z-a.z;
    const length=Math.hypot(dx,dz), steps=Math.ceil(length/.05);
    if (!(length>0 && Number.isFinite(length))) throw Error("Invalid turn segment "+JSON.stringify({a,b}));
    for (let j=0;j<steps;j++) for (const track of tracks) {
      const t=(j+.5)/steps, y=a.y+(b.y-a.y)*t;
      const x=a.x+t*dx-track.offset*dz/length, z=a.z+t*dz+track.offset*dx/length;
      function ray(along) {
        return physics.castRayAndGetNormal(new RAPIER.Ray(
          {x:x+along*dx/length,y:y+.7,z:z+along*dz/length},{x:0,y:-1,z:0}),1.2,true);
      }
      const valid=hit=>hit && hit.normal.y>.8 && Math.abs(hit.toi-.7)<.16;
      const center=ray(0);
      track.samples++;
      if (valid(center)) {
        const owner=center.collider.parent().userData.id;
        track.owners[owner]=(track.owners[owner]??0)+1;
      } else if (!center && valid(ray(-.02)) && valid(ray(.02))) {
        track.edgeRecoveries=(track.edgeRecoveries??0)+1;
      } else {
        // Use the actual horizontal width of each sample cell. A turn
        // vertex need not break a gap, but even one supported cell does.
        let gap=track.gaps.at(-1);
        if (!gap || gap.firstSample+gap.samples!==track.samples-1) {
          gap={firstSample:track.samples-1,startM:station+j*length/steps,samples:0,first:{x,y,z}};
          track.gaps.push(gap);
        }
        gap.samples++;
        gap.endM=station+(j+1)*length/steps;
        gap.lengthM=gap.endM-gap.startM;
        track.misses++;
        track.firstMiss??={x,y,z,owner:center?.collider.parent().userData.id??null};
      }
    }
    station+=length;
  }
  return tracks;
}

function survey(closed) {
  const map=liveDrivingMap(world,closed);
  const ringLanes=map.lanes.filter(l=>l.road===ring).length;
  const points=passage(map);
  if (!points) return {ringLanes,usesTurn:false};
  const physics=makeWorld({...world.authored_layout,
    objects:world.authored_layout.objects.filter(o=>o.id!==closed)});
  try {
    const tracks=probeTurn(physics,points);
    return {ringLanes,usesTurn:true,tracks};
  } finally {
    physics.free();
  }
}

export async function compareClosure() {
  await RAPIER.init();
  return {from,to,removed:ring,open:survey(""),closed:survey(ring)};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const report=await compareClosure();
  console.log(JSON.stringify(report,null,2));
  if (!report.open.usesTurn || !report.open.ringLanes || report.closed.ringLanes ||
      (process.argv.includes("--strict") && [report.open,report.closed].some(r=>r.tracks?.some(t=>t.misses))))
    process.exitCode=1;
}
