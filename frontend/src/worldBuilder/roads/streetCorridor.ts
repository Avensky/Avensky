import type { V3 } from "../document/layoutDocument.ts";
import { bayLaneProfiles } from "./bayLaneProfiles.ts";
import { generateBayRoad, type BayRoadInput } from "./bayRoadPieces.ts";

export type CorridorLeg = {
  name:string;
  profile:BayRoadInput["profile"];
  reverse?:boolean;
  // Input and output run in travel order, even on a reverse profile.
  // Select a through lane from the left, relative to the driver.
  lane:number;
  guide:V3[];
  // Optional road-grade controls as fractions of source length and metres up.
  grades?:[number,number][];
};
const span = (a:V3,b:V3) => Math.hypot(a[0]-b[0],a[2]-b[2]);

// Resample a connected itinerary once. Round actual bends across section
// boundaries, including very short source edges. Never smooth across a gap.
export function buildStreetCorridor(legs:CorridorLeg[]) {
  if (!legs.length) throw Error("Supply a street route.");
  const points:V3[]=[], distances:number[]=[];
  let length=0;
  const bounds=[0];
  const pins:[number,number][]=[];
  for (const {name,guide,grades} of legs) {
    if (guide.length<2 || guide.some(p=>p.length!==3 || !p.every(Number.isFinite))) throw Error("Check "+name+" coordinates.");
    const previous=points.at(-1);
    if (previous && (span(previous,guide[0])>.001 || Math.abs(previous[1]-guide[0][1])>.001))
      throw Error("Disconnected route at "+name);
    for (let i=previous?1:0;i<guide.length;i++) {
      if (i) {
        const d=span(guide[i-1],guide[i]);
        if (d<.01 || length+d>100000) throw Error("Check station spacing on "+name);
        length+=d;
      }
      points.push(guide[i]);
      distances.push(length);
    }
    if (grades) {
      const start=bounds.at(-1)!;
      if (grades[0]?.[0]!==0 || grades.at(-1)?.[0]!==1 ||
          Math.abs(grades[0][1]-guide[0][1])>.001 || Math.abs(grades.at(-1)![1]-guide.at(-1)![1])>.001)
        throw Error("Missing grade tie on "+name);
      grades.forEach(([fraction,y],i)=>{
        if (!Number.isFinite(fraction+y) || (i && fraction<=grades[i-1][0])) throw Error("Check grade order on "+name);
        if (i || !pins.length || pins.at(-1)![0]!==start) pins.push([i===grades.length-1?length:start+(length-start)*fraction,y]);
      });
    } else {
      const first=points.length-guide.length;
      for (let i=first+(pins.length?1:0);i<points.length;i++) pins.push([distances[i],points[i][1]]);
    }
    bounds.push(length);
  }
  function sample(s:number):V3 {
    let a=0,b=points.length-1;
    while (b-a>1) {
      const mid=(a+b)>>1;
      if (distances[mid]<s) a=mid; else b=mid;
    }
    const t=(s-distances[a])/(distances[b]-distances[a]);
    const p=points[a].map((v,j)=>v+t*(points[b][j]-v)) as V3;
    a=0; b=pins.length-1;
    while (b-a>1) {
      const mid=(a+b)>>1;
      if (pins[mid][0]<s) a=mid; else b=mid;
    }
    p[1]=pins[a][1]+(pins[b][1]-pins[a][1])*(s-pins[a][0])/(pins[b][0]-pins[a][0]);
    return p;
  }
  function smooth(s:number):V3 {
    const r=Math.min(25,s,length-s), p=sample(s);
    if (r<=0) return p;
    for (let i=1;i<=16;i++) {
      const a=sample(s-i*r/16), b=sample(s+i*r/16);
      for (let j=0;j<3;j++) p[j]+=a[j]+b[j];
    }
    return p.map(v=>v/33) as V3;
  }
  let maxGradePct=0, lengthM=0;
  const sections=legs.map(({name,profile,reverse=false,lane},i)=>{
    const shape=bayLaneProfiles[profile];
    const lanes=reverse?shape.backward:shape.forward, opposing=reverse?shape.forward:shape.backward;
    if (!Number.isInteger(lane) || lane<0 || lane>=lanes) throw Error("No travel lane on "+name);
    const width=bounds[i+1]-bounds[i], steps=Math.ceil(width/4);
    const guide=Array.from({length:steps+1},(_,k)=>smooth(k===steps?bounds[i+1]:bounds[i]+width*k/steps));
    const startM=lengthM;
    for (let j=1;j<guide.length;j++) {
      const d=span(guide[j],guide[j-1]);
      if (d<.01) throw Error("Road reverses on "+name);
      maxGradePct=Math.max(maxGradePct,100*Math.abs(guide[j][1]-guide[j-1][1])/d);
      lengthM+=d;
    }
    return {name,profile,reverse,lane,lanes,opposing,guide,startM,lengthM:lengthM-startM};
  });
  return {sections,lengthM,maxGradePct};
}

// Stream bounded pieces through the normal editor pavement, paint and
// directed-lane generator. Do not attach speculative collision to a room.
export function* corridorPavement({sections,centered}:ReturnType<typeof buildStreetCorridor> & {centered?:boolean}, fromM=0, toM=Infinity) {
  for (const [i,s] of sections.entries()) {
    const {profile,guide,reverse,lane}=s;
    const backward=bayLaneProfiles[profile].backward;
    const index=reverse?backward-1-lane:backward+lane;
    let station=s.startM;
    for (let start=0;start<guide.length-1;) {
      const end=Math.min(start+90,guide.length-1);
      const first=station;
      for (let j=start;j<end;j++) station+=span(guide[j],guide[j+1]);
      if (first>toM) return;
      if (station<fromM) {start=end;continue;}
      const before=guide[start-1]??sections[i-1]?.guide.at(-2);
      const after=guide[end+1]??sections[i+1]?.guide[1];
      const chunk=guide.slice(start,end+1);
      // Dash phase is measured in the profile direction.
      const startStation=reverse?s.startM+s.lengthM-(station-s.startM):first;
      const input:BayRoadInput={
        id:"corridor-"+i+"-"+start, profile, startStation,
        guide:reverse?chunk.reverse():chunk,
        follow:{index,before:reverse?after:before,after:reverse?before:after,centered},
      };
      const built=generateBayRoad(input);
      yield {input,built,travel:built.lanes[index].points,section:i};
      start=end;
    }
  }
}
