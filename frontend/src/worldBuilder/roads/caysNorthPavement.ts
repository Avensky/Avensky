import { terrainPatch, validateTerrain } from "../document/terrainGrid.ts";
import type { V3 } from "../document/layoutDocument.ts";
import { caysNorthGradeProfile } from "./caysNorthGrade.ts";
import type { buildCaysAlignment } from "./caysNorthAlignment.ts";

type Alignment=NonNullable<ReturnType<typeof buildCaysAlignment>>;
type TraceKey="westEdge"|"points"|"eastEdge"|"innerLane"|"outerLane";

// Work only inside the two measured cross sections at the survey limits.
// This output can be inspected with normal World Editor terrain and lane tools.
export function buildCaysNorthPavement(alignment:Alignment,navd88AtZero:number) {
  if(!Number.isFinite(navd88AtZero))throw Error("Supply the local NAVD88 datum tie in metres");
  function graded(key:TraceKey,points:number[][]):V3[] {
    const controls=caysNorthGradeProfile(key,points);
    let station=0,next=1;
    return points.map(([x,z],i)=>{
      if(i)station+=Math.hypot(x-points[i-1][0],z-points[i-1][1]);
      while(next<controls.length-1 && controls[next].stationM<station)next++;
      const a=controls[next-1],b=controls[next];
      if(!a || !b || station<a.stationM-1e-7 || station>b.stationM+1e-7)
        throw Error("Missing measured grade on Cays "+key);
      const t=Math.max(0,Math.min(1,(station-a.stationM)/(b.stationM-a.stationM)));
      const height=a.navd88M+t*(b.navd88M-a.navd88M);
      return [x,height-navd88AtZero,z];
    });
  }
  const west=graded("westEdge",alignment.crossSections.map(s=>[s.westX,s.z]));
  const divider=graded("points",alignment.points),east=graded("eastEdge",alignment.crossSections.map(s=>[s.eastX,s.z]));
  const objects=[],lanes=[];
  let maxLaneHeightResidualM=0;
  for(const [key,left,right] of [["innerLane",west,divider],["outerLane",divider,east]] as const) {
    const measured=graded(key,alignment[key]);
    const id="cays-north-"+key;
    const rows=right.map((p,i)=>[p,left[i]]);
    const item=terrainPatch(id,key==="innerLane"?"Cays northbound median-side lane":"Cays northbound bay-side lane",
      rows,"#77756e","terrain-grid","firm");
    item.terrain!.traffic="one-way";
    validateTerrain(item.terrain);
    objects.push(item);
    const points=rows.map(([r,l],i):V3=>{
      const y=(l[1]+r[1])/2;
      maxLaneHeightResidualM=Math.max(maxLaneHeightResidualM,Math.abs(y-measured[i][1]));
      return [(r[0]+l[0])/2,y,(r[2]+l[2])/2];
    });
    lanes.push({id,points});
  }
  return {objects,lanes,maxLaneHeightResidualM,navd88AtZero,attachments:alignment.attachments};
}
