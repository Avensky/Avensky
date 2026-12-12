import { degrees, parseLayout, partTransform, type LayoutObject, type V3, type WorldLayout } from "../document/layoutDocument.ts";
import { terrainIndices } from "../document/terrainGrid.ts";
import { modelAsset, modelSolid } from "../models/modelCatalog.ts";
import { localBounds } from "../roads/layoutSnapping.ts";
import { roadAsset, roleSolid } from "../roads/roadCatalog.ts";
import { isMooredMarinaBoat } from "../props/sceneryDetail.ts";
import { harborFleets, harborVesselFit, mooredHarborVessel } from "./harborVessel.ts";
import { landSurvey } from "./landSurvey.ts";
import { clipFootprint } from "./terrainCuts.ts";
import { isWaterRegion, waterSurfaceAt } from "./waterRegions.ts";

export const mooringFleet = Object.values(harborFleets).flat();
const nativeDock = (item:LayoutObject) => item.model &&
  modelSolid("floor",item.model) &&
  (item.model.asset === "lsp-pontoon" || item.model.asset.startsWith("lsp-marina-")) &&
  !item.model.asset.startsWith("lsp-marina-regional-bank-");
export const isMooringPier = (item: LayoutObject) => item.solid &&
  (item.piece === "pier" || item.piece === "quay-wall" || !!nativeDock(item));
type Frame = {x:number; z:number; yaw:number};

/** Native dock origins are deck anchors, while older primitive piers are
 * anchored at their bottoms. Use measured floor geometry for native berths. */
export function mooringPierFrame(pier:LayoutObject) {
  let x= pier.position[0], z= pier.position[2], w= pier.size[0], d= pier.size[2];
  const y= pier.position[1];
  let top = y+pier.size[1];
  if (nativeDock(pier)) {
    const asset = modelAsset(pier.model!.asset)!;
    const points = asset.colliders.filter(mesh => mesh.role === "floor").flatMap(mesh => mesh.vertices);
    if (!points.length) throw Error("The dock has no measured boarding surface.");
    const lo = [0,1,2].map(i => Math.min(...points.map(p => p[i]*pier.size[i]/asset.size[i])));
    const hi = [0,1,2].map(i => Math.max(...points.map(p => p[i]*pier.size[i]/asset.size[i])));
    const cx=(lo[0]+hi[0])/2, cz=(lo[2]+hi[2])/2;
    const angle=pier.yaw*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    x += c*cx+s*cz; z += -s*cx+c*cz;
    w=hi[0]-lo[0]; d=hi[2]-lo[2]; top=y+hi[1];
  }
  const alongX = w >= d;
  return {x,z,yaw:pier.yaw+(alongX?90:0),span:Math.max(w,d),width:Math.min(w,d),top};
}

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
    if (remaining.length === 0) return true;
    if (Math.abs(tile.position[1]+tile.size[1]-level) > .02) {
      // Water queries return the first matching tile, including over lower water.
      if (remaining.some(p => area(clipFootprint(transform(p,frame,true),-w,w,-d,d)) > .00001)) return false;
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

type Sweep = Frame & {w:number; d:number; polygon:V3[]; bottom:number; top:number};
// Soil and sand define the bottom. Paved decks, suspended parapets and tunnel
// linings can have navigable water underneath their collision triangles.
const surveyedBed = (o:LayoutObject) => o.piece === "terrain-grid" &&
  (o.terrain?.surface === "sand" || o.terrain?.surface === "grass" || o.terrain?.surface === "dirt");

function blocksSweep(item:LayoutObject, sweep:Sweep) {
  const {bottom,top} = sweep;
  const overlaps = (p:V3, size:V3, low:number, high:number) =>
    low <= top && high >= bottom && area(clipFootprint(transform(sweep.polygon,{x:p[0],z:p[2],yaw:item.yaw},true),
      -size[0]/2,size[0]/2,-size[2]/2,size[2]/2)) > .00001;
  // Outriggers, masts and the upper decks of an existing mooring need clearance
  // even where its driving collider deliberately represents only the hull.
  if (isMooredMarinaBoat(item)) return overlaps(item.position,item.size,item.position[1],item.position[1]+item.size[1]);
  if (!item.solid || surveyedBed(item)) return false;
  if (!item.parts.length) {
    // Prefabs, road kits and terrain carry their collisions outside the parts
    // array. Catalog bounds include the offset from each mesh's native origin.
    const bounds=localBounds(item), [ox,oy,oz]=item.position;
    const objectFrame={x:ox,z:oz,yaw:item.yaw};
    const [[cx,,cz]]=transform([[(bounds.min[0]+bounds.max[0])/2,0,(bounds.min[2]+bounds.max[2])/2]],objectFrame);
    const size=bounds.max.map((v,i)=>v-bounds.min[i]) as V3;
    if (!overlaps([cx,oy,cz],size,oy+bounds.min[1],oy+bounds.max[1])) return false;

    const hits = (vertices:V3[], indices:number[], nominalSize:V3) => {
      const points=vertices.map(v=>v.map((n,i)=>n*item.size[i]/nominalSize[i]) as V3);
      const local=transform(transform(points,objectFrame),sweep,true);
      for(let i=0;i<indices.length;i+=3) {
        const face=[local[indices[i]],local[indices[i+1]],local[indices[i+2]]];
        const cut=clipFootprint(face,-sweep.w/2,sweep.w/2,-sweep.d/2,sweep.d/2);
        if (cut.some(p=>oy+p[1]>=bottom) && cut.some(p=>oy+p[1]<=top)) return true;
      }
      return false;
    };
    if (item.terrain) return hits(item.terrain.points,terrainIndices(item.terrain),[1,1,1]);
    if (item.model) {
      const m=item.model, asset=modelAsset(m.asset)!;
      return asset.colliders.some(mesh=>modelSolid(mesh.role,m) && hits(mesh.vertices,mesh.indices.flat(),asset.size));
    }
    if (item.road) {
      const road=item.road, asset=roadAsset(road.asset)!;
      return asset.colliders.some(mesh=>roleSolid(mesh.role,road) && hits(mesh.vertices,mesh.indices.flat(),asset.size));
    }
    // Modular map-kit pieces stream their fine surfaces separately.
    return true;
  }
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
  const {span,width,top:deck,...frame} = mooringPierFrame(pier);
  const endMargin = Math.max(1,length*.025), room = (span-length)/2-endMargin;
  if (room < 0) throw Error(model.label+" needs at least "+Math.ceil(length+2*endMargin)+" m of straight pier.");
  const reach = span/2 + length*1.5 + width/2 + beam + 2;
  const nearby = base.objects.filter(o => {
    // Imported meshes may have an offset origin. Authored box parts may also
    // extend outside their enclosing editor object.
    const b=localBounds(o);
    const radius=o.parts.length ? Math.hypot(o.size[0],o.size[2])*4 :
      Math.hypot(Math.max(-b.min[0],b.max[0]),Math.max(-b.min[2],b.max[2]));
    return Math.hypot(o.position[0]-frame.x,o.position[2]-frame.z) <= reach+radius;
  });
  const waters = nearby.filter(isWaterRegion), ground = landSurvey(nearby.filter(surveyedBed));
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
      const clearance={x,z,yaw:frame.yaw,w:beam,d:2*length,polygon:sweep,bottom:bottom-.3,top:bottom+model.size[1]};
      if (obstacles.some(o => blocksSweep(o,clearance))) continue;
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
