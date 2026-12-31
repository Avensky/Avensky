import { create } from "zustand";
import type { LayoutObject } from "../document/layoutDocument.ts";
import { sites } from "../generation/cityParcels.ts";

// The prepared archive contains stored (uncompressed) GLBs. Read only their
// measured ranges, with no arbitrary archive entries, paths or external URIs.
const original = [
  [41,12650064,"00c5abb460f7b52528b1044c689837ba623bbdf3f46ce798380a0f2b5f1d0d80"],
  [12650144,21159572,"826ba7d2ff35fd4ea269f490bfa6e52a19136ccfca9d28622d73e32c929f66e8"],
  [33809760,15739232,"3f32f83bfd3fe3e9665dd3fe721dae684fcead329affd1eb4e84696f986de9c6"],
  [49549032,17051000,"24d8c8e96db768cdfb4e7b341a318883a2b75f21649760e6f69110a2858bf1f8"],
  [66600074,9133884,"8807661cf9ea8a500167185391d62d11685829ac76ccc45f4ef412b5cd9e9b39"],
] as const;
// The two revisions share Foundry, Mercantile and Arcade. Keep the legacy
// site indices so older project files still resolve to their original GLBs.
const streets = [
  [0,41,12650064,"00c5abb460f7b52528b1044c689837ba623bbdf3f46ce798380a0f2b5f1d0d80"],
  [2,12650149,15739232,"3f32f83bfd3fe3e9665dd3fe721dae684fcead329affd1eb4e84696f986de9c6"],
  [3,28389421,17051000,"24d8c8e96db768cdfb4e7b341a318883a2b75f21649760e6f69110a2858bf1f8"],
  [5,45440464,13866536,"7621954c3f3ac49865fa0d5f11b9c65061ebd2407dfdc40467fe59f36ca30ef7"],
  [6,59307043,8171800,"23d945ea83bb821a0b1e5912ad60d86e11751be81b9898112fa69d4897fb2eb1"],
  [7,67478890,5616260,"83f84aabb65635d0ad55f7d19e2451afca7783d5965e3c06a8685cfafdcc055e"],
  [8,73095197,4118340,"2a0d1fe53a7b8e0c2df7076b691d29c01e3789b37d0f8ba10057284754ba87ff"],
] as const;
type ParcelFiles=Partial<Record<number,Blob>>;
export const useParcelPack=create<{files:ParcelFiles|null;walls:boolean}>(()=>({files:null,walls:true}));

export async function parcelFiles(file:Blob) {
  const ranges=file.size===77214826?streets:file.size===75735022?
    original.map(([offset,length,hash],index)=>[index,offset,length,hash] as const):null;
  if(!ranges)throw Error("Choose the original Exchange-Streets.zip or Exchange-Parcels.zip.");
  const files:ParcelFiles={};
  for(const [index,start,length,hash] of ranges){
    const part=file.slice(start,start+length);
    const digest=await crypto.subtle.digest("SHA-256",await part.arrayBuffer());
    if(Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("")!==hash)
      throw Error(sites[index].name+" does not match the prepared ZIP.");
    files[index]=part;
  }
  return files;
}

// Use distance to the rotated footprint. Retain a nearby building through
// small camera movements and bound simultaneous full-detail meshes to two.
export function nearbyParcels(items:LayoutObject[],x:number,z:number,active:readonly string[],y?:number) {
  const scores=items.flatMap(o=>{
    const dx=x-o.position[0],dz=z-o.position[2],yaw=o.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
    const altitude=y===undefined?0:Math.max(0,o.position[1]-y,y-o.position[1]-o.size[1]);
    const d=Math.hypot(altitude,Math.max(0,Math.abs(dx*c-dz*s)-o.size[0]/2),Math.max(0,Math.abs(dx*s+dz*c)-o.size[2]/2));
    const score=d-(active.includes(o.id)?16:0);
    return score<90?[{id:o.id,score}]:[];
  });
  return scores.sort((a,b)=>a.score-b.score).slice(0,2).map(s=>s.id).sort();
}
