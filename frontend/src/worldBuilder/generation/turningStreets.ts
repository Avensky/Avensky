import { degrees, makePieceObject, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch, type StreetTraffic } from "../document/terrainGrid.ts";
import { yieldSignOffset, yieldSignPiece } from "../roads/streetControls.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import type { SanDiegoRoadPath } from "./miniSanDiegoRoads.ts";

type XY = [number, number];
export type TurningStreetKind = "roundabout" | "cul-de-sac";
export type TurningStreetApproachConnection = {
  id: string;
  objectId: string;
  kind: "street";
  position: V3;
  yaw: number;
  width: number;
};
export type TurningStreetAccessSelection = {
  groupId: string;
  memberIds: string[];
  junction: TurningStreetKind;
  approaches: TurningStreetApproachConnection[];
};
const surfaceColor = "#474c4d";
const radians = Math.PI / 180;
const circleSteps = 24;
const savedTurningStreetId = /^(scene-(roundabout|cul-de-sac)-\d+)-\d+$/;

function terrainPoint(item: LayoutObject, index: number): V3 {
  const point = item.terrain!.points[index];
  const angle = item.yaw * radians, c = Math.cos(angle), s = Math.sin(angle);
  const x = point[0] * item.size[0], z = point[2] * item.size[2];
  return [item.position[0] + c*x + s*z, item.position[1] + point[1]*item.size[1],
    item.position[2] - s*x + c*z];
}

/** Recover stable public road sockets from one saved turning-street placement.
 * The socket uses the saved approach object identity and its collision ribbon;
 * it does not infer a second junction identity from labels or proximity. */
export function turningStreetConnections(members: readonly LayoutObject[]): TurningStreetApproachConnection[] {
  const matches = members.map(item => ({ item, match: savedTurningStreetId.exec(item.id) }))
    .filter(entry => entry.match);
  const prefixes = new Set(matches.map(entry => entry.match![1]));
  const kinds = new Set(matches.map(entry => entry.match![2] as TurningStreetKind));
  if (prefixes.size !== 1 || kinds.size !== 1) throw Error("Choose one complete saved turning-street group.");
  const kind = [...kinds][0];
  const serial = (item: LayoutObject) => Number(item.id.slice(item.id.lastIndexOf("-") + 1));
  const approaches = matches.map(entry => entry.item).filter(item => item.terrain?.traffic === "street-approach")
    .sort((a, b) => serial(a) - serial(b));
  const expected = kind === "roundabout" ? 3 : 1;
  if (approaches.length !== expected || approaches.some(item => item.terrain!.columns !== 2 || item.terrain!.points.length !== 4))
    throw Error("Choose one complete saved turning-street group.");
  return approaches.map(approach => {
    const outerLeft = terrainPoint(approach, 0), outerRight = terrainPoint(approach, 1);
    const innerLeft = terrainPoint(approach, 2), innerRight = terrainPoint(approach, 3);
    const position = outerLeft.map((value, axis) => (value + outerRight[axis]) / 2) as V3;
    const inner = innerLeft.map((value, axis) => (value + innerRight[axis]) / 2) as V3;
    return { id: approach.id + ":road", objectId: approach.id, kind: "street" as const, position,
      yaw: degrees(Math.atan2(position[0] - inner[0], position[2] - inner[2]) / radians),
      width: Math.hypot(outerRight[0] - outerLeft[0], outerRight[2] - outerLeft[2]) };
  });
}

/** Resolve a saved cul-de-sac or three-arm turning street from one selected
 * public approach. Incomplete or multiply-owned placements expose no socket. */
export function selectedTurningStreetAccess(layout: Pick<WorldLayout, "groups" | "objects">,
  approachId: string): TurningStreetAccessSelection | undefined {
  const selected = layout.objects.find(item => item.id === approachId);
  const match = selected && savedTurningStreetId.exec(selected.id);
  if (!match || selected.terrain?.traffic !== "street-approach") return undefined;
  const [prefix, kind] = [match[1], match[2] as TurningStreetKind];
  let selection: TurningStreetAccessSelection | undefined;
  for (const group of layout.groups ?? []) {
    if (!group.objectIds.includes(approachId)) continue;
    const memberIds = group.objectIds.filter(id => id.startsWith(prefix + "-"));
    const owned = new Set(memberIds);
    const members = layout.objects.filter(item => owned.has(item.id));
    if (members.length !== memberIds.length || owned.size !== memberIds.length) continue;
    let approaches: TurningStreetApproachConnection[];
    try { approaches = turningStreetConnections(members); }
    catch { continue; }
    if (!approaches.some(connection => connection.objectId === approachId)) continue;
    if (selection) return undefined;
    selection = { groupId: group.id, memberIds, junction: kind, approaches };
  }
  return selection;
}

// +Z is south. Increasing theta viewed from above is counterclockwise, with the
// splitter to the driver's left on entry and the center island to the left inside.
function pointAt(degrees: number, radial: number, tangent = 0): XY {
  const c = Math.cos(degrees*radians), s = Math.sin(degrees*radians);
  return [radial*c-tangent*s, -radial*s-tangent*c];
}

/** A flat, editable street end. Distances are game metres. The western approach
 * meets an ordinary road at 32 m from the circle, or 20 m from the bulb center. */
export function turningStreet(kind: TurningStreetKind, id: string, center: V3, yaw = 0, westWidth = 8.5, profileApproaches = false) {
  const objects: LayoutObject[] = [], roads: SanDiegoRoadPath[] = [];
  const c = Math.cos(yaw*radians), s = Math.sin(yaw*radians);
  const world = ([x,z]:XY, dy = 0): V3 => [center[0]+c*x+s*z, center[1]+dy, center[2]-s*x+c*z];
  function patch(suffix:string, label:string, rows:V3[][], color:string, surface:"firm"|"grass", traffic?:StreetTraffic) {
    const item = terrainPatch(id+"-"+suffix,label,rows,color,"terrain-grid",surface);
    if (traffic) item.terrain!.traffic=traffic;
    objects.push(item);
    return item;
  }
  function ribbon(suffix: string, label: string, centers: XY[], widths: number[], flow: StreetTraffic) {
    const rows=centers.map(([x,z],i)=>{
      const a=centers[Math.max(0,i-1)], b=centers[Math.min(i+1,centers.length-1)];
      const dx=b[0]-a[0], dz=b[1]-a[1], half=widths[i]/(2*Math.hypot(dx,dz));
      return [world([x-dz*half,z+dx*half]),world([x+dz*half,z-dx*half])];
    });
    patch(suffix,label,rows,surfaceColor,"firm",flow);
    roads.push({id:id+"-"+suffix,name:label,points:centers.map(p=>world(p)),width:Math.max(...widths),elevated:false});
  }
  function disk(suffix:string,label:string,radius:number,dy:number,color:string,surface:"firm"|"grass",traffic?:StreetTraffic) {
    // Two monotone chains cover the entire regular polygon, including both end
    // faces. There are no zero-area triangles at its poles.
    const rows=Array.from({length:circleSteps/2},(_,i)=>[
      world(pointAt((i+1)*360/circleSteps,radius),dy),world(pointAt(-i*360/circleSteps,radius),dy)
    ]);
    patch(suffix,label,rows,color,surface,traffic);
  }
  const ring = kind==="roundabout", radius=ring?11.8:8.2, width=ring?6.4:5.8;
  const label=ring?"Neighborhood roundabout":"Residential turning bulb";
  const ringRows=Array.from({length:circleSteps+1},(_,i)=>[
    world(pointAt(i*360/circleSteps,radius+width/2)),world(pointAt(i*360/circleSteps,radius-width/2))
  ]);
  patch("circle",label,ringRows,surfaceColor,"firm","one-way");
  roads.push({id:id+"-circle",name:label,points:ringRows.map(([a,b])=>[(a[0]+b[0])/2,a[1],(a[2]+b[2])/2]),
    width:width+1,elevated:false});
  const inner=radius-width/2;
  if(ring) {
    const curb=Array.from({length:circleSteps+1},(_,i)=>[
      world(pointAt(i*360/circleSteps,inner)),world(pointAt(i*360/circleSteps,inner-.45),.22)
    ]);
    patch("curb","Roundabout island curb",curb,"#b5b0a3","firm");
    disk("island","Roundabout planted island",inner-.45,.22,"#728459","grass");
  } else {
    disk("apron","Open paved turning apron",inner,0,surfaceColor,"firm","apron");
  }
  // The ground underneath the center is part of the cut even where there is
  // no lane centerline. This keeps the original hillside out of the island.
  roads.push({id:id+"-grade",name:label,points:[world([-1,0]),world([1,0])],width:inner*2+2,elevated:false});
  const arms=ring?[180,0,270]:[180];
  for (const bearing of arms) {
    const arm=(r:number,t=0)=>pointAt(bearing,r,t);
    const end=ring?32:20, fork=ring?22:15;
    const entryAngle=30*radians, along=radius*Math.cos(entryAngle), across=radius*Math.sin(entryAngle);
    const throat=ring?8.5:7.5;
    const stemWidth = profileApproaches ? roadProfile("section-street-2")!.width : bearing===180 ? westWidth : throat;
    ribbon("arm-"+bearing,"Two-way street approach",[arm(end),arm(fork)],
      [stemWidth,throat],profileApproaches ? "street-approach" : "two-way");
    const approach=[arm(fork),arm(fork-2.6,1.75),arm(along+3.3,across-1.95),arm(along,across)];
    const exit=[arm(along,-across),arm(along+3.3,-across+1.95),arm(fork-2.6,-1.75),arm(fork)];
    const laneWidth=ring?4.65:4.15;
    // The two mouths fan out from the shared centerline socket. The broad
    // pavement at that socket also carries the offset incoming/outgoing lanes.
    ribbon("enter-"+bearing,ring?"Yield to circulating traffic":"Enter turning bulb",approach,
      [throat,laneWidth,laneWidth,laneWidth],ring?"yield":"one-way");
    ribbon("exit-"+bearing,"Street exit",exit,[laneWidth,laneWidth,laneWidth,throat],"one-way");
    if(ring) {
      // Place the face alongside the shark teeth, right of approaching traffic.
      // Follow the curved entry tangent so a sign stays aligned when the kit rotates.
      const prev=world(approach[1]), next=world(approach[2]);
      const dx=next[0]-prev[0], dz=next[2]-prev[2], length=Math.hypot(dx,dz);
      const sign=world(arm(along+4,across-2));
      sign[0]-=dz*yieldSignOffset/length; sign[2]+=dx*yieldSignOffset/length;
      objects.push(makePieceObject(yieldSignPiece,id+"-yield-sign-"+bearing,"Yield to circulating traffic",sign,
        Math.atan2(-dx,-dz)/radians));
      const island=[ [world(arm(fork-4.2,.10),.13),world(arm(fork-4.2,-.10),.13)],
        [world(arm(along+5.3,.53),.13),world(arm(along+5.3,-.53),.13)],
        [world(arm(along+3,.22),.13),world(arm(along+3,-.22),.13)] ];
      patch("splitter-"+bearing,"Raised splitter island",island,"#c1b7a4","firm");
      // Three white shark teeth face approaching drivers. Each rounded tip is
      // a narrow finite edge, so it can use the same editable grid mesh.
      for(let i=-1;i<=1;i++) {
        const t=across-2+i*.85;
        const rows=[[world(arm(along+4.3,t+.05),.035),world(arm(along+4.3,t-.05),.035)],
          [world(arm(along+3.6,t+.35),.035),world(arm(along+3.6,t-.35),.035)]];
        const tooth=patch("yield-"+bearing+"-"+(i+1),"Yield pavement marking",rows,"#f2f0dd","firm");
        tooth.solid=false;
      }
    }
  }
  return {objects, roads};
}

export const turningStreetTemplates = [
  {id:"roundabout",name:"Three-arm roundabout",use:"Connect roads to the west, east and south approaches. Traffic yields on entry and circulates counterclockwise."},
  {id:"cul-de-sac",name:"Cul-de-sac turning bulb",use:"Connect a residential street to the west approach. The open paved bulb allows a car to turn around in one movement."}
] as const;

/** Join the east end of the valley parkway to the roundabout and its two
 * destination streets. Both bulbs provide a return path to the boulevard. */
export function missionValleyStreetEnds(socket:V3, approachWidth:number) {
  const [x,y,z]=socket;
  const circle:V3=[x+32,y,z];
  const round=turningStreet("roundabout","sd-valley-roundabout",circle,0,approachWidth);
  const east=turningStreet("cul-de-sac","sd-valley-court",[circle[0]+52,y,z],0,8.5);
  const south=turningStreet("cul-de-sac","sd-valley-gardens",[circle[0],y,z+52],-90,8.5);
  return {objects:[...round.objects,...east.objects,...south.objects], roads:[...round.roads,...east.roads,...south.roads]};
}
