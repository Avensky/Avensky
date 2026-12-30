import { palmSection } from "./streetSection.ts";
import { fitTurnPockets, intersectionMedians, pocketFactor, turnTaper, type MedianOpening } from "./intersectionMedian.ts";
import { westShift } from "./palmWest.ts";
import { avenueGrade, avenueLanes } from "../../world/palmAvenue.ts";
import west from "../../../../avenlab-server/src/world/palmWest.json" with { type:"json" };

export const palmOpenings:MedianOpening[]=[
  ...fitTurnPockets(west.junctions.map(j=>({...j,turnBay:j.half>=7})),palmSection,47,6.4),
  // Inside lane departure for the beach crosses the opposite carriageway.
  {x:4301,half:29,pocket:0},
];
export const palmPocket=(x:number,dir:number)=>pocketFactor(palmOpenings,x,dir);
export const turnCurb=.75; // Match the existing Saturn double-left separator.
const paint=.26;
export function palmDivider(x:number,center:number,dir:number) {
  const half=palmSection.median/2+(dir<0?westShift(x):0);
  const width=half-paint;
  // A through lane peels off toward the beach without adding a lane.
  if(x>=4327 && x<4381 && dir<0)
    return center+dir*(width-(width-.14)*Math.min(1,(4381-x)/13));
  const own=palmPocket(x,dir),opposite=palmPocket(x,-dir);
  // Hold the through lanes fixed while both edges curve around the pocket.
  const far=palmSection.median/2+(dir>0?westShift(x):0);
  const other=palmSection.laneWidth+paint+turnCurb-far;
  return center+dir*(width-palmSection.laneWidth*own+(other-width)*opposite);
}
export function buildPalmMedians() {
  function row(x:number) {
    const i=west.sections.findIndex(p=>p[0]>=x);
    if(i<1) throw Error("Median outside Palm");
    const a=west.sections[i-1],b=west.sections[i],t=(x-a[0])/(b[0]-a[0]);
    return a.map((v,k)=>v+(b[k]-v)*t);
  }
  const stations:number[]=[];
  for(const j of palmOpenings) for(const d of [-1,1]) {
    const reach=d>0?j.forward:j.backward;
    if(reach) for(let k=0;k<=turnTaper;k++)stations.push(j.x-d*(reach-k));
  }
  const beds=intersectionMedians({
    from:4216,to:6490,openings:palmOpenings,stations,
    limits:x=>{const c=row(x)[2];return [palmDivider(x,c,-1),palmDivider(x,c,1)];},
    grade:(x,z)=>{const [,y,c,,,,,fall]=row(x);return y-Math.abs(z-c)*fall;},
  });
  // Use the actual turn-lane edges east of Saturn. Leave the narrow paint
  // separation, signal opening and structural bridge parapets alone.
  beds.push(...intersectionMedians({ from:6526,to:6740,openings:[],
    limits:x=>{const {mn,ms}=avenueLanes(x);return [mn,ms];},grade:avenueGrade }));
  // The rendered surface and native tyre contact share this panel mask.
  // Keep the entire curve bare, including its wide end and the ramp divider.
  const hard=(x:number)=>x>=6526 || (x>=4327 && x<=4381) ||
    palmPocket(x,-1)>0 || palmPocket(x,1)>0;
  const concrete=beds.map(bed=>bed.slice(1).map((b,i)=>{
    const a=bed[i];
    return a[0]-bed[0][0]<3.5 || bed.at(-1)![0]-b[0]<3.5 ||
      hard(a[0]) || hard(b[0]) || Math.min(a[4]-a[2],b[4]-b[2])<2.35;
  }));
  return {beds,concrete};
}
