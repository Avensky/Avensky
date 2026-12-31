import { Matrix4 } from "three";
import type { LayoutObject } from "../document/layoutDocument.ts";
import { straight } from "./catalog.ts";

// Old excavation rails run along Z on level ground and along X on grades.
// Split only the visual so a saved segment retains its original picking ID.
export function fenceTransforms(o:LayoutObject) {
  const legacy=o.piece===straight && o.parts.length===1;
  const alongZ=legacy && !o.parts[0].rise && o.size[2]>o.size[0];
  const count=legacy ? Math.min(128,Math.ceil(o.size[alongZ ? 2 : 0]/3.6)) : 1;
  const rise=o.parts[0]?.rise ?? 0;
  return Array.from({length:count},(_,i)=>{
    const x=(i+.5)/count-.5;
    const m=new Matrix4().set(
      1/count,0,0,x,
      rise/count,legacy?o.parts[0].size[1]:1,0,rise*x,
      0,0,legacy?2/3:1,0,
      0,0,0,1);
    return alongZ ? m.premultiply(new Matrix4().makeRotationY(-Math.PI/2)) : m;
  });
}
