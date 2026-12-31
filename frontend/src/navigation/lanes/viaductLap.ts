import type { LayoutObject, V3 } from "../../worldBuilder/document/layoutDocument.ts";
import type { LanePoint } from "./drivingLanes.ts";

export const viaductCircuit = {
  name:"Municipal Viaduct Circuit", start:"inner-viaduct-ring-0",
  roads:Array.from({length:9},(_,i)=>"inner-viaduct-ring-"+i%8),
};
type Gate={point:LanePoint; yaw:number; station:number};
type Frame={point:LanePoint; width:number};
export type CircuitTiming={kind?:"point-to-point";gates:Gate[]; frames:Frame[]; stations:number[]; length:number};
const mix=(a:LanePoint,b:LanePoint,t:number):LanePoint=>({
  x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,
});
const distance=(a:LanePoint,b:LanePoint)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

function raceFrames(o:LayoutObject) {
  if(o.piece!=="terrain-grid" || !o.solid || o.terrain?.columns!==4 || o.terrain.surface!=="firm") return [];
  const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a),frames:Frame[]=[];
  const world=([u,v,w]:V3):LanePoint=>({
    x:o.position[0]+c*u*o.size[0]+s*w*o.size[2],y:o.position[1]+v*o.size[1],
    z:o.position[2]-s*u*o.size[0]+c*w*o.size[2],
  });
  for(let i=1;i<o.terrain.points.length;i+=4) {
    const right=world(o.terrain.points[i]),left=world(o.terrain.points[i+1]);
    frames.push({point:mix(right,left,.25),width:Math.hypot(left.x-right.x,left.z-right.z)/2});
  }
  return frames;
}

/** Ordered start/finish and sector lines sit halfway round each saved arc.
 * Both right-hand lanes participate; crossroads and all three ramps are outside the gates. */
export function viaductTiming(objects:readonly LayoutObject[]):CircuitTiming|null {
  const byId=new Map(objects.map(o=>[o.id,o])),frames:Frame[]=[],indices:number[]=[];
  for(const id of viaductCircuit.roads.slice(0,-1)) {
    const o=byId.get(id);
    if(!o)return null;
    const rows=raceFrames(o);
    if(rows.length<3 || frames.length && distance(frames.at(-1)!.point,rows[0].point)>.18) return null;
    if(frames.length) frames.pop();
    const middle=Math.floor((rows.length-1)/2),a=rows[middle],b=rows[middle+1];
    indices.push(frames.length+middle+1);
    frames.push(...rows.slice(0,middle+1),{point:mix(a.point,b.point,.5),width:(a.width+b.width)/2},
      ...rows.slice(middle+1));
  }
  if(distance(frames[0].point,frames.at(-1)!.point)>.18)return null;
  frames.pop();
  const start=indices[0],ring=[...frames.slice(start),...frames.slice(0,start),frames[start]];
  const stations=[0];
  for(let i=1;i<ring.length;i++)stations.push(stations[i-1]+distance(ring[i-1].point,ring[i].point));
  if(stations.some((v,i)=>i && v<=stations[i-1]))return null;
  const gates=indices.map(i=>{
    const k=(i-start+frames.length)%frames.length,p=ring[k].point,q=ring[k+1].point;
    return {point:p,yaw:Math.atan2(q.x-p.x,q.z-p.z),station:stations[k]};
  });
  return {gates,frames:ring,stations,length:stations.at(-1)!};
}

function stationAt(timing:CircuitTiming,p:LanePoint) {
  let station:number|undefined,closest=Infinity;
  const {frames,stations}=timing;
  for(let i=1;i<frames.length;i++) {
    const a=frames[i-1].point,b=frames[i].point,dx=b.x-a.x,dz=b.z-a.z;
    const u=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz)));
    const x=a.x+dx*u,z=a.z+dz*u,y=a.y+(b.y-a.y)*u;
    const gap=Math.hypot(p.x-x,p.z-z);
    const half=(frames[i-1].width+(frames[i].width-frames[i-1].width)*u)/2;
    if(gap<closest && gap<=half+.75 && Math.abs(p.y-y)<2.5) {
      closest=gap; station=stations[i-1]+u*(stations[i]-stations[i-1]);
    }
  }
  return station;
}

export type LapReading={next:number|null; laps:number; elapsed:number; last:number|null; best:number|null};
export const readyLap:LapReading={next:null,laps:0,elapsed:0,last:null,best:null};

/** Consume authoritative simulation ticks (60 Hz). A missing car, departure from
 * the carriageway, teleport or reversal cancels the active attempt. */
export function viaductLapTimer(timing:CircuitTiming) {
  let prev:number|undefined, previousTick=0, began:number|null=null, next=1, retreat=0;
  let laps=0,last:number|null=null,best:number|null=null;
  function clear(){began=null;next=1;retreat=0;}
  return (position:LanePoint|null,tick:number):LapReading=>{
    const current=position?stationAt(timing,position):undefined;
    if(current===undefined || prev===undefined || tick<=previousTick || tick-previousTick>120) clear();
    else {
      const dt=tick-previousTick, length=timing.length;
      let delta=current-prev;
      const open=timing.kind==="point-to-point";
      if(!open && delta>length/2)delta-=length;
      if(!open && delta < -length/2)delta+=length;
      retreat=Math.max(0,retreat-delta);
      if(Math.abs(delta)>dt*1.7+2 || retreat>4) clear();
      else if(delta>0) {
        const wrapped=current<prev;
        // Interpolate gate times between received snapshots on simulation time.
        const crossTick=(d:number)=>previousTick+dt*d/delta;
        if(open) {
          const crossed=(station:number)=>prev!<station && current>=station;
          if(crossed(timing.gates[0].station)) {
            began=crossTick(timing.gates[0].station-prev);next=1;retreat=0;
          }
          if(began!==null) {
            while(next<timing.gates.length && crossed(timing.gates[next].station))next++;
            if(next===timing.gates.length) {
              last=(crossTick(timing.gates[next-1].station-prev)-began)/60;
              best=best===null?last:Math.min(best,last);laps++;clear();
            }
          }
        } else if(wrapped) {
          const crossing=crossTick(length-prev);
          if(began!==null && next===timing.gates.length) {
            last=(crossing-began)/60; best=best===null?last:Math.min(best,last); laps++;
          }
          began=crossing;next=1;retreat=0;
        } else if(began!==null && next<timing.gates.length) {
          const gate=timing.gates[next].station;
          if(prev<gate && current>=gate)next++;
        }
      }
    }
    prev=current;previousTick=tick;
    return {next:began===null?null:next%timing.gates.length,laps,
      elapsed:began===null?0:(tick-began)/60,last,best};
  };
}
