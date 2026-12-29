import west from "../../../avenlab-server/src/world/palmWest.json" with { type: "json" };

// Worker, fallback and native room use the same half-open replacement
// rectangles. Never clear a full streaming sector at a junction.
export function supersededWest(x:number,z:number) {
  return west.cut.some(([w,e,n,s])=> x>=w && x<e && z>=n && z<s);
}

const rows=west.sections;
export function westSection(x:number) {
  let lo=0,hi=rows.length-1;
  while(hi-lo>1) {
    const mid=(lo+hi)>>1;
    if(rows[mid][0]<x) lo=mid;
    else hi=mid;
  }
  const a=rows[lo],b=rows[hi],t=Math.min(1,Math.max(0,(x-a[0])/(b[0]-a[0])));
  return a.map((v,i)=>v+(b[i]-v)*t);
}

export function palmWestEarth(x:number,y:number,z:number) {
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
