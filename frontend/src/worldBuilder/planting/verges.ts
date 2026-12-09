import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { plantingGround } from "../generation/coastalPlanting.ts";
import { roadProfile } from "../roads/roadProfiles.ts";
import { plantModel, type PlantModel } from "./catalog.ts";

export type Specimen=Pick<LayoutObject,"position"|"yaw"|"size"|"id"> & {model:PlantModel};
const cover=["GrassBigDetail01","SpurgeGrasssDetail02","WormwoodFlowerDetail01","Garden121_1","Gardenp12_1"]
  .map(name=>plantModel("plant-"+name)!)
  .filter(model=>model.group!=="Hedges");
export const isPlantBrush=(o:LayoutObject)=>o.piece==="plant-bed" || o.piece==="plant-hedge-row";
export const hasPlanting=(o:LayoutObject)=>o.piece==="circle-garden-cove" || o.piece.startsWith("plant-") ||
  (o.piece.startsWith("section-street-") && roadProfile(o.piece)?.family==="street");

// Scatter is decoration owned by a road or a brush. No individual tuft enters
// the save, physics or route graph. Use the same samples after clipping edits.
export function specimens(objects:LayoutObject[],low=false,network=objects) {
  const result:Specimen[]=[];
  // Tile a single saved footprint along its local length. The ends meet
  // the footprint exactly and the small overlap hides cutout edges.
  const beds=objects.filter(o=>{
    if(o.piece==="circle-garden-cove"){
      // Follow the raised island's own frame, including saved rotations.
      // Feather the outer edge and leave the center clear for the sculpture.
      const flowers=["blindnessFlowersDetail01","SwampGrass02","ChamomileFlowersDetail02",
        "Garden121_1","Gardenp13_1","Gardenp06_1","Gardenp12_1"];
      const yaw=o.yaw*Math.PI/180;
      for(let i=0;i<(low?100:240);i++){
        const angle=2.39996*i, r=Math.sqrt(.078+.615*((i*73)%241)/241);
        const dx=.5*r*o.size[0]*Math.cos(angle),dz=.5*r*o.size[2]*Math.sin(angle);
        const k=Math.floor((angle%(Math.PI*2))*3+r*7)%4;
        const model=plantModel("plant-"+flowers[i%13===0?4+i%3:k])!;
        const h=(.46+.34*(1+Math.sin(i*419)))*(1.25-.64*r);
        const size=model.size.map(n=>n*h/model.size[1]) as V3;
        result.push({id:o.id,model,size,yaw:i*137.5+o.yaw,position:[
          o.position[0]+dx*Math.cos(yaw)+dz*Math.sin(yaw),o.position[1]+.012,
          o.position[2]+dz*Math.cos(yaw)-dx*Math.sin(yaw)]});
      }
      return false;
    }
    if(o.piece==="plant-hedge-row"){
      const model=plantModel("plant-Garden111_2")!;
      const [w,h,l]=o.size, a=o.yaw*Math.PI/180;
      const count=Math.min(low?96:240,Math.max(1,Math.ceil(l/(model.size[2]*h/model.size[1]))));
      const depth=l/(1+.88*(count-1));
      for(let i=0;i<count;i++){
        const t=(i-(count-1)/2)*depth*.88;
        result.push({id:o.id,model,yaw:o.yaw,size:[w,h,depth],
          position:[o.position[0]+Math.sin(a)*t,o.position[1],o.position[2]+Math.cos(a)*t]});
      }
      return false;
    }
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
