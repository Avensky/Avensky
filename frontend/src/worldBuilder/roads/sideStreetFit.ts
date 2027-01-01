import { inSaturnApproach, saturnSouth, type SaturnApproach } from "./saturnApproach.ts";
import plan from "../../../../avenlab-server/src/world/palmStreets.json" with { type:"json" };
import trailPlan from "../../../../avenlab-server/src/world/bajaTrail.json" with { type:"json" };
import { curbReturn } from "./curbReturn.ts";
import { roundWalkEnd } from "./roundWalkEnd.ts";
import { centerFactor, terminalCrossing, type CenterLane } from "./centerTurnLane.ts";
import { streetStandards } from "./streetSection.ts";

type Row = number[];
type Street = { rows: Row[]; openings: Row[]; centerLane?:CenterLane; queue?:SaturnApproach; roundWalkAt?:number };
const {walk, rise, radius, bike, buffer} = streetStandards;

// A side is one half of a crowned street. On a four-lane street the
// second lane opens from the outside and may taper at a different station
// on each side. Keep a center turning lane intact on a three-lane street.
export function fitStreetSide(half:number, lanes:number, opening:number, east:boolean) {
  const extra=lanes===4 ? Math.min(1,Math.max(0,opening)) : 0;
  const yellow=lanes===3 ? 1.79 : .15+extra*(east?.18:.48);
  const outside=half-.30;
  // Spend surplus shoulder on the buffer first. Never advertise a narrow
  // shoulder as a cycle lane or take width out of an existing through lane.
  const available=outside-yellow-3.25*(1+extra);
  const separate=available>=bike-1e-6;
  const margin=Math.max(0,Math.min(buffer,available-bike));
  const travel=outside-Math.max(0,Math.min(available,bike+buffer));
  const split=yellow+(travel-yellow)/(1+extra);
  return {yellow,extra,outside,separate,margin,travel,split,cycle:outside-bike/2};
}

// The two Saturn tapers follow different turn pockets. Only start a
// dedicated lane when there is a continuous run, not one wide sample
// on the approach to a pinch point or a short seam on 9th Street.
export function streetEdgeProfile(street:Street & {lanes:number}, east:boolean, side:number) {
  const start=east?5335:side<0?14352:14393;
  const section=([s,,,w]:Row)=>{
    const fit=fitStreetSide(w,street.lanes,(s-start)/(east?260:49),east);
    // The last bike stripe merges before the two extra turn pockets.
    if(street.queue && inSaturnApproach(street.queue,s)) fit.separate=false;
    const band=street.centerLane;
    if(!band || s<=band.start || s>band.end)return fit;
    const t=centerFactor(band,s),yellow=fit.yellow+(band.width/2-fit.yellow)*t;
    const split=fit.split+(band.width*1.5-fit.split)*t;
    const travel=fit.travel+(band.width*2.5-fit.travel)*t;
    const margin=fit.outside-bike-travel;
    if(!fit.separate || margin<0 || Math.min(split-yellow,travel-split)<3.25)
      throw Error("Insufficient room for center lane and bikes at "+s);
    return {...fit,yellow,split,travel,margin};
  };
  const runs:number[][]=[];
  let from:number|undefined;
  const {rows}=street;
  for(let i=0;i<rows.length;i++) {
    const fits=section(rows[i]).separate;
    if(fits && from===undefined) from=rows[i][0];
    if(from!==undefined && (!fits || i===rows.length-1)) {
      const to=rows[fits?i:i-1][0];
      if(to-from>=32) runs.push([from,to]);
      from=undefined;
    }
  }
  return (row:Row)=>{
    const fit=section(row);
    if(!runs.some(([from,to])=>row[0]>=from && row[0]<=to)) fit.separate=false;
    return fit;
  };
}

export function streetOpening(street:Street, station:number, side:number) {
  return street.openings.some(row=>row[side<0?2:3] && Math.abs(station-row[0])<row[1]);
}

// The cross-street and avenue each own their own sampled pavement. Fit
// a turn only when their open sides share the same corner in all 3 axes.
// A driveway or a broken/grade-separated street gets a flush end instead.
export function fitStreetWalks(roads:Street[], links:Street[], landings:{lip:Row; landing:Row}[]) {
  const runs:Row[][]=[], corners:ReturnType<typeof curbReturn>[]=[];
  const caps:Row[][]=[], free=new Set<Row>();
  const aprons=new Map<Row[],Row[]>();
  const joins=new Map<string,{end:Row; next:Row}>();
  for(const group of [roads,links]) for(const street of group) for(const side of [-1,1]) {
    const east=group===links, rows=street.rows;
    const point=([s,c,y,w,g]:Row)=>{
      const h=y-w*g, k=c+side*w;
      return east?[s,h,k,s,h,k+side*walk]:[k,h,s,k+side*walk,h,s];
    };
    let run:Row[]=[];
    const finish=()=>{
      if(!run.length) return;
      for(const index of [0,run.length-1]) {
        const end=run[index],next=run[index===0?1:index-1];
        const key=end.slice(0,3).map(x=>Math.round(x*1000)).join("/");
        if(!east) {
          joins.set(key,{end,next});
          const terminal=index===0?rows[0]:rows.at(-1)!;
          if(terminal[0]===street.roundWalkAt && end[2]===terminal[0])free.add(end);
        }
        else {
          const opposite=joins.get(key);
          if(!opposite) continue;
          const turn=curbReturn(end.slice(0,3),next,opposite.next,walk,radius);
          Object.assign(end,turn.arc[0]);
          Object.assign(opposite.end,turn.arc[turn.arc.length-1]);
          free.delete(opposite.end);
          corners.push(turn);
          joins.delete(key);
        }
      }
      // A Palm arm is already a straight, graded run between the end of
      // its curved landing and the start of the longer neighborhood street.
      // Continue that exact edge. Never bridge from one street to another.
      if(!east) for(const first of [true,false]) {
        const p=first?run[0]:run[run.length-1], dir=first?-1:1;
        const landing=landings.find(({lip,landing:q})=>lip.every((v,i)=>Math.abs(v-p[i])<.0005) &&
          Math.sign(q[3]-q[0])===side && dir*(q[2]-p[2])>0)?.landing;
        if(landing) {
          if(first) run.unshift([...landing]);
          else run.push([...landing]);
        }
      }
      // At the terminal zebra, finish the descent at its first edge.
      // Preserve the remaining sampled curb at road height on both sides.
      const lane=street.centerLane;
      if(east && lane && run.at(-1)![0]===lane.end) {
        const {from}=terminalCrossing(lane);
        const i=run.findIndex(p=>p[0]>=from);
        if(i>0) {
          const a=run[i-1],b=run[i];
          if(b[0]>from)run.splice(i,0,a.map((v,j)=>v+(b[j]-v)*(from-a[0])/(b[0]-a[0])));
          aprons.set(run,run.splice(i+1));
        }
      }
      runs.push(run);
      run=[];
    };
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1], b=rows[i];
      if(streetOpening(street,(a[0]+b[0])/2,side)){finish();continue;}
      if(!run.length) run.push(point(a));
      run.push(point(b));
    }
    finish();
  }
  // Only lift a walk after both ends have been fitted. Interpolate the
  // ramp on the existing edge to avoid a vertical step at a crossing.
  for(const run of runs) {
    for(const first of [true,false]) {
      const p=first?run[0]:run[run.length-1], q=first?run[1]:run[run.length-2];
      const distance=Math.hypot(p[0]-q[0],p[2]-q[2]);
      // At 9th and Imperial Beach the local slope already uses over
      // half the ramp grade. Start rising earlier on that approach.
      const slope=(q[1]-p[1])/distance;
      const ramp=Math.max(2.4,rise/(.08-slope));
      if(distance>ramp) {
        const seat=p.map((v,i)=>v+(q[i]-v)*ramp/distance);
        // Where an angled curb straightens (Carol / Thermal), linear
        // interpolation of the two edges shortens the offset.
        const dx=seat[3]-seat[0],dz=seat[5]-seat[2],scale=walk/Math.hypot(dx,dz);
        seat[3]=seat[0]+dx*scale;
        seat[5]=seat[2]+dz*scale;
        run.splice(first?1:run.length-1,0,seat);
      }
    }
    for(let i=1;i<run.length-1;i++) {
      // A nearby corner can consume most of the first station. Start
      // the rise there and finish it on the following pavement panel.
      const p=run[i];
      let lift:number=rise;
      for (const end of [run[0],run.at(-1)!]) for (const k of [0,3]) {
        // At a skewed terminal the shortest descent lies normal to the
        // cut, rather than along the longer diagonal curb.
        const dx=p[k]-end[k],dz=p[k+2]-end[k+2];
        const length=free.has(end)?Math.abs(dx*(end[5]-end[2])-dz*(end[3]-end[0]))/walk:Math.hypot(dx,dz);
        if(length<2.4) lift=Math.min(lift,.08*length-(p[k+1]-end[k+1]));
      }
      p[1]+=Math.max(0,lift);
      p[4]+=Math.max(0,lift);
    }
    const apron=aprons.get(run);
    if(apron)run.push(...apron);
    // A landing or a newly connected block supersedes a free end.
    // Keep the full-width run through tangency and share the boundary
    // with a separate narrowing ribbon in both renderer and collision.
    for(const i of [0,run.length-1])if(free.has(run[i])) {
      const cap=roundWalkEnd(run[i===0?1:i-1],run[i]);
      run[i]=cap[0];
      caps.push(cap);
    }
  }
  return {runs,corners,caps};
}

export function streetLinks(trail:boolean,links=plan.links) {
  const ends=trailPlan.rows;
  const bajaMouths=[ends[0],ends[ends.length-1]].map(row=>[
    Math.min(row[0][0],row[8][0]),Math.max(row[0][0],row[8][0]),
  ]);
  return links.map(street=>{
    if(!trail || street.name!=="Donax") return street;
    // Each trail driveway opens the south curb only. Preserve through
    // traffic and keep all previously seeded trees and lamp stations.
    return {...street,openings:[...street.openings,...bajaMouths.map(([l,r])=>[(l+r)/2,(r-l)/2,0,1,0])]};
  });
}

// Match each approved landing to the far edge of its actual Palm arm.
// Do not connect to the opposite curb if only one walk reaches the lip.
export function joinPalmWalks(west:{deck:Row[][];junctions:{x:number;z:number;half:number;north:number;south:number}[]},
    walks:{corners:{origin:Row;arc:Row[]}[]},links:Street[],roads:Street[]=plan.roads) {
  const deck=west.deck.flat();
  const landings=walks.corners.flatMap(({origin:[x,,z],arc})=>{
    const arm=west.junctions.find(j=>Math.abs(x-j.x)===j.half);
    if(!arm) return [];
    const end=arm.z+(z<arm.z?-arm.north:arm.south);
    const lip=deck.find(([u,,v])=>Math.abs(v-end)<.0005 && Math.abs(x-u)<1.1);
    return lip?[{lip,landing:arc[arc.length-1]}]:[];
  });
  // Eastbound Palm has no sidewalk on the bridge. End Saturn's east
  // walk flush at that crosswalk, without inventing a bridge connection.
  const arm=west.junctions.find(j=>j.z+j.south===saturnSouth.lip);
  if(arm) {
    const lip=deck.find(([x,,z])=>x===arm.x+saturnSouth.lipHalf && z===saturnSouth.lip);
    const end=deck.find(([x,,z])=>x===arm.x+arm.half && Math.abs(z-saturnSouth.curb)<.1);
    if(lip && end) landings.push({lip,landing:[...end,end[0]+walk,end[1],end[2]]});
  }
  return fitStreetWalks(roads,links,landings);
}
