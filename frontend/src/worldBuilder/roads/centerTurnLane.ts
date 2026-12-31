import trace from "./palmGridTrace.json" with {type:"json"};
import {streetSection} from "./streetSection.ts";
import {ease} from "./exitApproach.ts";

// Stations increase east. Negative offsets are the westbound side.
// Storage starts at the stop bar (or edge of an uncontrolled opening).
// The two arms of a staggered signal need independent curb cuts.
export type TurnSite={
  name:string; x:number; z:number; signal:boolean;
  north:number; northHalf:number; southHalf:number;
  westbound:number; eastbound:number;
};
export type CenterLane={
  start:number; taper:number; end:number; width:number; terminalStorage:number;
  sites:TurnSite[];
};
export const coronadoLanes={forward:2,backward:2,center:true};
// Inbound Hollister stop bar measured east from the separator. Parking
// begins outside the last edge. Paint and signal targets share the dividers.
export const hollisterNorth={inside:.5,split:3.9,outside:7.3};
export function coronadoCenter():CenterLane {
  const lane=streetSection({lanes:coronadoLanes,left:"none",right:"none",bikes:true});
  // Matched TIGER/Line nodes. Side entrance offsets, pocket lengths and
  // the curved north access are local estimates from the aerial review.
  const site=(name:string,x:number,offset:number,half:number,westbound:number,eastbound:number,signal:boolean)=>{
    const node=trace.coronadoWest.find(p=>p[0]===x);
    if(!node)throw Error("Missing Coronado node at "+name);
    return {name,x,z:node[1],signal,north:x+offset,northHalf:half,southHalf:5.5,westbound,eastbound};
  };
  return {
    start:trace.saturn.at(-1)![0]+8.2,taper:52,end:trace.exitCoronadoSB.at(-1)![0]-10,
    width:lane.laneWidth,terminalStorage:57,
    sites:[site("Green Bay St",6977.22,-8.5,4.5,28,39,true),site("Nestor Way",7253.54,0,5.5,25,22,false)],
  };
}

// The pocket on the east side faces west. The far pocket belongs to
// opposing traffic. No lane divider continues through the crossing.
export function turnsAt(site:TurnSite) {
  const setback=site.signal?5.5:0;
  const west=Math.min(site.north-site.northHalf,site.x-site.southHalf)-setback;
  const east=Math.max(site.north+site.northHalf,site.x+site.southHalf)+setback;
  return {west,east,from:west-site.eastbound,to:east+site.westbound};
}

export function centerFactor(lane:CenterLane,s:number) {
  return s>lane.end?0:ease(lane.start,lane.start+lane.taper,s);
}

// The stop line, white bars and flush curb landings use the same stations.
export function terminalCrossing(lane:CenterLane) {
  const stop=lane.end-4.5;
  return {stop,from:stop+1,to:stop+4};
}

export function centerUse(lane:CenterLane,s:number) {
  if(s<lane.start || s>lane.end)return "none";
  const {stop}=terminalCrossing(lane);
  if(s>=stop)return "crossing";
  if(s>=stop-lane.terminalStorage)return "eastbound";
  for(const site of lane.sites) {
    const {west,east,from,to}=turnsAt(site);
    if(s<from || s>to)continue;
    if(s<=west)return "eastbound";
    if(s>=east)return "westbound";
    return "crossing";
  }
  return "shared";
}
