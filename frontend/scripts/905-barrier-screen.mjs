// Offline plan-only exclusion zones. These runs are hypothetical. The
// regional pilot currently paints a centreline and installs no such rails.
import { clip } from "./905-footprint.mjs";
import { vertices } from "./905-terminal-trial.mjs";
import { railChord } from "../src/worldBuilder/generation/roadEdges.ts";

import { dividerFootWidth } from "../src/worldBuilder/roads/freewaySurvey.ts";

function section(id,[a,b,c,d]) {
  const mid=(p,q)=>p.map((v,i)=>(v+q[i])/2);
  if (![a,b,c,d].every(p=>Math.abs(p[1]-a[1])<.005))
    throw Error("Expected flat junction barrier section");
  const edge=(side,start,end)=>{
    const key=id+"-edge-"+side;
    return {key,start,end,widthM:railChord(key,start,end).size[2]};
  };
  // Match the wider divider foot in freewaySurvey.ts.
  return [edge(0,a,c),edge(1,b,d),{key:id+"-median",start:mid(a,b),end:mid(c,d),widthM:dividerFootWidth}];
}

export function apronBarriers([north,west]) {
  const approach=vertices(north).slice(0,4), terminal=vertices(west).slice(-6,-2);
  if (approach.length!==4 || terminal.length!==4 || Math.abs(approach[0][1]-terminal[0][1])>.005)
    throw Error("Expected one shared apron level");
  return [
    ...section(north.id,approach),
    ...section(west.id,terminal),
  ];
}

// Clip the chassis rectangle against the barrier strip in local coordinates.
// Return the span to leave open, measured from the start of the finite run.
// A single span deliberately includes space between disjoint intersections.
export function blockedSpan({start,end,widthM},boxes,padM=0) {
  const dx=end[0]-start[0], dz=end[2]-start[2], length=Math.hypot(dx,dz);
  if (![length,widthM,padM].every(Number.isFinite) || length<=0 || widthM<=0 || padM<0 || !boxes.length)
    throw Error("Invalid barrier screen");
  const project=({x,z})=>[
    ((x-start[0])*dx+(z-start[2])*dz)/length,
    ((z-start[2])*dx-(x-start[0])*dz)/length,
  ];
  let lo=Infinity, hi=-Infinity;
  for (const box of boxes) {
    if (box.length!==4 || !box.every(p=>Number.isFinite(p.x) && Number.isFinite(p.z)))
      throw Error("Invalid chassis box");
    let poly=box.map(project);
    const half=widthM/2+padM;
    poly=clip(poly,p=>half+p[1]);
    poly=clip(poly,p=>half-p[1]);
    if (!poly.length) continue;
    const stations=poly.map(p=>p[0]);
    const from=Math.max(0,Math.min(...stations)-padM);
    const to=Math.min(length,Math.max(...stations)+padM);
    if (from<=to) {
      lo=Math.min(lo,from);
      hi=Math.max(hi,to);
    }
  }
  return lo<=hi ? {fromM:lo,toM:hi} : null;
}

export function barrierReview(runs,boxes,stepM,radiusM,wheelbaseM) {
  // Per metre of front travel the heading changes by at most 1/wheelbase.
  // Each body point moves at most 1 + radius/wheelbase metres. Every
  // point on a chord is within half a sample of one of its endpoints.
  const padM=stepM/2*(1+radiusM/wheelbaseM);
  return {padM,runs:runs.map(run=>({
    key:run.key,widthM:run.widthM,
    lengthM:Math.hypot(run.end[0]-run.start[0],run.end[2]-run.start[2]),
    sampled:blockedSpan(run,boxes),exclude:blockedSpan(run,boxes,padM),
  }))};
}
