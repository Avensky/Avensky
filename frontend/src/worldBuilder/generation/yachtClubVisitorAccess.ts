import { buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { layoutShapeCount, parseLayout, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { roadSurvey } from "./autoRoad.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { landscapeRoad } from "./lakeAster.ts";
import { laidLot, type Site } from "./surfaceParking.ts";
import { footprintObstacle } from "./westRidgeApproach.ts";
import { waterSurfaceAt } from "./waterRegions.ts";

const livePieces = 2048, liveBytes = 2 * 1024 * 1024;
const to2 = (p:V3):[number,number]=>[p[0],p[2]];
const distance = (a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
type Access = {base:WorldLayout;doc:WorldLayout;id:string;siteId:string;addedPieces:LayoutObject[];
  roadName:string;parkingSpaces:number;pickup:V3;};

const allowableRoad = (o:LayoutObject|undefined) => Boolean(o && o.solid &&
  (["road","excavated-road","coastal-road"].includes(o.piece) ||
    (o.piece==="terrain-grid" && o.terrain?.traffic==="two-way")) &&
  !/freeway|viaduct|highway|motorway|bridge|tunnel|ramp/i.test(o.id+" "+o.name));

/** Add one small landside parking and passenger-collection area to an authored
 * regional yacht club, only when it is possible to join an actual open road
 * endpoint. Other road geometry and all existing saved objects stay unchanged. */
export function previewYachtClubVisitorAccess(base:WorldLayout,siteId:string):Access {
  const id="geo-yacht-"+siteId, prefix=id+"-access";
  const club=base.groups?.find(g=>g.id===id && g.kind==="district");
  if (!club || !/^(?:binational_practice|mini_san_diego)$/.test(base.map_id))
    throw Error("Place the yacht club in a San Diego geographic draft first.");
  if (base.groups?.some(g=>g.id===prefix) || base.objects.some(o=>o.id.startsWith(prefix+"-")))
    throw Error("Visitor access already exists. Edit its parking and pickup group instead.");
  const owned=new Set(club.objectIds);
  const get=(suffix:string)=>base.objects.find(o=>o.id===id+"-"+suffix && owned.has(o.id));
  const dock=get("guest-dock"), cafe=get("cafe"), terrace=get("terrace");
  if (!dock || !cafe || !terrace)
    throw Error("The yacht club entrance or restaurant is incomplete.");
  const heading=dock.yaw, angle=heading*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const at=(u:number,v:number,y:number):V3=>
    [dock.position[0]+c*u+s*(v-8),y,dock.position[2]-s*u+c*(v-8)];
  const grass=base.objects.filter(o=>o.solid && o.terrain &&
    o.terrain.surface!=="sand" && o.terrain.surface!=="dirt");
  const grade=landSurvey(grass);
  const waters=base.objects.filter(o=>o.piece==="excavated-water" || o.piece==="coastal-water-visual");
  const dry=(u:number,v:number) => {
    const [x,,z]=at(u,v,0);
    const top=grade(x,z),sea=waterSurfaceAt(waters,x,z);
    if(top===undefined || (sea!==null && top<sea+.25))
      throw Error("Visitor parking needs contiguous, dry, surveyed ground. Move the access road or grade the shore.");
    return top;
  };
  const drop:V3=at(12,-17,dry(12,-17)+.04);
  const lotFloor=grade.footprint(...(():[number,number,number,number,number]=>{
    const [x,,z]=at(27,-24,0);
    return [x,z,16,18,heading];
  })());
  if (!lotFloor || lotFloor.high-lotFloor.low>.32)
    throw Error("No level land for eight visitor spaces next to the club entrance.");
  for(const [u,v] of [[19,-33],[35,-33],[19,-15],[35,-15],[27,-24],[12,-24],[18,-24]] as const)
    dry(u,v);
  const lotY=lotFloor.high+.035;
  const site:Site={x:at(27,-24,0)[0],z:at(27,-24,0)[2],y:lotY,w:16,d:18,yaw:heading};
  const pickup=at(17.1,-17,dry(17.1,-17)+.03);
  const gate=at(4.3,-5.1,dry(4.3,-5.1)+.035);

  const currentGraph=buildDrivingMap(base.objects);
  const candidates=roadSurvey(currentGraph).sockets.flatMap(({point,exits:[exit]})=>{
    if(!exit) return [];
    const length=distance(point,exit),span=distance(point,drop);
    if(length<2 || span<8 || span>65 || Math.abs(drop[1]-point[1])/span>.075) return [];
    // The road must continue out of its free end, not double back across its
    // existing junction or start from an unrelated elevated road.
    const straight=((point[0]-exit[0])*(drop[0]-point[0])+
      (point[2]-exit[2])*(drop[2]-point[2]))/(length*span);
    if(straight<.86) return [];
    // DrivingLane.start/end are visually trimmed for turning clearance.
    // The topology's junction positions are the true untrimmed road sockets.
    const lane=currentGraph.lanes.find(l=>l.mode==="road" &&
      ((distance([currentGraph.junctions[l.from].x,currentGraph.junctions[l.from].y,currentGraph.junctions[l.from].z],point)<.15 &&
        distance([currentGraph.junctions[l.to].x,currentGraph.junctions[l.to].y,currentGraph.junctions[l.to].z],exit)<.15) ||
       (distance([currentGraph.junctions[l.to].x,currentGraph.junctions[l.to].y,currentGraph.junctions[l.to].z],point)<.15 &&
        distance([currentGraph.junctions[l.from].x,currentGraph.junctions[l.from].y,currentGraph.junctions[l.from].z],exit)<.15)));
    const source=base.objects.find(o=>o.id===lane?.road);
    return allowableRoad(source) ? [{point,source:source!,span}] : [];
  }).sort((a,b)=>a.span-b.span);
  if(!candidates.length)
    throw Error("No nearby open ground-level road end faces this clubhouse. Extend a street stub toward the entrance before adding visitor access.");

  const obstacles=base.objects.filter(o=>o.solid && !o.terrain && !owned.has(o.id));
  const trafficTerrain=base.objects.filter(o=>o.solid && o.terrain?.traffic && !owned.has(o.id));
  function preview(candidate:typeof candidates[number]) {
    const start=candidate.point, segments=Math.max(2,Math.ceil(candidate.span/2.5));
    for(let i=0;i<=segments;i++){
      const t=i/segments,x=start[0]+(drop[0]-start[0])*t,z=start[2]+(drop[2]-start[2])*t;
      const y=grade(x,z),sea=waterSurfaceAt(waters,x,z);
      if(y===undefined || sea!==null && y<sea+.25 ||
        Math.abs((y+.04)-(start[1]+(drop[1]-start[1])*t))>.30)
        throw Error("The street-to-club road would leave level dry ground. Grade the route first.");
    }
    const blocked=[...obstacles,...trafficTerrain].filter(o=>o.id!==candidate.source.id);
    for(const o of blocked){
      const hit=footprintObstacle(o);
      if(hit(to2(start),to2(drop),4.5))
        throw Error("The street connection crosses "+o.name+". Choose a clear street end.");
      if(hit([site.x,site.z],[site.x,site.z],12.2))
        throw Error("Visitor parking overlaps "+o.name+". Move that object or park elsewhere.");
      if(hit(to2(pickup),to2(gate),1.1))
        throw Error("The restaurant pedestrian path crosses "+o.name+". Clear the walking route.");
    }
    // A road ends at an actual graph socket. It uses the shared road collider
    // generator rather than a visual-only driveway.
    const road=landscapeRoad([start,drop],prefix+"-visitor",()=> "Yacht club visitor approach");
    // The lot's parking-bay pieces retain standard return poses and editing.
    const parking=laidLot(prefix+"-lot","Yacht club visitor parking",site);
    const curb=colliderBox(prefix+"-pickup-curb","sidewalk",
      [pickup[0],pickup[1]-.11,pickup[2]],[1.5,.11,7.2],"#c8bda9",heading);
    curb.name="Passenger pickup and drop-off curb";
    // A flush paved apron bridges the small gap between the access road edge
    // and the standard parking-lot apron. It is not a second fake traffic lane.
    const apron=terrainPatch(prefix+"-lot-entry","Parking entrance apron",[
      [at(16.5,-27,dry(16.5,-27)+.06),at(16.5,-21,dry(16.5,-21)+.06)],
      [at(19,-27,lotY),at(19,-21,lotY)]
    ],"#676b6c","terrain-grid","firm");
    apron.terrain!.traffic="apron";
    const pathPoints=[[17.1,-17],[13.2,-15],[9,-11],[4.3,-5.1]] as const;
    const walk=terrainPatch(prefix+"-passenger-walk","Pedestrian path to club entrance",
      pathPoints.map(([u,v])=>[
        at(u-.68,v,dry(u-.68,v)+.065),at(u+.68,v,dry(u+.68,v)+.065)
      ]),"#c4b69d","terrain-grid","firm");
    const addedPieces=[...road,...parking,curb,apron,walk];
    if(base.objects.length+addedPieces.length>livePieces)
      throw Error("This regional world has insufficient live object capacity for visitor parking.");
    const doc=parseLayout({...base,objects:[...base.objects,...addedPieces],
      groups:[...(base.groups??[]),{id:prefix,name:"Visitor parking and passenger collection",
        kind:"block" as const,parentId:id,objectIds:addedPieces.map(o=>o.id)}]});
    const bytes=new TextEncoder().encode(JSON.stringify(doc)).length;
    if(bytes>liveBytes)throw Error("This regional world exceeds the live payload budget. Use a separate project or streaming.");
    if(layoutShapeCount(doc.objects)>20480)throw Error("This map exceeds the collision-shape budget.");

    const graph=buildDrivingMap(doc.objects),newIds=new Set(road.map(o=>o.id));
    const connects=(inbound:boolean)=>graph.lanes.some(l=>
      newIds.has(l.road)===inbound && l.next.some(n=>
        newIds.has(graph.lanes[n].road)!==inbound));
    if(!connects(true) || !connects(false))
      throw Error("The entrance road did not connect bidirectionally to the existing road lanes. Extend the road stub first.");
    return {base,doc,id:prefix,siteId,addedPieces,roadName:candidate.source.name,
      parkingSpaces:parking.filter(o=>o.piece==="parking-bay").length,pickup} satisfies Access;
  }
  let reason="";
  for(const candidate of candidates){
    try{return preview(candidate);}
    catch(e){reason=e instanceof Error?e.message:"Cannot add a visitor connection.";}
  }
  throw Error(reason||"No safe visitor entrance could be fitted to the nearby streets.");
}
