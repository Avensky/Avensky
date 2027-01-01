import type { NetworkTurn } from "./coronadoNetworkGeometry.ts";

export type RegisteredPassage = {
  from:number;
  to:number;
  fromStationM:number;
  toStationM:number;
};

type Step = {from:number;to:number;via:"junction";node:number} |
  {from:number;to:number;via:"registered-passage";fromStationM:number;toStationM:number};

// These are signed source references for route review. A through movement
// across the two overlapping records has internal stations on each edge.
// Inventing a shared endpoint would allow the adjoining ramp to turn there.
export function buildCoastalItineraries(turns:readonly NetworkTurn[], passage?:RegisteredPassage) {
  const outgoing=new Map<number,Step[]>();
  function add(step:Step) {
    const next=outgoing.get(step.from) ?? [];
    next.push(step);
    outgoing.set(step.from,next);
  }
  for(const t of turns)add({from:t.from,to:t.to,via:"junction",node:t.node});
  if(passage)add({from:passage.from,to:passage.to,via:"registered-passage",
    fromStationM:passage.fromStationM,toStationM:passage.toStationM});

  function route(start:number,end:number) {
    const queue=[start], previous=new Map<number,Step>();
    for(let i=0;i<queue.length;i++){
      const current=queue[i];
      if(current===end)break;
      for(const step of outgoing.get(current) ?? []){
        if(step.to===start || previous.has(step.to))continue;
        previous.set(step.to,step);
        queue.push(step.to);
      }
    }
    if(!previous.has(end))return null;
    const steps:Step[]=[];
    for(let ref=end;ref!==start;){
      const step=previous.get(ref)!;
      steps.push(step);
      ref=step.from;
    }
    steps.reverse();
    return {refs:[start,...steps.map(s=>s.to)],steps};
  }

  return {
    ninthToOrange:route(636005344,-636467997),
    ninthToBridgeLanding:route(636005344,195709847),
    bridgeLandingToNinth:route(-195709843,195354881),
  };
}
