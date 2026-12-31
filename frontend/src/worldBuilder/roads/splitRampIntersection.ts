import {coronadoNorthExit} from "./exitApproach.ts";
import {streetCorner} from "./curbReturn.ts";
import trace from "./palmGridTrace.json" with {type:"json"};

// Local coordinates: look across the avenue toward the freeway, positive
// lateral offsets to the left. Anchor to the surveyed off-ramp, then solve
// the entrance and the opposing road independently of the avenue centre.
type Layout={
  exitCenter:number; exitLanes:number; entranceLanes:number;
  approachLanes:number; receivingLanes:number; offset:number;
  separator:number; shoulder:number; laneWidth:number;
};
export function splitRampIntersection(spec:Layout){
  const {exitCenter,exitLanes,entranceLanes,approachLanes,receivingLanes,offset,
    separator,shoulder,laneWidth}=spec;
  if(![exitCenter,offset,separator,shoulder,laneWidth].every(Number.isFinite)||
    ![exitLanes,entranceLanes,approachLanes,receivingLanes].every(n=>Number.isInteger(n)&&n>=1&&n<=4)||
    separator<.8||shoulder<.2||laneWidth<3||laneWidth>4.5)
    throw Error("Check the lane counts, island and shoulders at the split ramp.");
  const centers=(start:number,count:number)=>Array.from({length:count},(_,i)=>start+(i+.5)*laneWidth);
  function arm(center:number,count:number){
    const half=count*laneWidth/2+shoulder;
    return {center,half,min:center-half,max:center+half,lanes:centers(center-count*laneWidth/2,count)};
  }
  const exit=arm(exitCenter,exitLanes);
  const entrance=arm(exit.min-separator-shoulder-entranceLanes*laneWidth/2,entranceLanes);
  const island=(exit.min+entrance.max)/2,doubles=island+offset;
  const approachWidth=approachLanes*laneWidth+shoulder,receivingWidth=receivingLanes*laneWidth+shoulder;
  function zebra(a:number,b:number) {
    const n=Math.max(1,Math.round((b-a)/1.14));
    return Array.from({length:n},(_,i)=>a+(b-a)*(i+.5)/n);
  }
  return {entrance,exit,doubles,island,separator,shoulder,laneWidth,approachWidth,receivingWidth,
    approaching:centers(doubles-approachLanes*laneWidth,approachLanes),
    receiving:centers(doubles,receivingLanes),
    rampCrossing:zebra(entrance.min,exit.max),
    streetCrossing:zebra(doubles-approachWidth,doubles+receivingWidth)};
}

// The two lanes going onto I-5 and both exit queues are visible from
// Outer Road. Widths, offset and the street flare are photo estimates.
export const outerJunction=splitRampIntersection({
  exitCenter:trace.exitCoronadoNB.at(-1)![0],exitLanes:coronadoNorthExit.turns.length,
  entranceLanes:2,approachLanes:2,receivingLanes:1,offset:1.075,
  separator:1.75,shoulder:.75,laneWidth:coronadoNorthExit.laneWidth,
});

// Leave the entrance curb to its curved slip lane. The three remaining
// corners follow the actual lane counts and the opposing road's offset.
export function splitRampCorners(layout:ReturnType<typeof splitRampIntersection>,streetRadius:number,exitRadius:number){
  return {
    west:streetCorner(layout.doubles-layout.approachWidth,-1,-1,streetRadius),
    east:streetCorner(layout.doubles+layout.receivingWidth,1,-1,streetRadius),
    off:streetCorner(layout.exit.max,1,1,exitRadius)
  };
}
export const outerCorners=splitRampCorners(outerJunction,10.35,9.6);
