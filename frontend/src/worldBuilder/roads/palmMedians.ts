import { gradedStreet } from "./gradedStreet.ts";
import { palmSection, palmOptions } from "./streetSection.ts";
import { fitTurnPockets, intersectionMedians, pocketFactor, turnTaper, type MedianOpening } from "./intersectionMedian.ts";
import { westShift } from "./palmWest.ts";
import { avenueGrade, avenueLanes } from "../../world/palmAvenue.ts";
import west from "../../../../avenlab-server/src/world/palmWest.json" with { type:"json" };

function openingsFor(streets:typeof west.junctions):MedianOpening[] {
  return [
    ...fitTurnPockets(streets.map(j=>({...j,turnBay:j.half>=7})),palmSection,47,6.4),
    // Inside lane departure for the beach crosses the opposite carriageway.
    {x:4301,half:29,pocket:0},
  ];
}
export const palmOpenings=openingsFor(west.junctions);
export const palmPocket=(x:number,dir:number)=>pocketFactor(palmOpenings,x,dir);
export const turnCurb=.75; // Match the existing Saturn double-left separator.
const paint=.26;
export function palmDivider(x:number,center:number,dir:number,openings=palmOpenings) {
  const half=palmSection.median/2+(dir<0?westShift(x):0);
  const width=half-paint;
  // A through lane peels off toward the beach without adding a lane.
  if(x>=4327 && x<4381 && dir<0)
    return center+dir*(width-(width-.14)*Math.min(1,(4381-x)/13));
  const own=pocketFactor(openings,x,dir),opposite=pocketFactor(openings,x,-dir);
  // Hold the through lanes fixed while both edges curve around the pocket.
  const far=palmSection.median/2+(dir>0?westShift(x):0);
  const other=palmSection.laneWidth+paint+turnCurb-far;
  return center+dir*(width-palmSection.laneWidth*own+(other-width)*opposite);
}
export function palmGrade(deck:Pick<typeof west,"sections">=west) {
  return gradedStreet(deck.sections.map(([x,y,center,,,,,fall])=>({x,y,center,fall})),
    palmOptions,(x,dir)=>dir<0?westShift(x):0);
}
export function buildPalmMedians(deck:Pick<typeof west,"sections"|"junctions">=west) {
  // The just-built surface can differ from the previous JSON on disk.
  const {row}=palmGrade(deck);
  const openings=openingsFor(deck.junctions);
  const stations:number[]=[];
  for(const j of openings) for(const d of [-1,1]) {
    const reach=d>0?j.forward:j.backward;
    if(reach) for(let k=0;k<=turnTaper;k++)stations.push(j.x-d*(reach-k));
  }
  const beds=intersectionMedians({
    from:4216,to:6490,openings,stations,
    limits:x=>{const c=row(x).divider;return [palmDivider(x,c,-1,openings),palmDivider(x,c,1,openings)];},
    grade:(x,z)=>row(x).grade(z),
  });
  // Use the actual turn-lane edges east of Saturn. Leave the narrow paint
  // separation, signal opening and structural bridge parapets alone.
  beds.push(...intersectionMedians({ from:6526,to:6740,openings:[],
    limits:x=>{const {mn,ms}=avenueLanes(x);return [mn,ms];},grade:avenueGrade }));
  // The rendered surface and native tyre contact share this panel mask.
  // Keep the entire curve bare, including its wide end and the ramp divider.
  const hard=(x:number)=>x>=6526 || (x>=4327 && x<=4381) ||
    pocketFactor(openings,x,-1)>0 || pocketFactor(openings,x,1)>0;
  const concrete=beds.map(bed=>bed.slice(1).map((b,i)=>{
    const a=bed[i];
    return a[0]-bed[0][0]<3.5 || bed.at(-1)![0]-b[0]<3.5 ||
      hard(a[0]) || hard(b[0]) || Math.min(a[4]-a[2],b[4]-b[2])<2.35;
  }));
  return {beds,concrete};
}
