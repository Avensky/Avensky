import { BufferAttribute, type BufferGeometry } from "three";
import plan from "../../../avenlab-server/src/world/palmCrossing.json" with { type: "json" };
import { samplePalm } from "./palmAvenue.ts";

// Match the native, cell-aligned replacement exactly. Layer 1 and the
// elevated I-5 on-ramp at the east seam have separate ownership.
export function supersededPalm(x:number,y:number,z:number) {
  return (x>=6515.635 && x<6935.635 && z>=(x<6915.635 ? 14635.387 : 14645.387) &&
    z<(x<6535.635 ? 14685.387 : 14705.387)) ||
    (x>=6985.63 && x<=7015.64 && z>=14655.38 && z<=14667.15 && y>=10 && y<=11.1);
}

export function palmEarth(x:number,y:number,z:number) {
  if(x<6515.635 || x>7238 || z<14630 || z>14894 || (x>=6915.635 && z<14645.387)) return y;
  if(x<=6935.635) {
    const [,crest,,n,s]=samplePalm(plan.stations,x);
    if (z>=n-1.5 && z<=s+1.5) y=Math.min(y,crest-.38);
  }
  for(const rows of [plan.bike,plan.flyover,plan.low,plan.lowJoin]) {
    if(x<Math.fround(rows[0][0]) || x>rows[rows.length-1][0]) continue;
    const [,road,center,half]=samplePalm(rows,x);
    const reach=rows===plan.bike ? 1.5 : rows===plan.lowJoin ? 3.15 : half;
    if(Math.abs(z-center)<=reach+4) y=Math.min(y,road-.38);
    // The old ramp carried a high dirt embankment across the trail.
    // Follow the planted bank to the toe instead of clipping only a trench.
    if(rows===plan.bike && x<=7015.635 && z>=center && z<=Math.min(14712,14701+.25*(x-6935.635))) {
      const fall=Math.max(0,Math.min(1,(z-center-2.85)/15.15));
      y=Math.min(y,road-.38-(road-1.88)*fall);
    }
  }
  return y;
}

// Both the game scene and the QA cameras receive decoded copies of the
// same signed sectors. Filter indexed road/paint faces before deformation.
export function clearPalmFaces(geometry:BufferGeometry) {
  const index=geometry.getIndex(), p=geometry.getAttribute("position");
  if(!index) return;
  const keep:number[]=[];
  for(let i=0;i<index.count;i+=3) {
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    const x=(p.getX(a)+p.getX(b)+p.getX(c))/3;
    const y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
    const z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
    if(!supersededPalm(x,y,z)) keep.push(a,b,c);
  }
  if(keep.length!==index.count) geometry.setIndex(new BufferAttribute(new Uint32Array(keep),1));
}
