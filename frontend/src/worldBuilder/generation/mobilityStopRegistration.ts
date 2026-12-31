import { buildDrivingMap } from "../../navigation/lanes/drivingLanes.ts";
import { parseLayout, layoutShapeCount, type LayoutObject, type WorldLayout } from "../document/layoutDocument.ts";
import { authoredMobilityStops, MOBILITY_STOP_PREFIX } from "../../store/missions/mobilityStopContract.ts";

type Role = "curb" | "walk" | "layby" | "bay-0";
export type MobilityStopPieces = Record<Role, LayoutObject> & {approachRoads:LayoutObject[]};

/** A pure, undoable authoring adapter for World Builder generators.
 *
 * The map builder owns position, road construction, grading and clearance.
 * This helper packages the already-fitted NEW pieces and rejects a decorative
 * road, broken group or disconnected approach before committing anything.
 * Nothing here creates geographic terrain or installs a particular venue. */
export function previewMobilityStop(base:WorldLayout, districtId:string, stableKey:string,
    parts:MobilityStopPieces) {
  const parent=base.groups?.find(g=>g.id===districtId && g.kind==="district");
  if(!parent)throw Error("Choose a valid destination district.");
  if(base.repeat!==false)throw Error("Passenger stops need a non-repeating world.");
  if(!/^[a-z0-9](?:[a-z0-9-]{0,55})$/.test(stableKey))
    throw Error("Choose a stable lowercase stop ID up to 56 characters.");
  if(!parts.approachRoads.length || parts.approachRoads.length>8)
    throw Error("Provide one to eight real road approach sections.");
  const id=MOBILITY_STOP_PREFIX+stableKey;
  if(base.groups?.some(g=>g.id===id))
    throw Error("This mobility stop already exists; edit its existing group.");
  const entries:[string,LayoutObject][]=[
    ...(["curb","walk","layby","bay-0"] as const).map(role=>[role,parts[role]] as [string,LayoutObject]),
    ...parts.approachRoads.map((o,i)=>["approach-road-"+i,o] as [string,LayoutObject]),
  ];
  const seen=new Set(base.objects.map(o=>o.id));
  const pieces=entries.map(([role,item])=>{
    if(seen.has(item.id))throw Error("This part already belongs to the map; supply new fitted pieces.");
    const next={...item,id:id+"-"+role};
    if(seen.has(next.id))throw Error("This stop ID collides with an existing map piece.");
    seen.add(next.id);
    return next;
  });
  if(base.objects.length+pieces.length>2048)
    throw Error("This live world has insufficient piece capacity for a new stop.");
  const groups=[...(base.groups??[]),{id,kind:"block" as const,parentId:districtId,
    name:"Passenger pickup and drop-off",objectIds:pieces.map(o=>o.id)}];
  const doc=parseLayout({...base,objects:[...base.objects,...pieces],groups});
  if(layoutShapeCount(doc.objects)>20480)
    throw Error("This stop exceeds the live collision budget.");
  if(new TextEncoder().encode(JSON.stringify(doc)).length>2*1024*1024)
    throw Error("This stop exceeds the current live map payload budget.");
  const stop=authoredMobilityStops(doc).find(s=>s.id===id);
  if(!stop)throw Error("The fitted curb, walk, staging bay and road do not satisfy mobility-stop-v1.");
  if(authoredMobilityStops(base).some(old=>
    Math.hypot(old.position[0]-stop.position[0],old.position[2]-stop.position[2])<8 &&
    Math.abs(old.position[1]-stop.position[1])<1.5))
    throw Error("A registered passenger stop already serves this curb.");

  const graph=buildDrivingMap(doc.objects);
  const newRoads=new Set(pieces.filter(o=>o.id.startsWith(id+"-approach-road-")).map(o=>o.id));
  const oldRoads=new Set(base.objects.map(o=>o.id));
  const connects=(from:ReadonlySet<string>,to:ReadonlySet<string>)=>graph.lanes.some(l=>
    from.has(l.road) && l.next.some(j=>to.has(graph.lanes[j].road)));
  if(!connects(oldRoads,newRoads) || !connects(newRoads,oldRoads))
    throw Error("The new pickup approach is not connected to existing two-way traffic lanes.");

  return {base,doc,id,stop,addedPieces:pieces};
}
