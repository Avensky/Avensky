import { joinPalmWalks, streetLinks } from "./sideStreetFit.ts";
// World metres. Increasing X points east, decreasing Z faces the marsh.
// Raised approaches descend onto flush curved landings at side streets.
// Asphalt and pedestrian support share each sampled edge in both engines.
import { streetStandards } from "./streetSection.ts";
import { fitLotExit, northExits, northLanding, palmExits, reserveExit } from "./lotExit.ts";
import { curbReturn } from "./curbReturn.ts";
import { samplePalm } from "../../world/palmAvenue.ts";
type Table=number[][];
type West={deck:Table[];sections:Table;beach:Table;junctions:{x:number;z:number;half:number;north:number;south:number}[]};
export const palmWalkWidth=streetStandards.walk;
const rise=streetStandards.rise, apron=2.1;
const round=(v:number)=>Math.round(v*10000)/10000;

export function buildPalmWalks(west:West,crossing:{stations:Table},loop:{rows:Table},
    streets?:{roads:Parameters<typeof joinPalmWalks>[3];links:Parameters<typeof streetLinks>[1]}) {
  const rows:Table[]=[];
  const lots:(ReturnType<typeof fitLotExit>["lot"] & {crossing:number|null})[]=[];
  const corners:(ReturnType<typeof curbReturn> & {seam:number[]|null})[]=[];
  function turn(line:Table,x:number,dir:number,north:boolean) {
    const i=line.findIndex(p=>p[0]===x);
    const [,,z]=line[i];
    const d=north?-1:1;
    // Read the outer edge of the first panel, including 9th's taper.
    const touching=west.deck.filter(tri=>tri.some(p=>p[0]===x && p[2]===z));
    const ahead=touching.flat().filter(([u,,v])=>d*(v-z)>1 && dir*(u-x)>-1.2);
    const side=ahead.find(([u,,v])=>ahead.filter(p=>p[0]===u && p[2]===v).length===1);
    if(!side) throw Error("Missing side-street edge at "+x);
    // The last 0.635 m west of the Saturn seam is almost collinear with
    // the next 2 m. Stop at that joint, before the bridge taper begins.
    const along=line[i+dir*(x===6515 ? 2 : 1)];
    const corner=curbReturn(line[i],along,side,palmWalkWidth,streetStandards.radius);
    // Resample after rounding X so every tangent matches its straight run.
    const [u,h,v]=samplePalm(line,corner.arc[0][0]);
    corner.arc[0]=[u,h,v,u,h,v+d*palmWalkWidth].map(round);
    corners.push({...corner,seam:x===6515?line[i+dir].map(round):null});
    return corner.arc[0][0];
  }
  function span(profile:Table,start:number,end:number,north:boolean,rampStart=true,rampEnd=true) {
    const points=new Set([start,end]);
    if(rampStart) points.add(start+apron);
    if(rampEnd) points.add(end-apron);
    for(const [x] of profile) if(x>start && x<end) points.add(x);
    let run=[...points].sort((a,b)=>a-b).map(x=>{
      const [,h,z]=samplePalm(profile,x);
      const t=Math.min(1,rampStart?(x-start)/apron:1,rampEnd?(end-x)/apron:1);
      return [x,h+t*rise,north?z-palmWalkWidth:z,north?z:z+palmWalkWidth];
    });
    for(const exit of palmExits) {
      if(north!==(exit.side<0) || exit.x<start || exit.x>end)continue;
      const [a,b]=reserveExit(exit);
      if(palmExits.some(other=>{
        if(other===exit || other.side!==exit.side)return false;
        const [lo,hi]=reserveExit(other);
        return lo<b && hi>a;
      }))throw Error("Overlapping lot exits");
      if(a<=start+apron || b>=end-apron)throw Error("Drive crosses a pedestrian landing");
      const landing=northExits.some(e=>e===exit)?northLanding(west.sections,exit):undefined;
      const fit=fitLotExit(run,exit,rise,landing);
      run=fit.walk;
      // Only a connected street gets a paved crossing on this walk run.
      // Keep parcel drives, the opposing walk and the raised sides firm.
      lots.push({...fit.lot,crossing:landing?rows.length:null});
    }
    rows.push(run);
  }
  function lip(table:Table,north:boolean) {
    return table.map(([x,h,c,n,s,,,fall])=>{
      const z=north?n:s;
      return [x,h-Math.abs(c-z)*fall,z];
    });
  }

  // On the south edge stay outside the beach turn, rather than carrying
  // the sidewalk across the grass gore or into the turn lane.
  for(const north of [false,true]) {
    let line=lip(west.sections,north);
    if(!north) {
      const beach=west.beach.map(([x,,,y,z])=>[x,y,z]);
      line=[...beach,...line.filter(([x])=>x>beach[beach.length-1][0])];
    }
    let start=line[0][0];
    for(const j of west.junctions) if(north?j.north:j.south) {
      span(line,start,turn(line,j.x-j.half,-1,north),north,start!==line[0][0]);
      // Eastbound's south walk ends at Saturn.
      if(j.x+j.half<6515) start=turn(line,j.x+j.half,1,north);
    }
  }

  const road=lip(crossing.stations,true);
  // The northwest corner of Saturn is on the last 0.635 m of Palm.
  const saturn=lip(west.sections,true).find(([x])=>x===6515)!;
  const northEdge=[saturn,...road];
  span(northEdge,turn(northEdge,6515,1,true),6924.45,true);
  const arc=loop.rows.slice(0,12).map(([x,y,z,dx,dz])=>[x+dx,y,z+dz]).reverse();
  span(road,6934,6985,true);
  // Keep the channelised loop exit open. Fill only the two tapered tips
  // between Palm and the loop pavement, following its actual edge.
  const approach=rows[rows.length-1];
  for(const [x,y,z] of arc) if(x>6985 && x<6997)
    approach.push([x,y,z,samplePalm(road,x)[2]]);
  const ramp=samplePalm(arc,6997);
  approach.push([6997,ramp[1],ramp[2],samplePalm(road,6997)[2]]);
  const [x,h,z,,dz]=loop.rows[0];
  const seat=samplePalm(road,7015.635);
  const nose=[x,h,z-dz];
  span(road,seat[0],7158.325,true,false);
  const landing=rows[rows.length-1];
  for(const x of [7013.5,7010.6]) {
    const [,y,outer]=samplePalm([nose,seat],x);
    landing.unshift([x,y,samplePalm(road,x)[2]-palmWalkWidth,outer]);
  }
  if(lots.length!==palmExits.length)throw Error("Missing Palm lot exit");
  return {lots,rows:rows.map(run=>run.map(row=>row.map(round))),corners,side:joinPalmWalks(west,{corners},streetLinks(true,streets?.links),streets?.roads)};
}
