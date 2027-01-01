import { samplePalm } from "../../world/palmAvenue.ts";

export const guardEnd = 14460;

// Both the northbound shoulder slab and the concrete follow this curve.
// Use the two source tangents without pulling the guard into a traffic lane.
export function dividerLead(east: number[][], divider: number[][]) {
  const edge = east.map(([x,y,z])=>[z,x,y]);
  const start = edge.findIndex(row=>row[0]===guardEnd);
  const [[v,u,h],[w,m]] = divider;
  if(start<1 || v<=guardEnd) throw Error("Missing northbound divider approach");
  const [z,x] = edge[start], before = edge[start-1];
  const first = x-.35;
  const p=first+8*(x-before[1])/(z-before[0]), q=u-8*(m-u)/(w-v);
  const curve = Array.from({length:17},(_,i)=>{
    const t=i/16, s=1-t;
    const station=s**3*z+3*s*s*t*(z+8)+3*s*t*t*(v-8)+t**3*v;
    const center=s**3*first+3*s*s*t*p+3*s*t*t*q+t**3*u;
    return [station,center,t*t*(3-2*t)];
  });
  // Retain each northbound edge joint so the original grade is exact.
  const cuts = new Set(curve.map(row=>row[0]));
  for(const [station] of edge) if(station>z && station<v) cuts.add(station);
  const rise = h-samplePalm(edge,v)[2];
  return [...cuts].sort((a,b)=>a-b).map(station=>{
    const [,center,blend] = samplePalm(curve,station);
    const [,edgeX,edgeY] = samplePalm(edge,station);
    return {station,center,blend,grade:edgeY+rise*blend,edgeX,edgeY};
  });
}
