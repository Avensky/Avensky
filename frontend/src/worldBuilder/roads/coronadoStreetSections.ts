import { generateBayRoad, type BayRoadInput } from "./bayRoadPieces.ts";
import { makeGradeGuides, type buildSurveyRoad } from "./coronadoStreetNetwork.ts";
import type { V3 } from "../document/layoutDocument.ts";

type Road = ReturnType<typeof buildSurveyRoad>;
type Profile = "localStreet" | "avenue" | "urbanCarriageway" | "oneWayArterial";
export type ReviewedSection = {tlid:number; profile:Profile; direction:1|-1; source:string};
const profiles=new Set<string>(["localStreet","avenue","urbanCarriageway","oneWayArterial"]);
const separation=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[2]-b[2]);

// The section must apply for the entire source edge. A pocket count at one
// stop line or an area-wide default cannot supply this input.
export function buildReviewedSections(roads:Road[], sections:ReviewedSection[], navd88AtZero:number) {
  const indexed=new Map(roads.map(r=>[r.tlid,r])), seen=new Set<number>();
  type Piece = {section:ReviewedSection; piece:number; road:Road; guide:V3[]; start:string; end:string; station:number};
  const jobs:Piece[]=[], objects=[], lanes=[], receipts=[];
  for (const section of sections) {
    const road=indexed.get(section.tlid);
    if(!road || seen.has(section.tlid) || !profiles.has(section.profile) ||
        ![1,-1].includes(section.direction) || typeof section.source!=="string" || !section.source.trim())
      throw Error("A reviewed section needs a unique source edge, a supported profile, travel direction and a survey reference");
    seen.add(section.tlid);
    const pieces=makeGradeGuides([road],navd88AtZero);
    for(const [piece,part] of pieces.entries()) {
      const raw=part.guide as V3[];
      if(section.direction===-1)raw.reverse();
      const guide=[raw[0]];
      // Preserve the final shared junction, suppressing sub-centimetre source
      // and grade breaks that would collapse triangles in the normal builder.
      for(const p of raw.slice(1,-1))if(separation(p,guide.at(-1)!)>=.02)guide.push(p);
      const end=raw.at(-1)!;
      while(guide.length>1 && separation(end,guide.at(-1)!)<.02)guide.pop();
      if(separation(end,guide.at(-1)!)<.01)continue;
      guide.push(end);
      const key=(s:number)=>s===0?"node-"+road.from : s===road.lengthM?"node-"+road.to : road.tlid+"@"+s;
      const forward=section.direction===1;
      jobs.push({section,piece,road,guide,start:key(forward?part.start:part.end),end:key(forward?part.end:part.start),
        station:forward?part.start:road.lengthM-part.end});
    }
    receipts.push({...section, spans:pieces.map(p=>[p.start,p.end])});
  }
  // Share a transverse frame only between unambiguous continuations of the
  // same approved street section. Nearby unrelated arms and grade holds keep
  // separate endpoints. The same seam carries the lane paint's dash phase.
  const starting=new Map<string,Piece[]>();
  for(const job of jobs) {
    const group=starting.get(job.start) ?? [];
    group.push(job);starting.set(job.start,group);
  }
  const proposed=new Map<Piece,Piece[]>(), previous=new Map<Piece,Piece>(), next=new Map<Piece,Piece>();
  for(const job of jobs) {
    const end=job.guide.at(-1)!, before=job.guide.at(-2)!;
    const continuations=(starting.get(job.end) ?? []).filter(b=>{
      if(b===job || !job.road.name || b.road.name!==job.road.name || b.section.profile!==job.section.profile)return false;
      const [head,after]=b.guide;
      if(separation(end,head)>.001 || Math.abs(end[1]-head[1])>.001)return false;
      const dot=(end[0]-before[0])*(after[0]-head[0])+(end[2]-before[2])*(after[2]-head[2]);
      return dot>=Math.cos(Math.PI/6)*separation(end,before)*separation(head,after);
    });
    if(continuations.length!==1)continue;
    const out=continuations[0], arrivals=proposed.get(out) ?? [];
    arrivals.push(job);proposed.set(out,arrivals);
  }
  for(const [b,arrivals] of proposed)if(arrivals.length===1){previous.set(b,arrivals[0]);next.set(arrivals[0],b);}
  const done=new Set<Piece>();
  for(const root of [...jobs.filter(p=>!previous.has(p)),...jobs]) {
    let job:Piece|undefined=root,station=root.station;
    while(job && !done.has(job)) {
      done.add(job);
      const {guide,section,piece}=job;
      for(let first=0; first<guide.length-1; first+=90) {
        const last=Math.min(guide.length-1,first+90);
        const input:BayRoadInput={id:`survey-${section.tlid}-${piece}-${first}`,profile:section.profile,
          guide:guide.slice(first,last+1),startStation:station,follow:{index:0,centered:true,
            before:guide[first-1] ?? previous.get(job)?.guide.at(-2),after:guide[last+1] ?? next.get(job)?.guide[1]}};
        const built=generateBayRoad(input);
        objects.push(...built.objects);lanes.push(...built.lanes);
        station=built.endStation;
      }
      job=next.get(job);
    }
  }
  return {objects,lanes,receipts,navd88AtZero};
}
