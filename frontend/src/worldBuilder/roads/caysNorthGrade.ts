import survey from "./caysNorthGrade.json" with {type:"json"};

// The three neighboring lines have different lengths and elevations. A datum
// fit for the current collider package is separate from these public heights.
export type CaysLine = keyof typeof survey.profiles;
export const caysNativeSearchDatumM = 2; // Ray origin estimate; validate returned pavement independently.
export type CaysHeight = {stationM:number; navd88M:number};
type XZ = readonly (readonly number[])[];

function registered(line:CaysLine, points:XZ) {
  const profile = survey.profiles[line];
  if (!profile || points.length !== profile.stationXzMm.length || points.some((p,i)=>
    p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) ||
    Math.abs(p[0]-profile.stationXzMm[i][0]/1000) > .0000001 ||
    Math.abs(p[1]-profile.stationXzMm[i][1]/1000) > .0000001))
    throw Error("Cays ground profile requires its registered northbound path.");
  return profile;
}

export function caysNorthGradeProfile(line:CaysLine,points:XZ):CaysHeight[] {
  const profile=registered(line,points);
  return profile.controlsCm.map(([s,h],i)=>({
    stationM:i===profile.controlsCm.length-1?profile.lengthM:s/100, navd88M:h/100
  }));
}

export function caysNorthHeightAt(line:CaysLine,points:XZ,stationM:number):number|undefined {
  const controls=caysNorthGradeProfile(line,points);
  if (!Number.isFinite(stationM) || stationM<0 || stationM>controls[controls.length-1].stationM+1e-7) return undefined;
  let left=0,right=controls.length-1;
  while(right-left>1) {
    const mid=(left+right)>>>1;
    if(controls[mid].stationM<=stationM)left=mid;else right=mid;
  }
  const a=controls[left],b=controls[right];
  return a.navd88M+(b.navd88M-a.navd88M)*Math.max(0,Math.min(1,(stationM-a.stationM)/(b.stationM-a.stationM)));
}
