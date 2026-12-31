import bridges from "../../../../avenlab-server/src/assets/models/rail-runs.json" with {type:"json"};
import type {LayoutObject, V3} from "../document/layoutDocument.ts";
import {guardrail, GUARDRAIL_MODULE_METERS} from "../generation/harborPieces.ts";
import {modelAsset} from "../models/modelCatalog.ts";

import highways from "../../../../avenlab-server/src/assets/models/highway-rails.json" with {type:"json"};
import {kitAsset} from "../mapKit/catalog.ts";
const profiles:Record<string,{runs:number[][][]}>= {...bridges,...highways};

// Keep station counts identical to world/rails.rs. Editor dimensions are
// serialized as f32 on the server. Interpolate stations in double precision.
function split(o:LayoutObject) {
  const p=o.parts[0];
  return o.piece==="highway-guardrail" && o.destruction?.enabled!==false &&
    (o.parts.length===1 || Math.fround(o.size[0])>Math.fround(3.601)) &&
    p?.shape==="box" && p.solid!==false;
}

function spans(objects:LayoutObject[], visit:(o:LayoutObject,first:number,a:V3,b:V3,n:number)=>void){

  for(const o of objects){
    let index=0;
    const emit=(a:V3,b:V3)=>{
      const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.sqrt(dx*dx+dz*dz);
      if(length<.01)return;
      const n=Math.ceil(length/GUARDRAIL_MODULE_METERS);
      visit(o,index,a,b,n);
      index+=n;
    };
    if(split(o)){
      const [w,h,d]=o.size.map(Math.fround),rise=Math.fround(o.parts[0].rise??0)*h;
      if(o.parts.length===1 && !rise && d>w)emit([0,0,-d/2],[0,0,d/2]);
      else emit([-w/2,-rise/2,0],[w/2,rise/2,0]);
    } else {
      const asset=o.model?.asset??o.piece;
      if(!Object.hasOwn(profiles,asset) || o.model?.visible.walls===false)continue;
      const size=o.model?modelAsset(asset)?.size:kitAsset(asset)?.size;
      if(!size)continue;
      const scale=(p:number[])=>p.map((v,i)=>v*Math.fround(o.size[i])/Math.fround(size[i])) as V3;
      // Older Summit Crossing layouts already have editable shoulder panels.
      const skip=asset==="wb-bridgeset-bridge03" && o.id.endsWith("viaduct") &&
        objects.some(v=>v.id.startsWith(o.id.slice(0,-"viaduct".length)+"river-rail-")) ? 2 : 0;
      for(const run of profiles[asset].runs.slice(skip)){
        for(let i=1;i<run.length;i++)emit(scale(run[i-1]),scale(run[i]));
      }
    }
  }
}

export function railCount(objects:LayoutObject[]){
  let count=0;
  spans(objects,(_o,_first,_a,_b,n)=>count+=n);
  return count;
}

/** Count-only attribution keeps complete-source suppression rules without
 * constructing panels. Diagnostics can inspect an oversized source while the
 * unchanged railObjects admission cap still governs materialization. */
export function railCountsByOwner(objects:LayoutObject[]){
  const counts=new Map<string,number>();
  spans(objects,(o,_first,_a,_b,n)=>counts.set(o.id,(counts.get(o.id)??0)+n));
  return counts;
}

export function railParent(id:string){
  return id.startsWith("@") ? id.slice(1,id.lastIndexOf(":")) : id;
}

export function railObjects(objects:LayoutObject[]){
  const panels:LayoutObject[]=[];
  spans(objects,(o,first,a,b,n)=>{
    if(panels.length+n>4096)throw Error("Layout exceeds 4096 fitted guardrail panels");
    const yaw=o.yaw*Math.PI/180,s=Math.sin(yaw),c=Math.cos(yaw);
    const [dx,dy,dz]=b.map((v,i)=>(v-a[i])/n);
    for(let j=0;j<n;j++){
      const x=a[0]+dx*j,z=a[2]+dz*j;
      const panel=guardrail(`@${o.id}:${first+j}`,x,z,x+dx,z+dz,a[1]+dy*(j+.5),dy);
      const [u,y,v]=panel.position;
      panel.position=[o.position[0]+u*c+v*s,o.position[1]+y,o.position[2]+v*c-u*s];
      panel.yaw+=o.yaw;
      panel.solid=o.solid && (o.model?.collision.walls??true);
      if(o.destruction && (split(o)||!o.destruction.enabled))panel.destruction=o.destruction;
      panels.push(panel);
    }
  });
  return panels.length ? objects.filter(o=>!split(o)).concat(panels) : objects;
}

export function tileDamage(keys:string,repeat:boolean,x:number,z:number){
  if(!repeat || !keys)return keys;
  const prefix=`${x},${z}/`;
  // Existing unscoped damage keys are global, including legacy snapshots.
  return keys.split("|").flatMap(id=>id.startsWith(prefix) ? [id.slice(prefix.length)] :
    id.includes("/") ? [] : [id]).join("|");
}
