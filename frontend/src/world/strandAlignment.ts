import type { BufferGeometry } from "three";
import strand from "../worldBuilder/roads/strandTrace.json" with {type:"json"};

// Existing TIGER/Line SR-75 trace in native metres, Orange to Palm. This
// selects candidate asphalt only. The streamed mesh supplies both edges,
// angle, grade and width. No resampling or ground generation at startup.
export function nearStrand(x:number,z:number,range=0) {
  const start=strand[0], end=strand[strand.length-1];
  return x>=start[0]-70-range && x<=end[0]+70+range &&
    z>=start[1]-range && z<=end[1]+range;
}

export function strandSlope(x:number,z:number,extra=0) {
  if (!nearStrand(x,z)) return null;
  let lo=0,hi=strand.length-1;
  while(hi-lo>1) {
    const mid=(lo+hi)>>1;
    if(strand[mid][1]<z)lo=mid;
    else hi=mid;
  }
  const a=strand[lo],b=strand[hi];
  const slope=(b[0]-a[0])/(b[1]-a[1]),offset=x-a[0]-slope*(z-a[1]);
  // The source follows one carriageway. Allow its lateral offset while
  // excluding parallel development and the Marina roads.
  const margin=(z>=14350?36:18)+extra;
  return offset*offset<=margin*margin*(1+slope*slope)?slope:null;
}

// The protected Cays interval in coronadoCorridor spans roughly 6.95–7.30
// km south of Orange. Preserve the crossing and its approaches on all decks.
export function strandCrossing(x:number,z:number) {
  return z>=9910 && z<=10260 && x>=2030 && x<=2570;
}

export function alongStrand(reference:number,east:boolean,slope:number) {
  return Math.abs((east?Math.atan2(1,slope):Math.atan(slope))-Math.atan(reference))<.5;
}

// The Palm cycle buffer narrows as the Strand begins to bend north.
export function strandTaper(x:number) {
  const t=Math.max(0,Math.min(1,(4164-x)/88));
  return t*t*(3-2*t);
}

// Tie the optional bay path to the actual last row of the paved branch.
// An evicted or absent branch cannot supply a landing to another scene.
export const rainbowEnd=new WeakMap<BufferGeometry,number[][]>();
