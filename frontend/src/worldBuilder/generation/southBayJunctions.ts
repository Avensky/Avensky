import type {SouthBayRoad, SouthBayRow} from './southBayCorridors.ts';

/** Full-width native overlap review found lips outside the original single
 * guide line at these five surface junctions. Keep the sealed study immutable;
 * author explicit native landings and grade-limited approaches here. */
export const SOUTH_BAY_LEVEL_JUNCTIONS = new Set([
  'bonita-i805-forward-signal', 'bonita-i805-reverse-signal',
  'sweetwater-center', 'swc-gotham', 'mall-southwest',
]);

export type SouthBayJunctionCorrection = {
  roadId:string; junctions:string[]; landingMetres:number; blendMetres:number;
  gradeLimit:number; maximumHeightChange:number; changedRows:number[];
};

function gradeProfile(road:SouthBayRoad, first:boolean, last:boolean, landing:number, blend:number) {
  const rows=road.rows, grade=road.kind==='ramp'||road.kind==='freeway'?.08:.12;
  const start=rows[1][1],end=rows.at(-2)![1];
  const lower=rows.map(()=>-Infinity), upper=rows.map(()=>Infinity);
  for(let i=0;i<rows.length;i++) {
    const station=rows[i][5], remaining=road.length-station;
    const flat=first&&station<=landing?start:last&&remaining<=landing?end:undefined;
    const editable=first&&station<blend || last&&remaining<blend;
    if(flat!==undefined)lower[i]=upper[i]=flat;
    else if(!editable)lower[i]=upper[i]=rows[i][1];
  }
  // Difference constraints on a chain. Their propagated envelopes are also
  // grade bounded, so clamping the original graded profile preserves the bound.
  for(let i=1;i<rows.length;i++) {
    const step=grade*(rows[i][5]-rows[i-1][5]);
    lower[i]=Math.max(lower[i],lower[i-1]-step);
    upper[i]=Math.min(upper[i],upper[i-1]+step);
  }
  for(let i=rows.length-2;i>=0;i--) {
    const step=grade*(rows[i+1][5]-rows[i][5]);
    lower[i]=Math.max(lower[i],lower[i+1]-step);
    upper[i]=Math.min(upper[i],upper[i+1]+step);
  }
  if(lower.some((value,i)=>value>upper[i]+1e-7))return;
  const heights=rows.map((row,i)=>
    first&&row[5]<blend || last&&road.length-row[5]<blend
      ? Math.max(lower[i],Math.min(upper[i],row[1])) : row[1]);
  for(let i=1;i<rows.length;i++) {
    if(Math.abs(heights[i]-heights[i-1])>grade*(rows[i][5]-rows[i-1][5])+1e-6)return;
  }
  return {heights,grade};
}

export function conformSouthBayJunctions(input:readonly SouthBayRoad[]) {
  const corrections:SouthBayJunctionCorrection[]=[];
  const roads=input.map(road=>{
    // The independent apron audit found the discontinuities on these local
    // streets. Preserve the already-cleared freeway and ramp profiles.
    if(road.kind==='ramp'||road.kind==='freeway')return road;
    const first=SOUTH_BAY_LEVEL_JUNCTIONS.has(road.from),last=SOUTH_BAY_LEVEL_JUNCTIONS.has(road.to);
    if(!first&&!last)return road;
    // The largest square apron projects 10.61 m along a diagonal approach.
    // Fourteen metres retains a flat margin beyond that footprint and its cap.
    const landing=road.kind==='access'?10:14;
    let fitted:ReturnType<typeof gradeProfile>,blend=0;
    for(const distance of [30,45,60,80,120,road.length+2]) {
      blend=Math.min(distance,road.length+2);
      fitted=gradeProfile(road,first,last,landing,blend);
      if(fitted)break;
    }
    if(!fitted)throw Error('Cannot fit a supported South Bay junction approach: '+road.id);
    const changedRows=road.rows.flatMap((row,i)=>Math.abs(row[1]-fitted!.heights[i])>1e-8?[i]:[]);
    if(!changedRows.length)return road;
    const rows=road.rows.map((row,i)=>{const copy=[...row] as SouthBayRow;copy[1]=fitted!.heights[i];return copy});
    corrections.push({roadId:road.id,junctions:[...(first?[road.from]:[]),...(last?[road.to]:[])],
      landingMetres:landing,blendMetres:blend,gradeLimit:fitted.grade,
      maximumHeightChange:Math.max(...changedRows.map(i=>Math.abs(rows[i][1]-road.rows[i][1]))),changedRows});
    return {...road,rows,points:road.points.map((p,i)=>[p[0],rows[i+1][1],p[2]] as [number,number,number])};
  });
  return {roads,corrections};
}
