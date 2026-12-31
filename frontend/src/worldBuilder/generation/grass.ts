import { parseLayout, type LayoutObject, type WorldLayout } from "../document/layoutDocument.ts";
import { colliderBox } from "./excavation.ts";
import { landSurvey } from "./landSurvey.ts";
import { isWaterRegion } from "./waterRegions.ts";

export const grassStyles = {
  lawn: {label:"Trimmed", height:.15, color:"#79a752"},
  meadow: {label:"Meadow", height:.42, color:"#91ac50"},
  summer: {label:"Dry grass", height:.6, color:"#d4b265"},
};
export const isGrass = (o:LayoutObject) => !o.solid && /^scenic-grass-(grid|floor)-(light|lush)$/.test(o.piece);
export type Tuft = { x:number; y:number; z:number; height:number; angle:number; shade:number };

export function addGrass(base:WorldLayout,center:[number,number],floor:number,width:number,
    style:keyof typeof grassStyles,lush:boolean) {
  const [x,z]=center, {label,height,color}=grassStyles[style];
  if (!Number.isFinite(width) || width<4 || width>64) throw Error("Choose a grass width of 4–64 m.");
  const grid = base.ground===false, ground = grid ? undefined : floor;
  const y = landSurvey(base.objects)(x,z,ground);
  if (y===undefined) throw Error("Place the grass on a terrain grid.");
  const ids = new Set(base.objects.map(o=>o.id));
  let index=1;
  while (ids.has("grass-"+index)) index++;
  const item = colliderBox("grass-"+index,"scenic-grass-"+(grid?"grid":"floor")+"-"+(lush?"lush":"light"),
    [x,ground??y,z],[width,height,width],color,0,false);
  item.name = label+" · "+index;
  const doc = parseLayout({...base,objects:[...base.objects,item]});
  const count = grassPatches(doc.objects).find(p=>p.item.id===item.id)?.tufts.length;
  if (!count) throw Error("No clear ground here. Move the brush away from pavement, buildings or water.");
  return {doc,count};
}

// The saved record is a moveable footprint. Rebuild from the current grids
// after a cut or an undo, without storing any individual blade or collider.
export function grassPatches(objects:LayoutObject[], totalPatches?: number) {
  const patches = objects.filter(isGrass);
  if (!patches.length) return [];
  const sample = landSurvey(objects);
  const masks = objects.filter(o=>!o.terrain && (o.solid || isWaterRegion(o))).map(o=>{
    const a=o.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    const [x,y,z]=o.position, [w,h,d]=o.size;
    const margin = o.parts.some(p=>p.rise) ? h*2 : 0;
    return {x,z,radius:Math.hypot(w,d)/2+1, covers(u:number,v:number,level:number) {
      return level<=y+h+margin+.1 && (isWaterRegion(o) || level>=y-margin-1) &&
        Math.abs(c*(u-x)-s*(v-z))<=w/2+.25 && Math.abs(s*(u-x)+c*(v-z))<=d/2+.25;
    }};
  });
  // Share a fixed budget across all patches, even for imported layouts.
  const budget = Math.min(3072,Math.floor(24576/Math.max(patches.length, totalPatches ?? 0)));
  return patches.map(item=>{
    const [cx,cy,cz]=item.position, [w,h,d]=item.size, radius=Math.hypot(w,d)/2;
    const nearby=masks.filter(m=>Math.hypot(cx-m.x,cz-m.z)<=radius+m.radius);
    const a=item.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    const count=Math.min(budget,Math.ceil(w*d*(item.piece.endsWith("lush")?5:1.6)));
    const floor=item.piece.includes("-floor-") ? cy : undefined;
    let seed=17;
    for (const char of item.id) seed=Math.imul(seed,31)+char.charCodeAt(0);
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const tufts:Tuft[]=[];
    for (let i=0;i<count;i++) {
      const u=random()-.5, v=random()-.5;
      // Consume the same sequence even when a new road masks one sample.
      const angle=random()*Math.PI*2, scale=.62+random()*.55, shade=.72+random()*.4;
      if (u*u+v*v>.25) continue;
      const x=cx+c*w*u+s*d*v, z=cz-s*w*u+c*d*v;
      const y=sample(x,z,floor);
      if (y===undefined || nearby.some(m=>m.covers(x,z,y))) continue;
      tufts.push({x,y,z,height:Math.min(1,h)*scale,angle,shade});
    }
    return {item,tufts};
  });
}
