import { gradedStreet } from "./gradedStreet.ts";
import { palmSection, palmOptions } from "./streetSection.ts";
import { fitTurnPockets, intersectionMedians, pocketFactor, pocketTaper, type MedianOpening } from "./intersectionMedian.ts";
import { earlyPalmLeft, keepsPalmMedian } from "./palmAccess.ts";
import { westShift } from "./palmWest.ts";
import { avenueGrade, avenueLanes } from "../../world/palmAvenue.ts";
import west from "../../../../avenlab-server/src/world/palmWest.json" with { type:"json" };

const crosswalkClearance=6.4,westEnd=6490;

// The same raised bed passes the Thermal and 18th side roads all the
// way to the Saturn signal footing. Turn lanes narrow it only at the ends.
export function palmDividerBlock(streets=west.junctions) {
  const start=streets.find(j=>j.name==="16th")!,end=streets.find(j=>j.name==="Saturn")!;
  return {from:start.x+start.half+crosswalkClearance,to:Math.min(westEnd,end.x-end.half-crosswalkClearance)};
}

function openingsFor(streets:typeof west.junctions):MedianOpening[] {
  // Estimated from the long concrete separators by the car wash and
  // west of Saturn. Leave room for a planted bed before each eastbound bay.
  const crossings=streets.filter(j=>!keepsPalmMedian(j.name)).map(j=>({
    ...j,turnBay:!j.rightOnly && j.half>=7,earlyLeft:earlyPalmLeft(j.name),
    forwardReach:j.name==="13th"?76:j.name==="Saturn"?90:undefined,
    backwardReach:j.name==="13th"?99:undefined,
    taper:j.name==="13th" || j.name==="Saturn"?36:undefined,
  }));
  return [
    ...fitTurnPockets(crossings,palmSection,47,crosswalkClearance),
    // Inside lane departure for the beach crosses the opposite carriageway.
    {x:4301,half:29,pocket:0},
  ];
}
export const palmOpenings=openingsFor(west.junctions);
// Paint, steering and inspection use the fitted lengths. If a block is
// shortened, a requested bay may be clipped or omitted by the builder.
export const palmEarlyBays=palmOpenings.flatMap(j=>{
  if(!j.earlyLeft)return [];
  const {dir}=j.earlyLeft,reach=dir>0?j.forward:j.backward;
  if(!reach)return [];
  const {name}=west.junctions.find(site=>site.x===j.x)!;
  return [{name,x:j.x,dir,reach,taper:pocketTaper(j,reach,dir),half:j.half}];
}).sort((a,b)=>b.x-a.x);
export const palmPocket=(x:number,dir:number)=>pocketFactor(palmOpenings,x,dir);
export const turnCurb=.75; // Match the existing Saturn double-left separator.
const clearance=.26;
// Photo fit on the westbound 16th–13th run. These dimensions are
// estimates. At 16th the departure holds the north edge straight and
// only the south curb sweeps away from it. No eastbound left is added.
export const narrowCurb=.55;
function slim(x:number,openings:MedianOpening[]) {
  return openings.some(j=>(j.x===5358 || j.x===5937) && x>=j.x && x<=j.x+(j.backward??0));
}
export function departureFactor(x:number) {
  if(x>5937)return 0;
  const t=Math.max(0,Math.min(1,(x-5845)/45));
  return t*t*(3-2*t);
}
export function palmDivider(x:number,center:number,dir:number,openings=palmOpenings) {
  // Follow the crown. The westbound departure fans outward at Saturn,
  // independently of the eastbound left pocket and its straight return.
  const width=palmSection.median/2-clearance;
  // A through lane peels off toward the beach without adding a lane.
  if(x>=4327 && x<4381 && dir<0)
    return center+dir*(width-(width-.14)*Math.min(1,(4381-x)/13));
  const own=pocketFactor(openings,x,dir),opposite=pocketFactor(openings,x,-dir);
  // Hold the through lanes fixed while both edges curve around the pocket.
  if(dir>0 && departureFactor(x)>0)
    return center+width-(width*2-narrowCurb)*departureFactor(x);
  const other=palmSection.laneWidth+(slim(x,openings)?narrowCurb:turnCurb)-width;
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
  const stations:number[]=Array.from({length:46},(_,i)=>5845+i);
  for(const j of openings) for(const d of [-1,1]) {
    const reach=d>0?j.forward:j.backward;
    if(reach) for(let k=0;k<=pocketTaper(j,reach,d);k++)stations.push(j.x-d*(reach-k));
  }
  const beds=intersectionMedians({
    from:4216,to:westEnd,openings,stations,
    roundTip:x=>openings.some(j=>Math.abs(j.x-x)<=j.half+1 &&
      (j.taper || j.earlyLeft?.dir===Math.sign(j.x-x))),
    limits:x=>{const c=row(x).divider;return [palmDivider(x,c,-1,openings),palmDivider(x,c,1,openings)];},
    grade:(x,z)=>row(x).grade(z),
  });
  // A future driveway or inferred cross street must not cut this island.
  // Fail the bake instead of publishing a crossing through a confirmed curb.
  const {from,to}=palmDividerBlock(deck.junctions);
  if(!beds.some(b=>Math.abs(b[0][0]-from)<.001 && Math.abs(b.at(-1)![0]-to)<.001))
    throw Error("Palm needs one continuous median between 16th and Saturn");
  // Use the actual turn-lane edges east of Saturn. Leave the narrow paint
  // separation, signal opening and structural bridge parapets alone.
  beds.push(...intersectionMedians({ from:6526,to:6740,openings:[],
    limits:x=>{const {mn,ms}=avenueLanes(x);return [mn,ms];},grade:avenueGrade }));
  // The rendered surface and native tyre contact share this panel mask.
  // Keep the entire curve bare, including its wide end and the ramp divider.
  const hard=(x:number)=>departureFactor(x)>0 || x>=6526 || (x>=4327 && x<=4381) ||
    pocketFactor(openings,x,-1)>0 || pocketFactor(openings,x,1)>0;
  const concrete=beds.map(bed=>bed.slice(1).map((b,i)=>{
    const a=bed[i];
    return a[0]-bed[0][0]<3.5 || bed.at(-1)![0]-b[0]<3.5 ||
      hard(a[0]) || hard(b[0]) || Math.min(a[4]-a[2],b[4]-b[2])<2.35;
  }));
  return {beds,concrete};
}
