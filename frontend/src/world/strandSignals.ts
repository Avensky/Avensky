import { californiaApproach, cornerApproach, type CaliforniaApproach } from "../worldBuilder/roads/californiaApproach.ts";
import { rainbowBend, seventhBend, strandStops } from "../worldBuilder/roads/strandJunctions.ts";
import { forkApproach } from "../worldBuilder/roads/palmFork.ts";
import { westSection } from "./palmWestSurface.ts";
import { californiaSignals, type SignalParts } from "./californiaSignals.ts";
import type { avenueBrush } from "./palmAvenue.ts";

type Site=CaliforniaApproach["curb"];
type Stop=typeof strandStops[number];
const socket=([x,y,z]:number[]):Site=>[x,y,z];
// Fit far-side poles outside the curb rather than projecting an orthogonal
// box over another approach. Use the local tangent for every hanging head.
function farSide({junction,road,dir}:Stop):Site {
  if(junction==="7th") {
    if(road==="75")return socket(dir==="SB"?seventhBend.at(-23,-19.8):seventhBend.at(22,20.2));
    if(dir==="NB")return [4191.4,5.84,14555.5];
    return [4175.9,5.76,14599.6];
  }
  const [s,r]={NB:[12,14.3],SB:[-12,-13.5],EB:[-9,14.5],WB:[9,-13.5]}[dir];
  return socket(rainbowBend.at(s,r));
}

export function fitSignal(stop:Stop,curb:Site) {
  const {road,junction,dir,centers,lanes,heading:axis}=stop;
  const main=road==="75";
  const street=main?(junction==="7th"?"7th St":"Rainbow Dr"):"Palm Ave";
  // Shared through/turn lanes get circular heads. The two minor arms
  // receive separate service even where the skew makes them nearly parallel.
  const heading=main?(dir==="WB" || dir==="NB"?"west":"east"):
    (dir==="NB" || dir==="EB"?"north":"south");
  const plan=californiaApproach({street,heading,axis,curb,
    sharedThrough:main && junction==="7th" && dir==="NB",
    noLeftOrU:stop.forbidden.includes("left") && stop.forbidden.includes("u-turn"),
    lanes:centers.map((p,i)=>({
      center:socket(p),face:lanes[i]==="L"?"left":lanes[i]==="R"?"right":"through",
    }))});
  return {site:junction==="7th"?4183.635:3948.55,plan};
}

function forkSignals() {
  // The Delaware slip bypasses the three-leg signal, with no signal
  // in the island and no left turn from eastbound Palm into Delaware.
  const west=westSection(4267),east=westSection(4336);
  const {lanes}=forkApproach(westSection(4330));
  const axis=[-1,(west[2]-east[2])/(east[0]-west[0])];
  const x=west[0],z=west[3]-1;
  const offset=(i:number)=>(-axis[1]*(4330-x)-(lanes[i].center-z))/Math.hypot(...axis);
  const westbound=californiaApproach({heading:"west",axis,street:"Palm Ave",
    curb:[x,west[1]-.13,z],left:[offset(3),offset(2)],through:[offset(1),offset(0)],right:false});
  const eastbound=californiaApproach({heading:"east",axis:axis.map(n=>-n),street:"Palm Ave",
    curb:[east[0],east[1]-.19,east[4]+1],left:[],through:[-12.9,-5.8],right:false});
  return [westbound,eastbound].map(plan=>({site:4301,plan}));
}

// Old Palm narrows east of the crossing. Each side gets its own setbacks.
// The midpoint is a distinct two-phase signal site from SR-75 at 4183.635.
const palmSeventh=4183.65;
function palmCornerSignal({dir,road}:Stop) {
  const nw:Site=[4175.4,6.08,14637.9],sw:Site=[4175.4,6.08,14657.9];
  const ne:Site=[4191.9,6.08,14644.5],se:Site=[4191.9,6.08,14654.6];
  const [left,right]={EB:[ne,se],WB:[sw,nw],NB:[nw,ne],SB:[se,sw]}[dir];
  const heading=({EB:"east",WB:"west",NB:"north",SB:"south"} as const)[dir];
  const main=road==="Palm";
  return {site:palmSeventh,plan:cornerApproach(heading,main?"7th St":"Palm Ave",left,right,main)};
}

export function strandSignalPlans() {
  return [...strandStops.filter(s=>s.control==="signal")
    .map(s=>s.junction==="Palm7th"?palmCornerSignal(s):fitSignal(s,farSide(s))),...forkSignals()];
}

export function strandSignals(g:ReturnType<typeof avenueBrush>,hardware?:SignalParts) {
  for(const {site,plan} of strandSignalPlans())californiaSignals(g,site,plan,{twoPhase:site===palmSeventh,hardware});
}
