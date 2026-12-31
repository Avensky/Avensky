import type { LayoutObject, V3, WorldLayout } from "../../worldBuilder/document/layoutDocument.ts";

export const MOBILITY_STOP_PREFIX = "mobility-stop-v1-";
export type MobilityStop = { id:string; label:string; position:V3 };

const nearby = (a:LayoutObject,b:LayoutObject,horizontal:number,vertical:number) =>
  Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2]) <= horizontal &&
  Math.abs(a.position[1]-b.position[1]) <= vertical;
const sized = (item:LayoutObject,w:[number,number],h:[number,number],d:[number,number]) =>
  item.size[0]>=w[0] && item.size[0]<=w[1] &&
  item.size[1]>=h[0] && item.size[1]<=h[1] &&
  item.size[2]>=d[0] && item.size[2]<=d[1];

/** The pure UI mirror of the versioned, authoritative server contract.
 * A name, pin, ungrouped curb or decorative road alone never grants a fare.
 * The map builder may create a complete v1 group in any named district. */
export function authoredMobilityStops(layout:WorldLayout|undefined):MobilityStop[] {
  if (!layout || layout.repeat!==false) return [];
  const groups=layout.groups??[];
  const districts=new Map(groups.filter(g=>g.kind==="district").map(g=>[g.id,g]));
  const objects=new Map(layout.objects.map(o=>[o.id,o]));
  const stops:MobilityStop[]=[];
  for (const group of groups) {
    if(group.kind!=="block" || !group.id.startsWith(MOBILITY_STOP_PREFIX)) continue;
    const parent=group.parentId && districts.get(group.parentId);
    if(!parent) continue;
    const member=new Set(group.objectIds);
    const get=(suffix:string)=>{
      const id=group.id+"-"+suffix;
      return member.has(id)?objects.get(id):undefined;
    };
    const curb=get("curb"),walk=get("walk"),layby=get("layby"),bay=get("bay-0");
    if(!curb || curb.piece!=="sidewalk" || !curb.solid ||
       !sized(curb,[1.1,3.2],[.05,.6],[4,12]) ||
       !walk || walk.piece!=="terrain-grid" || !walk.solid || !walk.terrain ||
       !layby || layby.piece!=="garage-apron" || !layby.solid ||
       !sized(layby,[3,28],[.1,1],[5,30]) ||
       !bay || bay.piece!=="parking-bay" || bay.solid ||
       !nearby(curb,walk,16,1.5) || !nearby(curb,layby,22,1.5) ||
       !nearby(curb,bay,24,1.5)) continue;
    const road=group.objectIds.some(id=>{
      const item=objects.get(id);
      return id.startsWith(group.id+"-approach-road-") &&
        !!item && item.piece==="excavated-road" && item.solid &&
        nearby(curb,item,35,2);
    });
    if(!road)continue;
    const position:V3=[curb.position[0],curb.position[1]+curb.size[1],curb.position[2]];
    if(!position.every(n=>Number.isFinite(n) && Math.abs(n)<99000))continue;
    const label=parent.name.trim();
    if(!label)continue;
    stops.push({id:group.id,label:[...label].slice(0,67).join("")+" · pickup",position});
  }
  return stops.sort((a,b)=>a.id.localeCompare(b.id));
}

/** One canonical stop per physical curb; clones cannot multiply fares. */
export function distinctMobilityStops(stops:MobilityStop[],limit=12):MobilityStop[] {
  const result:MobilityStop[]=[];
  for(const stop of [...stops].sort((a,b)=>a.id.localeCompare(b.id))) {
    if(result.some(other=>Math.hypot(stop.position[0]-other.position[0],
      stop.position[2]-other.position[2])<8 && Math.abs(stop.position[1]-other.position[1])<1.5)) continue;
    result.push(stop);
    if(result.length>=limit)break;
  }
  return result;
}
