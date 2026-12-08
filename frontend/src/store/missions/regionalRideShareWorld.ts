import type { WorldLayout, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import type { MapSnapshot } from "../world/worldStore.ts";
import { authoredMobilityStops, distinctMobilityStops, type MobilityStop } from "./mobilityStopContract.ts";

/** Legacy name kept for older callers; v1 venues are not yacht-specific. */
export type YachtClubRideShareStop = MobilityStop;
const regionalMaps = new Set(["binational_practice", "mini_san_diego"]);

/** UI-side discovery only. The server repeats this inspection on the
 * admitted authored map before offering or paying any regional fares. */
export function regionalYachtRideShareStops(layout: WorldLayout | undefined): YachtClubRideShareStop[] {
  if (!layout || !regionalMaps.has(layout.map_id) || layout.repeat !== false) return [];
  const groups=layout.groups ?? [], lookup=new Map(layout.objects.map(o=>[o.id,o]));
  const stops:YachtClubRideShareStop[]=[];
  for(const group of groups) {
    if(group.kind!=="block" || !/^geo-yacht-[\w-]+-access$/.test(group.id)) continue;
    const parent=group.id.slice(0,-"-access".length);
    const club=groups.find(g=>g.id===parent && g.kind==="district");
    if(!club || group.parentId!==parent) continue;
    const members=new Set(group.objectIds);
    const get=(name:string)=>{
      const id=group.id+"-"+name;
      return members.has(id) ? lookup.get(id) : undefined;
    };
    const curb=get("pickup-curb"), walk=get("passenger-walk"), lot=get("lot-apron");
    if(!curb || curb.piece!=="sidewalk" || !curb.solid ||
       curb.size[0]<1.1 || curb.size[0]>3 || curb.size[1]<.05 || curb.size[1]>.5 ||
       curb.size[2]<4 || curb.size[2]>10 ||
       !walk || walk.piece!=="terrain-grid" || !walk.terrain ||
       !lot || lot.piece!=="garage-apron" || !lot.solid) continue;
    const distance=(o:typeof curb)=>Math.hypot(curb.position[0]-o.position[0],curb.position[2]-o.position[2]);
    if(distance(walk)>23 || distance(lot)>38)continue;
    const road=group.objectIds.some(id=>{
      const item=lookup.get(id);
      return item && item.id.startsWith(group.id+"-visitor-road-") &&
        item.piece==="excavated-road" && item.solid && distance(item)<40;
    });
    const bays=group.objectIds.filter(id=>{
      const item=lookup.get(id);
      return item?.piece==="parking-bay" && id.startsWith(group.id+"-lot-bay-");
    }).length;
    if(!road || bays<8)continue;
    const position:V3=[curb.position[0],curb.position[1]+curb.size[1],curb.position[2]];
    if(!position.every(v=>Number.isFinite(v)&&Math.abs(v)<=99000))continue;
    stops.push({id:group.id,label:club.name,position});
  }
  // During the map rebuild both the previous yacht access groups and new
  // venue-agnostic mobility-stop-v1 blocks may be present. Preserve both,
  // without paying multiple fares at overlapping physical curbs.
  return distinctMobilityStops([...stops,...authoredMobilityStops(layout)]);
}

export function regionalRideShareReady(map: MapSnapshot | null | undefined): boolean {
  if(!map || !regionalMaps.has(map.map_id) || !map.map_revision ||
     map.authored_layout?.map_id!==map.map_id) return false;
  const stops=regionalYachtRideShareStops(map.authored_layout);
  return stops.some((a,i)=>stops.slice(i+1).some(b=>
    Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2])>=45));
}

/** Source capabilities are server-owned. Harbor retains its existing admission
 * gate; regional worlds require a revisioned map with two usable club stops. */
export function rideShareWorld(map: MapSnapshot | null | undefined): boolean {
  return !!map && ((map.map_id==="harbor_loop" && !!map.land_tornado) ||
    regionalRideShareReady(map));
}
