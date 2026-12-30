// World metres. Increasing X points east, decreasing Z faces the marsh.
// The shared collision profile contains only the raised spans. At every
// opening, a gentle curb cut lands on the existing side street or ramp.
import { samplePalm } from "../../world/palmAvenue.ts";
type Table=number[][];
type West={sections:Table;beach:Table;junctions:{x:number;half:number;north:number;south:number}[]};
export const palmWalkWidth=2.15;
const rise=.13, apron=2.1;
const round=(v:number)=>Math.round(v*10000)/10000;

export function buildPalmWalks(west:West,crossing:{stations:Table},loop:{rows:Table}) {
  const rows:Table[]=[];
  function span(profile:Table,start:number,end:number,north:boolean,rampStart=true,rampEnd=true) {
    const points=new Set([start,end]);
    if(rampStart) points.add(start+apron);
    if(rampEnd) points.add(end-apron);
    for(const [x] of profile) if(x>start && x<end) points.add(x);
    rows.push([...points].sort((a,b)=>a-b).map(x=>{
      const [,h,z]=samplePalm(profile,x);
      const t=Math.min(1,rampStart?(x-start)/apron:1,rampEnd?(end-x)/apron:1);
      return [x,h+t*rise,north?z-palmWalkWidth:z,north?z:z+palmWalkWidth];
    }));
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
      span(line,start,j.x-j.half,north,start!==line[0][0]);
      start=j.x+j.half;
    }
  }

  const road=lip(crossing.stations,true);
  // The northwest corner of Saturn is on the last 0.635 m of Palm.
  const saturn=lip(west.sections,true).find(([x])=>x===6515)!;
  span([saturn,...road],6515,6924.45,true);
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
  return {rows:rows.map(run=>run.map(row=>row.map(round)))};
}
