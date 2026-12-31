import { buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { footprint, parseLayout, type LayoutGroup, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { depotId, waterfrontId } from "./depotWaterfront.ts";
import { excavationRun } from "./excavationProfile.ts";
import { landSurvey } from "./landSurvey.ts";
import { checkLiveDistrict } from "./liveDistrict.ts";
import { approachDepth, footprintObstacle, ridgeApproach } from "./westRidgeApproach.ts";
import {ridgeLand} from "./westRidgeLand.ts";
import { blockDepth, ridgeSquare } from "./westRidgeSquare.ts";

export const westRidgeId="west-ridge";
export type WestRidgePreview = {ok:true;layout:WorldLayout;objectCount:number;connectorNames:string[]} | {ok:false;reason:string};
const connectors=["Harbor Ridge Drive","Pacific Ridge Approach"];

// Resolve saved road sockets, including their actual elevation, and require
// the two original streets to still meet at the selected junction.
function socket(objects: LayoutObject[], id: string): V3 {
  const pad=objects.find(o=>o.id===id && o.solid && o.piece==="harbor-forecourt");
  const roads=objects.filter(o=>o.solid && o.piece==="excavated-road");
  if (pad) {
    const [x,,z]=pad.position;
    const ends=roads.flatMap(o=>{
      const run=excavationRun(o);
      return run?[run.a,run.b].filter(p=>Math.hypot(p[0]-x,p[2]-z)<.1 && Math.abs(p[1]-pad.position[1]-pad.size[1])<.08):[];
    });
    if (ends.length>=2) return ends[0];
  }
  throw Error("The two northern waterfront junctions need their original, connected road ends and aprons.");
}

function extend(layout: WorldLayout) {
  const groups=layout.groups ?? [];
  if (groups.some(g=>g.id===westRidgeId)) throw Error("West Ridge Library Square is already in this layout.");
  if (layout.base!=="replace" || layout.repeat===true) throw Error("Open a standalone, non-repeating waterfront layout to add Library Square.");
  if (![depotId,waterfrontId].every(id=>groups.some(g=>g.id===id && g.kind==="district")))
    throw Error("Open a saved Depot Quarter and Waterfront layout to add Library Square.");
  const west=socket(layout.objects,"geo-junction-8"), east=socket(layout.objects,"geo-junction-0");
  if (east[0]-west[0]<108 || east[0]-west[0]>255 || Math.abs(west[2]-east[2])>.1)
    throw Error("The edited waterfront gateways do not have enough aligned frontage for Library Square.");
  const front=west[2]-approachDepth, back=front-blockDepth;
  const ground=landSurvey(layout.objects);
  let y=Math.max(west[1],east[1]);
  for (let x=west[0]-9;x<east[0]+10;x+=2) for (let z=back-9;z<front+35;z+=2)
    y=Math.max(y,(ground(x,z) ?? -Infinity)+.4);
  // Ignore only inherited objects whose bounds end on the old side of the
  // junction opening. A custom object on either approach or the parcel still
  // participates, even when its pivot falls outside the surveyed area.
  const nearby=layout.objects.filter(o=>!o.terrain && footprint(o).some(p=>p[1]<west[2]-8.01));
  const obstacles=nearby.map(o=>footprintObstacle(o));
  for (const spawn of layout.spawns ?? []) {
    const [x,,z]=spawn.position;
    if (z<west[2]-8) obstacles.push(footprintObstacle({position:[x,0,z],size:[4,1,6],yaw:spawn.yaw}));
  }
  // Scan the entire footprint, including the side streets and the rear service lane.
  for (let z=back-10;z<=front+11;z+=4) {
    if (obstacles.some(hit=>hit([west[0]-9,z],[east[0]+9,z],2)))
      throw Error("The proposed Library Square parcel overlaps existing scenery or a spawn. Clear the occupied parcel and preview again.");
  }
  const center=(west[0]+east[0])/2;
  const harbor=ridgeApproach("west-ridge-harbor",connectors[0],west,y,ground,obstacles,west[0]-12,center-15);
  const pacific=ridgeApproach("west-ridge-pacific",connectors[1],east,y,ground,obstacles,center+15,east[0]+44);
  const headland=ridgeLand(layout.objects,ground,west[0],east[0],front,back,y);
  const protectedArea=headland.filter(o=>o.terrain || o.piece==="coastal-water-visual");
  const outlines=protectedArea.map(footprint);
  const boundary=Math.max(...outlines.flat().map(p=>p[1]));
  const coastalFloor=landSurvey(headland);
  const inBay=footprintObstacle(protectedArea.find(o=>o.piece==="coastal-water-visual")!);
  const inside=([x,z]:[number,number])=>coastalFloor(x,z)!==undefined || inBay([x,z],[x,z],0);
  // Check both containment and edge crossings, including long edited roads
  // or narrow buildings with all their corners outside the new coastline.
  const covered=layout.objects.some(o=>{
    const corners=footprint(o);
    if (!corners.some(([,z])=>z<boundary-.1)) return false;
    const hit=footprintObstacle(o);
    return corners.some(inside) || outlines.some(ring=>ring.some((p,i)=>hit(p,ring[(i+1)%ring.length],0)));
  });
  if (covered || layout.spawns?.some(({position:[x,,z]})=>z<boundary && inside([x,z])))
    throw Error("The new West Ridge headland overlaps a saved piece or spawn beyond the waterfront park.");
  const extendedFloor=landSurvey([...layout.objects,...headland,...harbor,...pacific].filter(o=>!o.id.endsWith("-pavement")));
  const {network,plaza}=ridgeSquare(west[0],east[0],front,y,extendedFloor,[...harbor,...pacific]);
  network.push(...headland);
  const added=[...harbor,...pacific,...network,...plaza];
  const existingIds=new Set([...layout.objects,...groups].map(o=>o.id));
  if ([...added.map(o=>o.id),westRidgeId,"west-ridge-library-square"].some(id=>existingIds.has(id)))
    throw Error("An existing piece or group already uses a Library Square ID. Rename it and preview again.");
  const district:LayoutGroup={id:westRidgeId,name:"West Ridge",kind:"district",parentId:null,
    objectIds:[...harbor,...pacific,...network].map(o=>o.id)};
  const square:LayoutGroup={id:"west-ridge-library-square",name:"Library Square",kind:"block",parentId:westRidgeId,
    objectIds:plaza.map(o=>o.id)};
  const result:WorldLayout={...layout,objects:[...layout.objects,...added],groups:[...groups,district,square]};
  parseLayout(result);
  checkLiveDistrict(result,"Depot Quarter, Waterfront and West Ridge Library Square");
  const {lanes}=buildDrivingMap(result.objects);
  const counts=new Map<string,number>();
  for (const lane of lanes) counts.set(lane.road,(counts.get(lane.road) ?? 0)+1);
  if (added.some(o=>o.piece==="excavated-road" && counts.get(o.id)!==2))
    throw Error("An obstruction prevents two-way driving on a Library Square street.");
  for (const id of ["west-ridge-harbor-road-0","west-ridge-pacific-road-0"]) {
    const gateway=(i:number)=>lanes[i].road===id;
    const original=(i:number)=>!lanes[i].road.startsWith("west-ridge-");
    if (!lanes.some((lane,i)=>gateway(i) && lane.next.some(original)) ||
        !lanes.some((lane,i)=>original(i) && lane.next.some(gateway)))
      throw Error("An edited waterfront junction prevents entering or leaving a Library Square approach.");
  }
  return {ok:true as const,layout:result,objectCount:added.length,connectorNames:[...connectors]};
}

export function previewWestRidge(layout: WorldLayout): WestRidgePreview {
  try { return extend(layout); }
  catch (error) { return {ok:false,reason:error instanceof Error?error.message:"Library Square could not fit this waterfront."}; }
}
