import { degrees, parseLayout, partTransform, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { isMooredMarinaBoat } from "../props/sceneryDetail.ts";
import { harborFleets, harborVesselFit, mooredHarborVessel } from "./harborVessel.ts";
import { landSurvey } from "./landSurvey.ts";
import { clipFootprint } from "./terrainCuts.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";

export const mooringFleet = Object.values(harborFleets).flat();
export const isMooringPier = (item: LayoutObject) => item.solid && (item.piece === "pier" || item.piece === "quay-wall");
type Frame = {x:number; z:number; yaw:number};

function transform(points: V3[], frame: Frame, toLocal = false): V3[] {
  const a = frame.yaw * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return points.map(([x,y,z]) => toLocal
    ? [c*(x-frame.x)-s*(z-frame.z),y,s*(x-frame.x)+c*(z-frame.z)]
    : [frame.x+c*x+s*z,y,frame.z-s*x+c*z]);
}

function area(polygon: V3[]) {
  if (!polygon.length) return 0;
  const [x,,z] = polygon[0];
  return Math.abs(polygon.reduce((sum, a, i) => {
    const b = polygon[(i+1)%polygon.length];
    return sum + (a[0]-x)*(b[2]-z) - (a[2]-z)*(b[0]-x);
  }, 0)) / 2;
}

function corners(w:number, d:number): V3[] {
  return [[-w/2,0,-d/2],[w/2,0,-d/2],[w/2,0,d/2],[-w/2,0,d/2]];
}

// Subtract each water tile from the swept polygon. This also works across
// rotated tile seams, overlapping tiles, and very narrow gaps between tiles.
function coveredByWater(sweep:V3[], waters:LayoutObject[], level:number) {
  let remaining = [sweep];
  for (const tile of waters) {
    const [x,,z] = tile.position, frame = {x,z,yaw:tile.yaw};
    const w = tile.size[0]/2, d = tile.size[2]/2;
    if (Math.abs(tile.position[1]+tile.size[1]-level) > .02) {
      if (area(clipFootprint(transform(sweep,frame,true),-w,w,-d,d)) > .00001) return false;
      continue;
    }
    remaining = remaining.flatMap(polygon => {
      const local = transform(polygon,frame,true);
      if (area(clipFootprint(local,-w,w,-d,d)) < .00001) return [polygon];
      const bands = [[-Infinity,-w,-Infinity,Infinity],[w,Infinity,-Infinity,Infinity],
        [-w,w,-Infinity,-d],[-w,w,d,Infinity]];
      return bands.map(([l,r,n,f]) => clipFootprint(local,l,r,n,f))
        .filter(part => area(part) > .00001).map(part => transform(part,frame));
    });
  }
  return remaining.length === 0;
}

function blocksSweep(item:LayoutObject, sweep:V3[], bottom:number, top:number) {
  const overlaps = (p:V3, size:V3, low:number, high:number) =>
    low <= top && high >= bottom && area(clipFootprint(transform(sweep,{x:p[0],z:p[2],yaw:item.yaw},true),
      -size[0]/2,size[0]/2,-size[2]/2,size[2]/2)) > .00001;
  // Outriggers, masts and the upper decks of an existing mooring need clearance
  // even where its driving collider deliberately represents only the hull.
  if (isMooredMarinaBoat(item)) return overlaps(item.position,item.size,item.position[1],item.position[1]+item.size[1]);
  if (!item.solid || (item.terrain && item.piece === "terrain-grid")) return false;
  return item.parts.some(part => {
    if (part.solid === false) return false;
    const {position,size} = partTransform(item,part);
    const half = (size[1]+Math.abs((part.rise??0)*item.size[1]))/2;
    return overlaps(position,size,position[1]-half,position[1]+half);
  });
}

/** Try both long faces and both bow directions. Center, then try the ends
 * so an occupied section of a long quay can still accept a second vessel. */
export function previewPierMooring(base:WorldLayout, pierId:string, piece:string, roadY=0) {
  const pier = base.objects.find(o => o.id === pierId);
  if (!pier || !isMooringPier(pier)) throw Error("Choose a solid pier or quay wall.");
  if (!mooringFleet.some(id => id === piece)) throw Error("Choose a registered harbor vessel.");
  const {model,profile,length,beam} = harborVesselFit(piece);
  const alongX = pier.size[0] >= pier.size[2];
  const span = Math.max(pier.size[0],pier.size[2]), width = Math.min(pier.size[0],pier.size[2]);
  const endMargin = Math.max(1,length*.025), room = (span-length)/2-endMargin;
  if (room < 0) throw Error(model.label+" needs at least "+Math.ceil(length+2*endMargin)+" m of straight pier.");
  const frame = {x:pier.position[0],z:pier.position[2],yaw:pier.yaw+(alongX?90:0)};
  const reach = span/2 + length*1.5 + width/2 + beam + 2;
  const nearby = base.objects.filter(o => Math.hypot(o.position[0]-frame.x,o.position[2]-frame.z)
    <= reach + Math.hypot(o.size[0],o.size[2])/2);
  const waters = nearby.filter(isWaterRegion), ground = landSurvey(nearby);
  const obstacles = nearby.filter(o => !isWaterRegion(o));
  const fender = Math.max(.5,profile.dimensions[0]*.045);
  const offsets = [0];
  const stations = Math.min(24, Math.ceil(room / (length/2)));
  for (let i=1; i<=stations; i++) offsets.push(i*room/stations, -i*room/stations);
  let besideDeck = false, wet = false, deep = false;
  for (const offset of offsets) for (const side of [-1,1]) {
    const sideOffset = side*((width+beam)/2 + fender);
    const [[cx,,cz]] = transform([[sideOffset,0,offset]],frame);
    const level = waterSurfaceAt(waters,cx,cz);
    if (level === null) continue;
    const deck = pier.position[1]+pier.size[1];
    if (deck < level-.05 || deck > level+model.size[1]-profile.draft) continue;
    besideDeck = true;
    for (const forward of [1,-1]) {
      const [[x,,z]] = transform([[sideOffset,0,offset+forward*length/2]],frame);
      const sweep = transform(corners(beam,2*length),{x,z,yaw:frame.yaw});
      if (!coveredByWater(sweep,waters,level)) continue;
      wet = true;
      const bottom = level - profile.draft;
      const terrain = ground.footprint(x,z,beam,2*length,frame.yaw);
      if (Math.max(terrain?.high ?? -Infinity,base.ground === false ? -Infinity : roadY) > bottom-.3) continue;
      deep = true;
      if (obstacles.some(o => blocksSweep(o,sweep,bottom-.3,bottom+model.size[1]))) continue;
      const taken = new Set([...base.objects,...(base.groups??[])].map(o=>o.id));
      let index = 1;
      while (taken.has("marina-moored-pier-"+index)) index++;
      const boat = mooredHarborVessel(piece,"marina-moored-pier-"+index,model.label,cx,cz,level,
        degrees(frame.yaw+(forward>0?0:180)));
      const groups = base.groups?.map(g => g.objectIds.includes(pier.id)
        ? {...g,objectIds:[...g.objectIds,boat.id]} : g);
      return {base,doc:parseLayout({...base,groups,objects:[...base.objects,boat]}),addedPieces:[boat],length,pier};
    }
  }
  throw Error(!besideDeck ? "Choose a pier with a deck beside the water at vessel height."
    : !wet ? "This pier needs continuous water alongside and for one vessel length beyond the bow."
    : !deep ? "The berth or its departure is too shallow for this vessel."
    : "Both faces or their departure paths are obstructed. Choose another pier or a smaller vessel.");
}
