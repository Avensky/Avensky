import type {LayoutObject,V3} from "../document/layoutDocument.ts";
import {lengthXZ,lerp,projectAlong,trackRuns} from "../generation/railCrossings.ts";

const clamp=(v:number)=>Math.max(0,Math.min(1,v));
// The 26.45 m articulated car extends 14.56 m behind the hinge.
const speed=4, dwell=8, clearance=24;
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
  const stop=locate(platform.position);
  const from=stop.along+1.34,to=length-14;
  if(stop.error>9||from<15||to<=from)return;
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
  function sample(distance:number){
    const s=segments.find(s=>s.end>=distance)??segments[segments.length-1];
    return {id:s.id,p:lerp(s.a,s.b,clamp((distance-s.start)/(s.end-s.start)))};
  }
  function state(seconds:number){
    const t=Math.max(0,seconds)%(2*half),direction=t<half?1:-1;
    const elapsed=t%half;
    const position=(direction===1?from:to)+direction*speed*Math.max(0,elapsed-dwell);
    return {position,direction,stopped:elapsed<dwell};
  }
  return {segments,sample,state,gates,from,to,period:2*half,livery:platform.trolley};
}

// Warn for two seconds before lowering. Keep both approaches closed
// through rear-car clearance, then raise before extinguishing the lamps.
export function gatePhase(seconds:number,along:number,train:{position:number;direction:number}){
  const remaining=(along-train.position)*train.direction;
  const lead=(remaining-clearance)/speed,tail=(-remaining-clearance)/speed;
  const flashing=lead<=4.5 && tail<2.5;
  const open=clamp(Math.max(lead,tail)/2.5);
  return {angle:open*open*(3-2*open)*Math.PI*.48,lamp:flashing?Math.floor(seconds*2)%2:-1};
}
