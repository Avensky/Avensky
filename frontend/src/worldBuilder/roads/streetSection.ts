import { parkingDepth, type CurbMode } from "./curbParking.ts";

// Nominal design dimensions in world metres. Keep survey exceptions at the
// fitted station rather than changing the template for an entire district.
export const streetStandards = { walk: 2.15, rise: .13, radius: 14 * .3048, bike: 1.8, buffer: .55 } as const;
export type DirectedLanes = {forward:number; backward:number};
export type StreetLanes = 2 | 4 | 6 | 8 | DirectedLanes;

// Along the block, forward is local +Z. Old recipes store a balanced total.
export function streetFlow(lanes:StreetLanes):DirectedLanes {
  if(typeof lanes==="number" && [2,4,6,8].includes(lanes))return {forward:lanes/2,backward:lanes/2};
  if(lanes && typeof lanes==="object" && !Array.isArray(lanes)) {
    const {forward,backward}=lanes;
    if([forward,backward].every(n=>Number.isInteger(n) && n>=0 && n<=4) && forward+backward>0)
      return {forward,backward};
  }
  throw Error("Choose 0–4 lanes per direction with at least one travel lane.");
}

export function streetLaneKey(lanes:StreetLanes, reverse=false) {
  const {forward,backward}=streetFlow(lanes);
  if(forward===backward)return String(2*forward);
  return reverse?backward+"x"+forward:forward+"x"+backward;
}

export type StreetSide = -1 | 1;
export type SectionOptions = {lanes: StreetLanes; bikes: boolean; left: CurbMode; right: CurbMode};
export const palmOptions: SectionOptions = {lanes:6,bikes:true,left:"parallel",right:"none"};

// Use one section for the offline street builder, traffic sockets and the
// variable-width Palm deck. Offsets are positive distances from the crown.
export function streetSection({lanes:input,bikes,left,right}:SectionOptions) {
  const {forward,backward}=streetFlow(input), lanes=forward+backward;
  if(typeof bikes!=="boolean") throw Error("Choose a bicycle setting.");
  const arterial=bikes && lanes>=6;
  const laneWidth=arterial?3.55:3.35;
  const median=!forward||!backward?0:arterial?6.6:lanes===2?.32:2.8;
  const edge=(index:number)=>median/2+laneWidth*index;
  const traffic=edge(lanes/2), buffer=bikes?streetStandards.buffer:0;
  const shoulder=bikes?buffer+streetStandards.bike+(arterial?1.3:.45):.45;
  const half=traffic+shoulder;
  const side=(mode:CurbMode)=>{
    const depth=parkingDepth(mode)+(arterial && mode==="parallel"?.3:0);
    return {mode,depth,curb:half+depth,outside:half+depth+streetStandards.walk};
  };
  const sides=[side(left),side(right)];
  return {lanes,forward,backward,laneWidth,median,edge,traffic,shoulder,half,buffer,
    bikeInside:traffic+buffer,bikeOutside:half-.42,
    width:sides[0].outside+sides[1].outside,side:(sign:StreetSide)=>sides[sign===-1?0:1]};
}
export const palmSection=streetSection(palmOptions);

// Westbound, in decreasing X. The right lane at Ninth drops into a stop.
// Beyond the loading zone, ease both through lanes one lane toward the
// curb to release a left lane beside the median. Share the fitted taper
// with headless drives without importing the renderer or its dependencies.
export const palmNinth={crossing:4548, merge:4526, shift:4468, full:4390} as const;
export function palmThrough([x,,c,north]:number[]) {
  const {crossing,shift,full}=palmNinth;
  const t=x>crossing?0:Math.max(0,Math.min(1,(x-full)/(shift-full)));
  const offset=palmSection.laneWidth*t*t*(3-2*t);
  const outer=x<full?north+palmSection.shoulder:c-palmSection.traffic+offset;
  const through=c-palmSection.edge(2)+offset, split=c-palmSection.edge(1)+offset;
  return {outer,through,split};
}
