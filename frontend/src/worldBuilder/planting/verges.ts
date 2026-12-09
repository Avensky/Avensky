import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { plantingGround } from "../generation/coastalPlanting.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { plantModel, type PlantModel } from "./catalog.ts";

export type Specimen=Pick<LayoutObject,"position"|"yaw"|"size"|"id"> & {model:PlantModel};
const cover=["GrassBigDetail01","SpurgeGrasssDetail02","WormwoodFlowerDetail01","Garden121_1","Garden111_2"]
  .map(name=>plantModel("plant-"+name)!);
export const hasPlanting=(o:LayoutObject)=>o.piece==="plant-bed" || o.piece.startsWith("plant-") ||
  (o.piece.startsWith("section-street-") && roadProfile(o.piece)?.family==="street");

// Scatter is decoration owned by a road or a brush. No individual tuft enters
// the save, physics or route graph. Use the same samples after clipping edits.
export function specimens(objects:LayoutObject[],low=false,network=objects) {
  const result:Specimen[]=[];
  const beds=objects.filter(o=>{
    const model=plantModel(o.piece);
    if(model)result.push({id:o.id,position:o.position,yaw:o.yaw,size:o.size,model});
    return !model && hasPlanting(o);
  });
  if(!beds.length)return result;
  const field=plantingGround(network,true);
  // A raised traffic island is not the base terrain of a flat editor map.
  const surveyed=network.some(o=>(o.terrain?.surface==="grass" || o.terrain?.surface==="dirt") &&
    o.name!=="Planted central island" && o.name!=="Roundabout planted island");
  const budget=low?900:3600;
  for(const [index,o] of beds.entries()) {
    const limit=Math.floor((index+1)*budget/beds.length)-Math.floor(index*budget/beds.length);
    if(!limit)continue;
    const brush=o.piece==="plant-bed", [cx,cy,cz]=o.position,[width,height,length]=o.size;
    const y0=brush?cy:cy+height*.34/1.54;
    const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    let seed=57;
    for(const ch of o.id)seed=Math.imul(31,seed)+ch.charCodeAt(0);
    const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const count=Math.min(limit,Math.ceil(brush?width*length*1.36:length*7));
    for(let i=0;i<count;i++){
      const side=i%2===0?1:-1;
      const u=brush?(rand()-.5)*width:side*(width/2+3.7+rand()*3.9);
      const v=(rand()-.5)*(brush?length:Math.max(0,length-9));
      const x=cx+c*u+s*v,z=cz-s*u+c*v;
      const choice=rand(), yaw=rand()*360;
      const model=cover[choice<.46?0:choice<.76?1:choice<.91?2:choice<.965?3:4];
      const h=(.48+.84*rand())*(brush?Math.min(height,1.5):.48)*(choice>.91?1.54:1);
      const size=model.size.map(d=>d*h/model.size[1]) as V3;
      const r=Math.hypot(size[0],size[2])/2;
      if(brush && (Math.abs(u)+r>width/2 || Math.abs(v)+r>length/2))continue;
      const floor=surveyed?undefined:y0;
      const y=field.surface(x,z,floor);
      if(y===undefined || Math.abs(y-y0)>1.3 || field.blocked(x,y,z,r))continue;
      if([[r,0],[-r,0],[0,r],[0,-r]].some(([dx,dz])=>{
        const edge=field.surface(x+dx,z+dz,floor);
        return edge===undefined || Math.abs(edge-y)>.36*r;
      }))continue;
      result.push({id:o.id,position:[x,y-.045*h,z],yaw,size,model});
    }
  }
  return result;
}
