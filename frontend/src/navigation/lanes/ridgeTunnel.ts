import type { LayoutObject } from "../../worldBuilder/document/layoutDocument";
import type { DrivingMap, LanePoint } from "./drivingLanes.ts";
import { interpolate } from "./drivingLanes.ts";
import { lanePath } from "./laneRoute.ts";
import type { DistrictPlace } from "./districtPlaces.ts";

const east = {collar:"landform-182", face:"landform-183", road:"city-ridge-6", name:"Ridge Tunnel · Downtown portal"};
const west = {collar:"landform-184", face:"landform-185", road:"city-ridge-20", name:"Ridge Tunnel · West Ridge portal"};
const vaultId="landform-186", coverId="landform-187";

function ridgeCrown(object: LayoutObject, row: number): LanePoint {
  const [u,h,v]=object.terrain!.points[row*7+3].map((value,i)=>value*object.size[i]);
  const angle=object.yaw*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
  const [x,y,z]=object.position;
  return {x:x+u*c+v*s,y:y+h,z:z-u*s+v*c};
}

const horizontal = (a: LanePoint, b: LanePoint) => Math.hypot(a.x-b.x,a.z-b.z);

/** Both portal destinations sit on the outward travel lane just beyond the
 * collar. Bind only when the installed Ridge Hills vault still covers the
 * road and a vehicle can traverse the bore in both directions. */
export function ridgeTunnelPlaces(map: DrivingMap, objects: readonly LayoutObject[], closed: ReadonlySet<string>): DistrictPlace[] {
  const parts=new Map(objects.filter(o=>o.solid && !closed.has(o.id) && o.terrain?.columns===7).map(o=>[o.id,o]));
  const vault=parts.get(vaultId), cover=parts.get(coverId);
  if (vault?.piece!=="tunnel-lining" || cover?.piece!=="terrain-grid" ||
      vault.terrain!.points.length!==14*7 || cover.terrain!.points.length!==14*7) return [];
  const crowns=Array.from({length:14},(_,i)=>ridgeCrown(vault,i));
  for (const [i,p] of crowns.entries()) {
    const hill=ridgeCrown(cover,i);
    if (horizontal(p,hill)>1 || hill.y<p.y+1) return [];
  }
  for (const [portal,crown] of [[east,crowns[0]],[west,crowns[13]]] as const) {
    const collar=parts.get(portal.collar), face=parts.get(portal.face);
    if (collar?.piece!=="tunnel-lining" || face?.piece!=="tunnel-lining") return [];
    for (const object of [collar,face]) {
      const p=ridgeCrown(object,0);
      if (horizontal(p,crown)>1 || Math.abs(p.y-crown.y)>2) return [];
    }
  }
  const dx=crowns[13].x-crowns[0].x, dz=crowns[13].z-crowns[0].z;
  const roads=new Map<string,number[]>();
  map.lanes.forEach((lane,i)=>{
    if (!lane.road.startsWith("city-ridge-")) return;
    const ids=roads.get(lane.road) ?? [];
    ids.push(i);
    roads.set(lane.road,ids);
  });
  const through=(from:typeof west,to:typeof west,direction:number) => {
    const laneFor=(id:string)=>roads.get(id)?.find(index=>{
      const lane=map.lanes[index];
      return direction*((lane.end.x-lane.start.x)*dx+(lane.end.z-lane.start.z)*dz)>0;
    });
    const start=laneFor(from.road), end=laneFor(to.road);
    if (start===undefined || end===undefined) return;
    const path=lanePath(map,{lane:start,t:.5},{lane:end,t:.5},(_,next)=>roads.has(next.road));
    if (!path) return;
    const traveled=new Set(path.map(i=>map.lanes[i].road));
    for (let i=0;i<13;i++) {
      const road="city-ridge-"+(7+i), section=laneFor(road);
      if (section===undefined || !traveled.has(road)) return;
      const lane=map.lanes[section];
      const roof=interpolate(crowns[i],crowns[i+1],.5), pavement=interpolate(lane.start,lane.end,.5);
      if (horizontal(roof,pavement)>4 || roof.y-pavement.y<4 || roof.y-pavement.y>12) return;
    }
    return {...interpolate(map.lanes[end].start,map.lanes[end].end,.5),placeId:to.collar,roadId:to.road,name:to.name,category:"Tunnel"};
  };
  const toWest=through(east,west,1), toEast=through(west,east,-1);
  return toWest && toEast ? [toEast,toWest] : [];
}
