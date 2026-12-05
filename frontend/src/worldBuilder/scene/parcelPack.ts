import { create } from "zustand";
import type { LayoutObject } from "../document/layoutDocument.ts";
import { sites } from "../generation/cityParcels.ts";

// The prepared archive contains stored (uncompressed) GLBs. Read only their
// measured ranges, with no arbitrary archive entries, paths or external URIs.
const ranges = [
  [41,12650064,"00c5abb460f7b52528b1044c689837ba623bbdf3f46ce798380a0f2b5f1d0d80"],
  [12650144,21159572,"826ba7d2ff35fd4ea269f490bfa6e52a19136ccfca9d28622d73e32c929f66e8"],
  [33809760,15739232,"3f32f83bfd3fe3e9665dd3fe721dae684fcead329affd1eb4e84696f986de9c6"],
  [49549032,17051000,"24d8c8e96db768cdfb4e7b341a318883a2b75f21649760e6f69110a2858bf1f8"],
  [66600074,9133884,"8807661cf9ea8a500167185391d62d11685829ac76ccc45f4ef412b5cd9e9b39"],
] as const;
export const useParcelPack=create<{files:Blob[]|null;walls:boolean}>(()=>({files:null,walls:true}));

export async function parcelFiles(file:Blob) {
  if(file.size!==75735022)throw Error("Choose the original Exchange-Parcels.zip.");
  const files:Blob[]=[];
  for(const [start,length,hash] of ranges){
    const part=file.slice(start,start+length);
    const digest=await crypto.subtle.digest("SHA-256",await part.arrayBuffer());
    if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("")!==hash)
      throw Error(sites[files.length].name+" does not match the prepared ZIP.");
    files.push(part);
  }
  return files;
}

// Use distance to the rotated footprint. Retain a nearby building through
// small camera movements and bound simultaneous full-detail meshes to two.
export function nearbyParcels(items:LayoutObject[],x:number,z:number,active:readonly string[]) {
  const scores=items.flatMap(o=>{
    const dx=x-o.position[0],dz=z-o.position[2],yaw=o.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
    const d=Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-o.size[0]/2),Math.max(0,Math.abs(dx*s+dz*c)-o.size[2]/2));
    const score=d-(active.includes(o.id)?16:0);
    return score<90?[{id:o.id,score}]:[];
  });
  return scores.sort((a,b)=>a.score-b.score).slice(0,2).map(s=>s.id).sort();
}
