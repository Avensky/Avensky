import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { landSurvey } from "./landSurvey.ts";

type Box = {p:V3; size:V3};
type Bounds = {x0:number; x1:number; z0:number; z1:number};
function footprint(x:number,z:number,w:number,d:number,yaw:number): Bounds {
  const a=yaw*Math.PI/180, c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
  const dx=(w*c+d*s)/2, dz=(w*s+d*c)/2;
  return {x0:x-dx,x1:x+dx,z0:z-dz,z1:z+dz};
}

function obstructions(objects: LayoutObject[]) {
  const bounds: Bounds[]=[];
  for (const o of objects) {
    if (!o.solid || o.id.startsWith("landform-") && !/portal|overburden/i.test(o.name)
      || /^(?:new-ground|outer-ground)-/.test(o.id)) continue;
    const [x,,z]=o.position, [w,,d]=o.size;
    if (o.terrain || o.model || o.road) bounds.push(footprint(x,z,w,d,o.yaw));
    else {
      const a=o.yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
      for (const p of o.parts.filter(p=>p.solid!==false)) {
        const px=p.position[0]*w, pz=p.position[2]*d;
        bounds.push(footprint(x+px*c+pz*s,z-px*s+pz*c,p.size[0]*w,p.size[2]*d,o.yaw));
      }
    }
  }
  return (x:number,z:number)=> bounds.some(b=>x>b.x0-1.35 && x<b.x1+1.35 && z>b.z0-1.35 && z<b.z1+1.35);
}

function packedSupports(boxes: Box[]): LayoutObject[] {
  const bins:{boxes:Box[]; x0:number;x1:number;z0:number;z1:number}[]=[];
  for(const box of boxes) {
    const [x,,z]=box.p,[w,,d]=box.size,b=footprint(x,z,w,d,0);
    // Pack nearby piers spatially to keep their full bounds inside a streaming
    // sector, including their caps. Each remains a separate physical box.
    const choices=bins.map(bin=>{
      const x0=Math.min(bin.x0,b.x0),x1=Math.max(bin.x1,b.x1),z0=Math.min(bin.z0,b.z0),z1=Math.max(bin.z1,b.z1);
      return {bin,x0,x1,z0,z1,area:(x1-x0)*(z1-z0)};
    }).filter(p=>p.x1-p.x0<=510 && p.z1-p.z0<=510).sort((a,b)=>a.area-b.area);
    const hit=choices[0];
    if (hit) {
      Object.assign(hit.bin,{x0:hit.x0,x1:hit.x1,z0:hit.z0,z1:hit.z1});
      hit.bin.boxes.push(box);
    } else bins.push({...b,boxes:[box]});
  }
  return bins.map(({boxes,x0,x1,z0,z1},i)=>{
    const y0=Math.min(...boxes.map(b=>b.p[1]-b.size[1]/2)),y1=Math.max(...boxes.map(b=>b.p[1]+b.size[1]/2));
    const position:V3=[(x0+x1)/2,y0,(z0+z1)/2],size:V3=[x1-x0,y1-y0,z1-z0];
    return {id:"inner-viaduct-piers-"+i,name:"Municipal Viaduct · concrete piers",piece:"bridge-support",
      position,size,solid:true,locked:false,yaw:0,color:"#8c9294",
      parts:boxes.map(b=>({shape:"box",solid:true,position:b.p.map((n,k)=>(n-position[k])/size[k]) as V3,
        size:b.size.map((n,k)=>n/size[k]) as V3}))};
  });
}

/** Place piers away from surface lanes, sidewalks, buildings and gateway structures.
 * At Downtown the asphalt already occupies the deck centerline; a verge column
 * carries a cantilever instead. A missed foundation becomes a longer clear span. */
export function viaductPiers(objects: LayoutObject[],roads: {id:string;points:V3[]}[]) {
  const blocked=obstructions(objects);
  const height=landSurvey(objects.filter(o=>/^(?:landform|new-ground|outer-ground)-/.test(o.id)));
  const boxes:Box[]=[];
  for (const {id,points} of roads) {
    let station=0, next=43;
    for(let i=1;i<points.length;i++) {
      const p=points[i-1],q=points[i],dx=q[0]-p[0],dz=q[2]-p[2],length=Math.hypot(dx,dz);
      while(next<station+length) {
        const t=(next-station)/length, cx=p[0]+dx*t, cz=p[2]+dz*t, top=p[1]+(q[1]-p[1])*t-.9;
        const urban=id.endsWith("chord") && cx>-520 && cx<475;
        const offsets=urban?[12,-12,15,-15]:[0,3.5,-3.5];
        let placed=false;
        for(const offset of offsets) {
          const x=cx+dz/length*offset, z=cz-dx/length*offset;
          const floor=height(x,z,-1.2)!-.25;
          if (top-floor<3 || blocked(x,z)) continue;
          const h=top-floor;
          boxes.push({p:[x,floor+h/2,z],size:[2.4,h,2.4]});
          // Cap reaches the deck center under a cantilever. Keep its tallest
          // point below the banked wheel surface, even at the inner shoulder.
          boxes.push({p:[(x+cx)/2,top-.65,(z+cz)/2],
            size:[Math.abs(cx-x)+5.5,1.3,Math.abs(cz-z)+5.5]});
          placed=true;
          break;
        }
        next+=placed?88:9;
      }
      station+=length;
    }
  }
  return packedSupports(boxes);
}
