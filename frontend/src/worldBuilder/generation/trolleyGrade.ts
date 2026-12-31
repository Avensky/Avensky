import { drivingCorridors } from "../../navigation/lanes/drivingLanes.ts";
import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import { distance } from "./linkCurves.ts";

// Reserve the full slab, including the shoulder beyond the marked lanes.
// Midpoint plus half a chord bounds the entire swept span, even on a bend.
export function trolleySurvey(objects:LayoutObject[]) {
  const streets=objects.flatMap(drivingCorridors).filter(r=>r.mode!=="trolley");
  function streetsAt(x:number,z:number,margin:number) {
    return streets.filter(({a,b,width,slabWidth})=>{
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz || 1)));
      return Math.hypot(x-a.x-t*dx,z-a.z-t*dz)<=Math.max(width,slabWidth??0)/2+margin;
    });
  }
  function fit(path:V3[]) {
    const n=path.length-1;
    const lengths=path.slice(1).map((p,i)=>distance(path[i],p));
    const y=path.map(p=>p[1]);
    for(let i=0;i<n;i++) {
      const [x,,z]=path[i],q=path[i+1];
      for(const {a,b} of streetsAt((x+q[0])/2,(z+q[2])/2,9+lengths[i]/2)) {
        // Leave a deeply buried alignment beneath an existing upper road.
        if(Math.max(y[i],y[i+1])+10<=Math.min(a.y,b.y)) continue;
        const deck=Math.max(a.y,b.y)+7;
        y[i]=Math.max(y[i],deck);
        y[i+1]=Math.max(y[i+1],deck);
      }
    }
    // Propagate the required height in both directions, reserving level
    // terminal chords and easing the next chord into the 6% grade limit.
    const rise=lengths.map((d,i)=>.06*d*Math.min(1,i/2,(n-1-i)/2));
    for(let i=1;i<=n;i++) y[i]=Math.max(y[i],y[i-1]-rise[i-1]);
    for(let i=n-1;i>=0;i--) y[i]=Math.max(y[i],y[i+1]-rise[i]);
    if(y[0]>path[0][1]+1e-7 || y[n]>path[n][1]+1e-7) return null;
    for(let i=1;i<n;i++) path[i][1]=y[i];
    return Math.max(...lengths.map((d,i)=>100*Math.abs(path[i+1][1]-path[i][1])/d));
  }
  return {fit,allowPier:(x:number,z:number)=>!streetsAt(x,z,7).length};
}
