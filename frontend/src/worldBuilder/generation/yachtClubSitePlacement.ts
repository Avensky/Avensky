import { makePieceObject, parseLayout, partTransform, pieceById,
  type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { authoredSurfaceHeight } from "./authoredSurfaceHeight.ts";
import { colliderBox } from "./excavation.ts";
import { geographicFrame } from "./geographicFrame.ts";
import { mooredHarborVessel } from "./harborVessel.ts";
import { placeMaps, placesOnMap, type PlaceMap } from "./sanDiegoPlaces.ts";
import { waterSurfaceAt } from "./waterRegions.ts";

/** The installed binational and Mini San Diego maps share a 1:8 horizontal frame.
 * This footprint deliberately does NOT paste the full-size 396 m club grounds
 * or overwrite the surveyed shoreline, road network or existing marine tiles. */
export const regionalClubHeadings = [0, 90, 180, 270] as const;
export type RegionalClubHeading = typeof regionalClubHeadings[number];
export const regionalClubOffsets = [-12, -8, -4, 0, 4, 8, 12] as const;
export type RegionalClubOffset = typeof regionalClubOffsets[number];

export type RegionalClubPlacement = {
  base: WorldLayout;
  doc: WorldLayout;
  id: string;
  addedPieces: LayoutObject[];
  name: string;
  siteId: string;
  heading: RegionalClubHeading;
  offset: RegionalClubOffset;
  anchor: V3;
};

type SolidPart = ReturnType<typeof partTransform>;
const radians = Math.PI / 180;
const livePieceLimit = 2048;
const liveWireBytes = 2 * 1024 * 1024;

/** SAT footprint + vertical interval: a single support slab or hidden wall can
 * veto placement, but natural land and the ocean must be checked separately. */
function partsTouch(a: SolidPart, b: SolidPart) {
  if (Math.abs(a.position[1] - b.position[1]) >= (a.size[1] + b.size[1]) / 2 - .025) return false;
  const rect = (p: SolidPart) => {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    return {axes:[[c,-s],[s,c]], half:[p.size[0]/2,p.size[2]/2]};
  };
  const A = rect(a), B = rect(b), dx = a.position[0]-b.position[0], dz = a.position[2]-b.position[2];
  const dot = (u:number[],v:number[]) => u[0]*v[0]+u[1]*v[1];
  return [...A.axes,...B.axes].every(axis =>
    Math.abs(dx*axis[0]+dz*axis[1]) <
      A.half[0]*Math.abs(dot(axis,A.axes[0]))+A.half[1]*Math.abs(dot(axis,A.axes[1]))+
      B.half[0]*Math.abs(dot(axis,B.axes[0]))+B.half[1]*Math.abs(dot(axis,B.axes[1]))-.025);
}
function solidParts(item: LayoutObject) {
  if (!item.solid) return [] as SolidPart[];
  // GLB prefabs and road meshes store their detailed solid shapes in the
  // registered model/road, not in LayoutObject.parts. Use a conservative
  // world-space envelope rather than letting their empty parts bypass clearance.
  if ((item.model || item.road) && !item.parts.length)
    return [{position:[item.position[0],item.position[1]+item.size[1]/2,item.position[2]] as V3,
      size:item.size,yaw:item.yaw*radians}];
  return item.parts.filter(part => part.solid !== false).map(part => partTransform(item,part));
}
function inspectExisting(base: WorldLayout, addedPieces: LayoutObject[]) {
  // The surveyed ground supports the club; it is not an obstacle. Real buildings,
  // roads, retaining walls, dock furniture and other vessels are obstacles.
  const existing = base.objects.filter(o => o.solid && !o.terrain &&
    o.piece !== "harbor-seabed" && o.piece !== "coastal-water-visual" && o.piece !== "excavated-water");
  const proposed = addedPieces.filter(o => o.solid).flatMap(solidParts);
  for (const item of existing) {
    // Avoid expanding every distant building/road into parts.
    const dx = Math.abs(item.position[0]-addedPieces[0].position[0]);
    const dz = Math.abs(item.position[2]-addedPieces[0].position[2]);
    if (dx > item.size[0]/2 + 80 && dz > item.size[2]/2 + 80) continue;
    if (solidParts(item).some(part => proposed.some(incoming => partsTouch(part,incoming))))
      throw Error("The proposed club overlaps " + item.name + ". Turn or shift the shoreline footprint.");
  }
}
function asset(piece:string,id:string,name:string,at:V3,yaw:number,scale:number):LayoutObject {
  const source=pieceById(piece);
  if(!source) throw Error("Missing installed yacht-club asset " + piece);
  const o=makePieceObject(source,id,name,at,yaw);
  o.size=o.size.map(n=>n*scale) as V3;
  return o;
}

/** Preview only: the caller must explicitly commit the returned parsed document.
 * Every coordinate and heading is local to the existing 1:8 map. Source venue
 * pins are approximate clubhouse frontages, not surveyed berth centre lines. */
export function previewRegionalYachtClub(base:WorldLayout,map:PlaceMap,siteId:string,
  heading:RegionalClubHeading=0,offset:RegionalClubOffset=0):RegionalClubPlacement {
  if(base.map_id!==map || !Object.hasOwn(placeMaps,map))
    throw Error("Open the matching San Diego geographic draft first.");
  if(!regionalClubHeadings.includes(heading) || !regionalClubOffsets.includes(offset))
    throw Error("Use a listed shoreline heading and offset.");
  const site=placesOnMap(map,"Yacht clubs").find(item=>item.id===siteId);
  if(!site) throw Error("Choose a yacht club inside this map.");
  const id="geo-yacht-"+site.id;
  if(base.groups?.some(group=>group.id===id) || base.objects.some(o=>o.id.startsWith(id+"-")))
    throw Error("This club already has an authored location in this draft. Edit its existing group.");
  if(map==="binational_practice" && site.id==="sd-yacht-club" &&
    base.objects.some(o=>o.id==="bin-marina-sdyc-quay"))
    throw Error("San Diego Yacht Club is already modeled here. Edit its installed clubhouse and docks instead.");

  const origin=geographicFrame(placeMaps[map]).project(site.lon,site.lat);
  const angle=heading*radians, c=Math.cos(angle), s=Math.sin(angle);
  const at=(u:number,v:number,y=0):V3=>
    [origin.x+c*u+s*(v+offset),y,origin.z-s*u+c*(v+offset)];
  const shore=at(0,-7), bay=at(0,14);
  const shoreLevel=authoredSurfaceHeight(base.objects,shore[0],shore[2]);
  if(shoreLevel===undefined || !Number.isFinite(shoreLevel))
    throw Error("No modeled land supports the clubhouse here. Choose a different shoreline heading or offset.");
  const bayLevel=waterSurfaceAt(base.objects,bay[0],bay[2]);
  if(bayLevel===null)
    throw Error("No navigable authored water reaches this berth. Rotate or shift the footprint, or prepare the shoreline first.");
  for(const [u,v] of [[0,33],[-11,14],[11,14],[0,23]] as const) {
    const [x,,z]=at(u,v);
    const water=waterSurfaceAt(base.objects,x,z);
    if(water===null || Math.abs(water-bayLevel)>.3)
      throw Error("The guest approach or member fairway is not continuously watered. Turn or shift the footprint.");
  }
  const deck=bayLevel+.72, shoreTop=shoreLevel+.06;
  if(Math.abs(shoreTop-deck)>1.6)
    throw Error("The club entrance is too steep for a safe boarding gangway. Adjust the shoreline placement.");
  const frame=heading;
  const pieces:LayoutObject[]=[];
  function box(key:string,piece:string,name:string,u:number,v:number,bottom:number,
    size:V3,color:string,solid=true) {
    const o=colliderBox(id+"-"+key,piece,at(u,v,bottom),size,color,frame,solid);
    o.name=name;pieces.push(o);return o;
  }
  box("terrace","pier","Waterside restaurant terrace",0,-2,shoreTop-.21,[11,.21,4],"#bda487");
  // Reuse the authored, fitted cafe prefab and its collisions; only the
  // world scale changes, not the full-size layout's original source model.
  pieces.push(asset("prefab-commercial-cafe-01-3x2",id+"-cafe","Clubhouse and restaurant",
    at(0,-7,shoreTop),frame-90,.15));
  box("guest-dock","pier","Visiting yacht restaurant berth",0,8,deck-.52,[12,.52,1.6],"#bda184");
  pieces.push(terrainPatch(id+"-gangway","Restaurant-to-guest-berth gangway",[
    [at(-.68,-1,shoreTop),at(.68,-1,shoreTop)],
    [at(-.68,7.3,deck),at(.68,7.3,deck)]
  ],"#b8a68b","terrain-grid","firm"));
  for(const [i,u] of [-10.5,10.5].entries()) {
    box("member-walk-"+i,"pier","Members · floating dock",u,16,deck-.52,[.95,.52,23],"#a99274");
    for(const sign of [-1,1]) {
      const piece=sign<0 ? "stage-marina-flybridge-cruiser" : "stage-iolla";
      const point=at(u+sign*2.4,16);
      pieces.push(mooredHarborVessel(piece,id+"-member-"+i+"-"+(sign<0?"west":"east"),
        "Member yacht berth",point[0],point[2],bayLevel,frame+(sign<0?-90:90),placeMaps[map].horizontalScale));
    }
  }
  const guest=at(0,11);
  pieces.push(mooredHarborVessel("stage-marina-stepped-glass-superyacht",id+"-guest-yacht",
    "Visiting yacht · restaurant landing",guest[0],guest[2],bayLevel,frame+90,placeMaps[map].horizontalScale));
  const holding=at(0,33);
  pieces.push(mooredHarborVessel("stage-yacht",id+"-waiting-yacht",
    "Waiting yacht · open-water approach",holding[0],holding[2],bayLevel,frame+90,placeMaps[map].horizontalScale));
  // Each yacht presents a different deck height. Two narrow fixed landing
  // ramps serve successive visitors without forcing a passenger to step
  // through a hull or jump from the boat to the quayside.
  for (const [index,key,u] of [[0,"high",-.45],[1,"low",.45]] as const) {
    const boat=pieces.find(piece=>piece.id===id+(index===0?"-guest-yacht":"-waiting-yacht"))!;
    const hull=boat.parts[0];
    const deckY=boat.position[1]+boat.size[1]*(hull.position[1]+hull.size[1]/2);
    if (!Number.isFinite(deckY) || Math.abs(deckY-deck)>1.15)
      throw Error("This vessel's boarding deck cannot meet the regional guest landing safely.");
    pieces.push(terrainPatch(id+"-boat-ramp-"+key,"Guest yacht · "+key+" boarding ramp",[
      [at(u-.3,8.8,deck),at(u+.3,8.8,deck)],
      [at(u-.3,10.35,deckY),at(u+.3,10.35,deckY)]
    ],"#c4b49b","terrain-grid","firm"));
  }
  // Simple, editable sign rather than a duplicate city-scale building.
  box("entry-sign","marina-office",site.name+" · entrance",3.8,-5,shoreTop,[1.9,1.2,.2],"#d8ccb5");

  // The map's own physical terrain must support every hull's draft. Water
  // coverage alone does not imply an open channel over a shallow coastal shelf.
  const seabed=base.objects.filter(item=>item.terrain && item.solid);
  for(const hull of pieces.filter(item=>item.id.includes("-yacht") || item.id.includes("-member-"))) {
    if(!hull.piece.startsWith("stage-")) continue;
    const level=authoredSurfaceHeight(seabed,hull.position[0],hull.position[2]);
    if(level===undefined || level>hull.position[1]-.08)
      throw Error("The surveyed channel is missing or too shallow for "+hull.name+". Shift the berth or grade the harbor bed.");
  }
  inspectExisting(base,pieces);
  if(base.objects.length+pieces.length>livePieceLimit)
    throw Error("This regional draft has fewer than "+pieces.length+" free live pieces. Use another project or retire duplicate scenery first.");

  const doc=parseLayout({...base,objects:[...base.objects,...pieces],
    groups:[...(base.groups??[]),{id,name:site.name+" · editable club",
      kind:"district" as const,parentId:null,objectIds:pieces.map(o=>o.id)}]});
  if(new TextEncoder().encode(JSON.stringify(doc)).length>liveWireBytes)
    throw Error("This live map exceeds the 2 MiB authoring budget. Use a separate project or stream the district.");
  return {base,doc,id,addedPieces:pieces,name:site.name,siteId,heading,offset,anchor:at(0,0,shoreLevel)};
}
