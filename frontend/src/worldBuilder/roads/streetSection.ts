import { parkingDepth, type CurbMode } from "./curbParking.ts";

// Nominal design dimensions in world metres. Keep survey exceptions at the
// fitted station rather than changing the template for an entire district.
export const streetStandards = { walk: 2.15, rise: .13, radius: 14 * .3048, bike: 1.8, buffer: .55 } as const;
export type StreetLanes = 2 | 4 | 6 | 8;

export type StreetSide = -1 | 1;
export type SectionOptions = {lanes: StreetLanes; bikes: boolean; left: CurbMode; right: CurbMode};
export const palmOptions: SectionOptions = {lanes:6,bikes:true,left:"parallel",right:"none"};

// Use one section for the offline street builder, traffic sockets and the
// variable-width Palm deck. Offsets are positive distances from the crown.
export function streetSection({lanes,bikes,left,right}:SectionOptions) {
  if(![2,4,6,8].includes(lanes) || typeof bikes!=="boolean") throw Error("Choose 2, 4, 6 or 8 lanes and a bicycle setting.");
  const arterial=bikes && lanes>=6;
  const laneWidth=arterial?3.55:3.35;
  const median=arterial?6.6:lanes===2?.32:2.8;
  const edge=(index:number)=>median/2+laneWidth*index;
  const traffic=edge(lanes/2), buffer=bikes?streetStandards.buffer:0;
  const shoulder=bikes?buffer+streetStandards.bike+(arterial?1.3:.45):.45;
  const half=traffic+shoulder;
  const side=(mode:CurbMode)=>{
    const depth=parkingDepth(mode)+(arterial && mode==="parallel"?.3:0);
    return {mode,depth,curb:half+depth,outside:half+depth+streetStandards.walk};
  };
  const sides=[side(left),side(right)];
  return {lanes,laneWidth,median,edge,traffic,shoulder,half,buffer,
    bikeInside:traffic+buffer,bikeOutside:half-.42,
    width:sides[0].outside+sides[1].outside,side:(sign:StreetSide)=>sides[sign===-1?0:1]};
}
export const palmSection=streetSection(palmOptions);
