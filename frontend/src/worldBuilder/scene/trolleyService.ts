import type {LayoutObject,V3} from "../document/layoutDocument.ts";
import {lengthXZ,lerp,projectAlong,trackRuns,offsetTrack,pairedTrack,trackOffset} from "../generation/railCrossings.ts";

const clamp=(v:number)=>Math.max(0,Math.min(1,v));
// The 26.45 m articulated car extends 14.56 m behind the hinge.
const speed=4, dwell=8;
export const carPitch=27.3;
export const hingeOffset=(14.56-11.89)/2;
export const trainHalfLength=carPitch+(14.56+11.89)/2;
export function runningTracks(items:LayoutObject[]){
  const runs=trackRuns(items);
  return runs.length&&runs.every(s=>pairedTrack(s.width))
    ? [offsetTrack(runs,trackOffset),offsetTrack(runs,-trackOffset)] : [runs];
}
export const isAutomaticGate=(o:LayoutObject)=>o.id.startsWith("mts-gate-")&&o.piece==="stage-prop-43";

// Resolve the whole line once, independently of which stream cells are near
// the camera. A pair of opposing gate pivots straddles the rail centreline.
export function trolleyService(items:LayoutObject[]){
  let length=0;
  const segments=trackRuns(items).map(run=>{
    const start=length;
    length+=lengthXZ(run.a,run.b);
    return {...run,start,end:length};
  });
  const platform=items.find(o=>o.id==="mts-platform");
  if(!platform||!segments.length||segments.some((s,i)=>i&&lengthXZ(s.a,segments[i-1].b)>.04))return;
  function locate([x,,z]:V3){
    return segments.map(s=>{
      const t=clamp(projectAlong(s.a,s.b,x,z)),p=lerp(s.a,s.b,t);
      return {along:s.start+(s.end-s.start)*t,error:Math.hypot(p[0]-x,p[2]-z)};
    }).sort((a,b)=>a.error-b.error)[0];
  }
  if(segments.some(s=>pairedTrack(s.width)!==pairedTrack(segments[0].width)))return;
  const stop=locate(platform.position);
  const tracks=runningTracks(items),paired=tracks.length===2;
  const cars=paired?[-carPitch,0,carPitch]:[0];
  const from=stop.along+(paired?0:1.34),to=length-(paired?44:14);
  if(stop.error>9||from<(paired?43:15)||to<=from)return;
  // Use true arc length for coupler spacing on the inside and outside
  // curves. Both trains start and reach the terminals on the same tick.
  const lines=tracks.map(track=>{
    let total=0;
    const spans=track.map(run=>{
      const start=total;
      total+=lengthXZ(run.a,run.b);
      return {...run,start,end:total};
    });
    return {spans,to:total-(paired?44:14)};
  });
  const gates=new Map<string,{along:number;reach:number}>();
  for(const a of items.filter(isAutomaticGate)){
    if(!a.id.endsWith("-a"))continue;
    const b=items.find(o=>o.id===a.id.slice(0,-1)+"b"&&isAutomaticGate(o));
    if(!b)continue;
    const centre=lerp(a.position,b.position,.5),hit=locate(centre);
    if(hit.error>1)continue;
    for(const o of [a,b]){
      const angle=o.yaw*Math.PI/180;
      const reach=(o.position[0]-centre[0])*Math.cos(angle)-(o.position[2]-centre[2])*Math.sin(angle)
        +o.parts[0].position[0]*o.size[0];
      gates.set(o.id,{along:hit.along,reach});
    }
  }
  const travel=(to-from)/speed, half=travel+dwell;
  function sample(distance:number,line=0){
    const {spans}=lines[line];
    const s=spans.find(s=>s.end>=distance)??spans[spans.length-1];
    return {id:s.id,p:lerp(s.a,s.b,clamp((distance-s.start)/(s.end-s.start)))};
  }
  function state(seconds:number,line=0){
    const t=(Math.max(0,seconds)+line*half)%(2*half),direction=t<half?1:-1;
    const end=lines[line].to;
    const elapsed=t%half;
    const position=(direction===1?from:end)+direction*(end-from)*Math.max(0,elapsed-dwell)/travel;
    return {position,direction,stopped:elapsed<dwell,wait:Math.max(0,dwell-elapsed)};
  }
  // Aim between the wheelset and cab end on tight curves. Anchoring only
  // on the wheelset makes the overhang sweep into the opposing train.
  function carPose(seconds:number,line:number,offset:number){
    const facing=line===0?1:-1;
    const position=state(seconds,line).position+offset+(paired?facing*hingeOffset:0);
    const joint=sample(position,line);
    function section(length:number,bogie:number){
      const reach=paired?(length+bogie)/2:bogie;
      const target=sample(position+facing*reach,line).p;
      const a=length>0?joint.p:target,b=length>0?target:joint.p;
      const yaw=Math.atan2(b[0]-a[0],b[2]-a[2]),pitch=Math.atan2(b[1]-a[1],lengthXZ(a,b));
      const run=length*Math.cos(pitch);
      const tip:V3=[joint.p[0]+run*Math.sin(yaw),joint.p[1]+length*Math.sin(pitch),joint.p[2]+run*Math.cos(yaw)];
      return {yaw,pitch,tip};
    }
    return {joint,front:section(11.89,6.62),rear:section(-14.56,-9.26)};
  }
  function crossing(seconds:number,along:number){
    const i=segments.findIndex(s=>s.end>=along);
    const fraction=(along-segments[i].start)/(segments[i].end-segments[i].start);
    const phases=lines.map(({spans,to:end},line)=>{
      const s=spans[i], centre=s.start+fraction*(s.end-s.start);
      // The crossing is skewed. Include both outside rails and the road
      // shoulders in the release envelope for the entire train.
      return gatePhase(seconds,centre,state(seconds,line),paired?trainHalfLength+13:24,(end-from)/travel);
    });
    return {angle:Math.min(...phases.map(p=>p.angle)),lamp:Math.max(...phases.map(p=>p.lamp))};
  }
  return {segments,sample,state,carPose,gates,from,to,tracks,cars,crossing,period:2*half,livery:platform.trolley};
}

// Warn for two seconds before lowering. Keep both approaches closed
// through rear-car clearance, then raise before extinguishing the lamps.
export function gatePhase(seconds:number,along:number,train:{position:number;direction:number;wait?:number},clearance=24,velocity=speed){
  const remaining=(along-train.position)*train.direction;
  const lead=(remaining-clearance)/velocity+(remaining>clearance?train.wait??0:0);
  const tail=(-remaining-clearance)/velocity;
  const flashing=lead<=4.5 && tail<2.5;
  const open=clamp(Math.max(lead,tail)/2.5);
  return {angle:open*open*(3-2*open)*Math.PI*.48,lamp:flashing?Math.floor(seconds*2)%2:-1};
}
