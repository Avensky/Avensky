import west from "../../../avenlab-server/src/world/palmWest.json" with { type: "json" };

import walks from "../../../avenlab-server/src/world/palmWalks.json" with { type: "json" };
import streets from "../../../avenlab-server/src/world/palmStreets.json" with { type: "json" };

import { streetBlockKey, streetBlockSize, streetBlockReach } from "../worldBuilder/roads/streetBlockStream.ts";

const cuts=[...west.cut,...streets.cut];
const routes=[...streets.roads,...streets.links].map(({rows},i)=>({
  rows,east:i>=streets.roads.length,
  min:Math.min(...rows.map(r=>r[1]-r[3]))-3, max:Math.max(...rows.map(r=>r[1]+r[3]))+3,
}));

// Warm only the regional index. Actual meshes use the smaller, circular
// window. Allow for a whole boundary block and the rounded focus.
const bounds=routes.map(({rows,east,min,max})=>{
  const a=rows[0][0],b=rows[rows.length-1][0];
  return east ? [a,b,min,max] : [min,max,a,b];
});
const westEdge=Math.min(...bounds.map(b=>b[0])), eastEdge=Math.max(...bounds.map(b=>b[1]));
const northEdge=Math.min(...bounds.map(b=>b[2])), southEdge=Math.max(...bounds.map(b=>b[3]));
export function nearPalmStreetBlocks(x:number,z:number) {
  const pad=streetBlockSize+streetBlockReach+32;
  return x>=westEdge-pad && x<=eastEdge+pad && z>=northEdge-pad && z<=southEdge+pad;
}

function streetLevel(x:number,z:number,shoulder:number,owner?:(x:number,z:number)=>void) {
  let level=Infinity;
  if(x<4480 || x>7371 || z<14200 || z>15530) return level;
  for (const {rows,east,min,max} of routes) {
    const s=east?x:z, d=east?z:x;
    if(d<min || d>max || s<rows[0][0]-.0005 || s>rows[rows.length-1][0]+.0005) continue;
    let lo=0,hi=rows.length-1;
    while(hi-lo>1) {
      const mid=(lo+hi)>>1;
      if(rows[mid][0]<s) lo=mid;
      else hi=mid;
    }
    const a=rows[lo],b=rows[hi],t=(s-a[0])/(b[0]-a[0]);
    const at=(k:number)=>a[k]+t*(b[k]-a[k]);
    if(Math.abs(d-at(1))<=at(3)+shoulder && at(2)<level) {
      level=at(2);
      if(owner) {
        const station=(a[0]+b[0])/2,center=(a[1]+b[1])/2;
        owner(east?station:center,east?center:station);
      }
    }
  }
  return level;
}

// A panel straddling a cell boundary still has only one owner. Look up
// its midpoint, never the cell directly below the camera or wheel.
export function palmStreetKeyAt(x:number,z:number):string|null {
  let id:string|null=null;
  streetLevel(x,z,.001,(u,v)=>{id="palm-streets:"+streetBlockKey(u,v);});
  return id;
}

export function onPalmStreet(x:number,z:number) {
  return Number.isFinite(streetLevel(x,z,.001));
}

// Worker, fallback and native room use the same half-open replacement
// rectangles. Never clear a full streaming sector at a junction.
export function supersededWest(x:number,z:number) {
  return cuts.some(([w,e,n,s])=> x>=w && x<e && z>=n && z<s);
}

const rows=west.sections;
function section(rows:number[][],x:number) {
  let lo=0,hi=rows.length-1;
  while(hi-lo>1) {
    const mid=(lo+hi)>>1;
    if(rows[mid][0]<x) lo=mid;
    else hi=mid;
  }
  const a=rows[lo],b=rows[hi],t=Math.min(1,Math.max(0,(x-a[0])/(b[0]-a[0])));
  return a.map((v,i)=>v+(b[i]-v)*t);
}

export function westSection(x:number) {
  return section(rows,x);
}

// Mirror the native trim on each independent sidewalk run. Only lower
// terrain under the actual strip, preserving road and underpass grades.
export function walkEarth(x:number,y:number,z:number) {
  if(x<4198 || x>7159 || z<14520 || z>14765) return y;
  const station=Math.fround(x);
  for(const run of walks.rows) {
    if(station<Math.fround(run[0][0]) || station>Math.fround(run[run.length-1][0])) continue;
    const [,h,n,s]=section(run,x);
    if(z>=n-.2 && z<=s+.2) return Math.min(y,h-.35);
  }
  for(const lot of walks.lots) for(const [w,e,n,s,h] of lot.cuts)
    if(station>=Math.fround(w) && station<=Math.fround(e) && z>=Math.fround(n) && z<=Math.fround(s))
      y=Math.min(y,h);
  for(const {cut:[w,e,n,s,h]} of walks.corners)
    if(x>=Math.fround(w) && x<=Math.fround(e) && z>=Math.fround(n) && z<=Math.fround(s))
      y=Math.min(y,h);
  return y;
}

export function palmWestEarth(x:number,y:number,z:number) {
  y=Math.min(y,streetLevel(x,z,3)-.58);
  if(x<4150 || x>6530 || z<14520 || z>14765) return y;
  if(x>=Math.fround(rows[0][0]) && x<=Math.fround(rows[rows.length-1][0])) {
    const [,h,,n,s]=westSection(x);
    if(z>=n-2 && z<=s+2) y=Math.min(y,h-.5);
  }
  for(const [w,e,n,s,h] of west.armCuts) {
    if(x>=Math.fround(w) && x<=Math.fround(e) && z>=Math.fround(n) && z<=Math.fround(s))
      y=Math.min(y,h);
  }
  return y;
}
