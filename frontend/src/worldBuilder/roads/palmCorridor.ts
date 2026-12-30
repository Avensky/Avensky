import { avenueGrade, avenueLanes, samplePalm } from "../../world/palmAvenue.ts";
import { palmJunction } from "./approachPlan.ts";
import { palmGrade } from "./palmMedians.ts";
import { roadProfile } from "./roadProfiles.ts";
import type stationPlan from "../../../../avenlab-server/src/world/palmStation.json";
import type westPlan from "../../../../avenlab-server/src/world/palmWest.json";

type Routes = {east:number[][]; west:number[][]};
function check(ok:boolean,place:string) {
  if (!ok) throw Error("Check Palm Avenue lanes at "+place);
}

// Preserve both BRZ guides beyond the review endpoints. Sample the missing
// strip at road grade across the I-5 north signal, including its downgrade.
function guide(west:Routes,station:Routes,key:keyof Routes,ninth:number,hollister:number) {
  const inOrder = (points:number[][]) => key==="east" ? points : points.slice().reverse();
  const a=inOrder(west[key]), b=inOrder(station[key]);
  const start=a.at(-1)!, end=b[0];
  check(a[0][0]<=ninth && start[0]<=7137 && end[0]>=7183 && b.at(-1)![0]>=hollister,key+" coverage");
  const path=[samplePalm(a,ninth),...a.filter(p=>p[0]>ninth)];
  for(let x=start[0]+1;x<end[0];x++) {
    const z=samplePalm([start,end],x)[2];
    path.push([x,avenueGrade(x,z),z]);
  }
  path.push(...b.filter(p=>p[0]<hollister),samplePalm(b,hollister));
  let length=0;
  for(let i=1;i<path.length;i++) {
    const [x,y,z]=path[i],p=path[i-1];
    check(x>p[0] && x-p[0]<=16 && Number.isFinite(x+y+z),key+" at "+x);
    length+=Math.hypot(x-p[0],y-p[1],z-p[2]);
    if(x>=6524 && x<=end[0]) {
      const lanes=avenueLanes(x);
      const lane=key==="east" ? lanes.eb[1] : lanes.wb[2];
      check(z>lane.lo+.8 && z<lane.hi-.8,key+" guide at "+x);
    }
  }
  return {length,path:inOrder(path)};
}

export function palmCorridor(west:typeof westPlan,station:typeof stationPlan) {
  const ninth=west.junctions.find(j=>j.name==="9th")!;
  const stops=west.junctions.filter(j=>j.x>=ninth.x).map(palmJunction);
  const hollister=station.junctions.find(j=>j.northName==="HOLLISTER ST")!;
  const {paths}=palmGrade(west);
  const blocks=stops.slice(1).map((j,i)=>{
    const other=stops[i], lanes=paths(other.x,j.x);
    const east=lanes.filter(l=>l.dir>0).length, west=lanes.length-east;
    check(east===3 && west===3 && lanes.every(l=>l.length>0 && Number.isFinite(l.length)),j.name);
    return {from:j.name,to:other.name,east,west,lanes};
  }).reverse();
  for(const j of [...stops,hollister]) {
    const expected = j===hollister ? 2 : 3;
    const sockets=roadProfile(j.id)?.sockets.filter(s=>s.forwardXZ[0]);
    check(sockets?.length===2 && sockets.every(s=>s.traffic?.inbound===expected && s.traffic.outbound===expected),j.id);
  }
  // Read painted lane edges, excluding zero-width tapers, shoulders and
  // bikes. The two faces of the eastbound ramp split share a station.
  const sections = [
    ["I-5 north signal",7183,true,2,2],["I-5 crossing",7015,true,2,2],
    ["Westbound third lane",6935,true,2,3],["After eastbound split",6760,true,2,3],
    ["Before eastbound split",6760,false,5,3],["Ramp approach",6660,false,4,3],
    ["Saturn signal",6524,false,3,6],
  ] as const;
  const fan=sections.map(([name,x,split,e,w])=>{
    const {eb,wb}=avenueLanes(x,split);
    const count=(bands:{width:number}[])=>bands.filter(l=>l.width>0).length;
    check(count(eb)===e && count(wb)===w && [...eb,...wb].every(l=>l.width===0 || l.width>2.9),name);
    return {name,x,east:count(eb),west:count(wb)};
  });
  // Station paint divides each carriageway once. Check both widths and
  // the four lane edges where the station takes over from the crossing.
  const [seam,,center,,north,south,w,e]=station.lanes[0];
  const {wb,eb}=avenueLanes(seam);
  check([center-w-wb[1].lo,center-north-wb[2].hi,center+south-eb[0].lo,center+e-eb[1].hi]
    .every(delta=>Math.abs(delta)<.01),"station seam");
  for(const [x,,,,n,s,w,e] of station.lanes) {
    if (x>hollister.x) break;
    check([w-n,e-s].every(width=>width>=6.5 && width<=8),"station "+x);
  }
  return {blocks,fan,
    west:guide(west.routes,station.routes,"west",ninth.x,hollister.x),
    east:guide(west.routes,station.routes,"east",ninth.x,hollister.x)};
}
