import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { airfieldScenery } from "./airfieldScenery.ts";
import { alpineLandscape } from "./alpineCircuit.ts";
import { building, downtownLots } from "./downtownBlocks.ts";
import { excavationRun } from "./excavationProfile.ts";
import { airportZ, ridgeX, ridgeZ } from "./regionalDrive.ts";

export type Area="city"|"port"|"ridge"|"block";
const bounds:Record<Exclude<Area,"block">,number[]>={city:[0,80,372,316],port:[0,airportZ,376,252],ridge:[ridgeX-120,ridgeZ+131,310,570]};

// Measure from the nearest edge so long districts do not pop out at their ends.
// A wider exit band keeps a driver turning at the boundary from reloading art.
export function detailInRange(area:Area,x:number,z:number,active:boolean,block?:V3) {
  const [cx,cz,w,d]=area==="block"?[block![0],block![2],100,60]:bounds[area];
  const range=area==="block"?200:235;
  return Math.hypot(Math.max(0,Math.abs(x-cx)-w),Math.max(0,Math.abs(z-cz)-d))<range+(active?100:0);
}

export function districtDetail(area:Exclude<Area,"block">,objects:LayoutObject[]) {
  if(area==="ridge"){
    if(!objects.some(o=>o.id==="ridge-bank-north")) return [];
    const {terrain}=alpineLandscape({seed:41,biome:"forest",levels:1,flicker:false,openForest:true});
    return terrain.scenery.filter(o=>o.position[0]<0 || Math.abs(o.position[2]+221)>28)
      .map(o=>({...o,position:[o.position[0]+ridgeX,o.position[1],o.position[2]+ridgeZ] as V3}));
  }
  const originals=area==="city"?downtownLots(41).map(building):airfieldScenery().flatMap(g=>g.items);
  const byId=new Map(originals.map(o=>[o.id,o]));
  return objects.flatMap(o=>{
    const src=byId.get(o.id);
    if(!src || o.piece!==src.piece || !["city-building","terminal-hall","hangar","office"].includes(o.piece)) return [];
    const parts=src.parts.filter(p=>p.solid===false);
    return parts.length?[{...o,parts,solid:false}]:[];
  });
}

// The remote floor retains its fitted miter and incline. Derive the paint
// in current slab coordinates so moving or resizing it also moves the lines.
export function paintedParts(item:LayoutObject) {
  if(item.piece!=="excavated-road" || item.parts.length!==1) return item.parts;
  const slab=item.parts[0], run=excavationRun(item);
  if(!run || run.width<8.9) return item.parts;
  const tilted=!!slab.rise, axis=tilted?0:2, span=item.size[axis], width=item.size[2-axis];
  const y=slab.position[1]+slab.size[1]/2+.018/item.size[1], h=.018/item.size[1];
  const length=Math.hypot(run.b[0]-run.a[0],run.b[2]-run.a[2]);
  return [slab,...[-4.3,-.12,.12,4.3].map(s=>{
    const edge=Math.abs(s)>1;
    const size:V3=[.12/width,h,(length+(edge ? .36 : .04))/span];
    const position:V3=[s/width,y,0];
    if(tilted){size.reverse();position.reverse();position[2]*=-1;}
    const rise=(run.b[1]-run.a[1])*size[axis]*span/length/item.size[1];
    if(tilted)position[1]-=slab.position[0]*rise/size[axis];
    return {shape:"box" as const,position,size,solid:false,color:edge?"#e3e3d9":"#e9b949",...(tilted?{rise}:{})};
  })];
}
