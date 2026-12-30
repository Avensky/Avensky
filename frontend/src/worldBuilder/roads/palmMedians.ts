import { intersectionMedians, pocketFactor } from "./intersectionMedian.ts";
import { westShift } from "./palmWest.ts";
import { avenueGrade, avenueLanes } from "../../world/palmAvenue.ts";
import west from "../../../../avenlab-server/src/world/palmWest.json" with { type:"json" };

export const palmOpenings=[
  ...west.junctions.map(({x,half})=>({x,half:half+6.4,pocket:half>=7?47:0})),
  // Inside lane departure for the beach crosses the opposite carriageway.
  {x:4301,half:29,pocket:0},
];
export function palmDivider(x:number,center:number,dir:number) {
  const f=pocketFactor(palmOpenings,x,dir);
  const turn=dir<0 && x>=4327 && x<4381 ? Math.max(f,Math.min(1,(4381-x)/13)):f;
  const width=3.04+(dir<0?westShift(x):0);
  return center+dir*(width-(width-.14)*turn);
}
export function buildPalmMedians() {
  function row(x:number) {
    const i=west.sections.findIndex(p=>p[0]>=x);
    if(i<1) throw Error("Median outside Palm");
    const a=west.sections[i-1],b=west.sections[i],t=(x-a[0])/(b[0]-a[0]);
    return a.map((v,k)=>v+(b[k]-v)*t);
  }
  const beds=intersectionMedians({
    from:4216,to:6490,openings:palmOpenings,
    limits:x=>{const c=row(x)[2];return [palmDivider(x,c,-1),palmDivider(x,c,1)];},
    grade:(x,z)=>{const [,y,c,,,,,fall]=row(x);return y-Math.abs(z-c)*fall;},
  });
  // Use the actual turn-lane edges east of Saturn. Leave the narrow paint
  // separation, signal opening and structural bridge parapets alone.
  beds.push(...intersectionMedians({ from:6526,to:6740,openings:[],
    limits:x=>{const {mn,ms}=avenueLanes(x);return [mn,ms];},grade:avenueGrade }));
  return {beds};
}
