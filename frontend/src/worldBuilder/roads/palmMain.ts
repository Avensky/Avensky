import { abutmentFill } from "./bridgeApproach.ts";

// One measured profile for the client and native collision patches.
// Stations increase southward. The drive guide goes the other way.
type Pt = number[];
const north=13205.387, south=14105.387;
const split=13505.387, nose=13465.387;
const bridge=[13805.387,13895.387], slab=1.1, tie=10;
const round=(x:number)=>+x.toFixed(5);
const ease=(t:number)=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);

// Fit through the intact signed sections. The old narrow bridge strips
// lose three lanes, and the tiles at the southern dip lose almost all of
// the outside lane. Ease the approach grades across those missing spans.
// [station, axis, height, horizontal tangent, vertical tangent]
const survey=[
  [north,6930.30,6.161,.127,-.0023],
  [13275,6939.15,5.89,.127,-.006],
  [13400,6955.04,4.85,.123,-.005],
  [13465,6962.65,4.70,.112,.001],
  [13600,6977.74,5.18,.113,.0039],
  [13720,6993.58,5.75,.14,.008],
  [13832,7007.82,9.15,.125,0],
  [13950,7024.90,6.25,.153,-.004],
  [14030,7036.26,5.72,.121,-.002],
  [south,7044.84,5.847,.09345,-.005],
];
function profile(z:number) {
  const i=Math.max(1,survey.findIndex(a=>a[0]>=z));
  const a=survey[i-1],b=survey[i],length=b[0]-a[0], t=(z-a[0])/length;
  const fit=(k:number)=>a[k]+(b[k]-a[k])*ease(t)+length*t*(1-t)*((1-t)*a[k+2]-t*b[k+2]);
  return [fit(1),fit(2)];
}

export function buildPalmMain(crown:Pt[][]) {
  if(crown[0][0]!==-8.95 || crown.at(-1)?.[0]!==8.95) throw Error("Missing Palm crown");
  const deck:Pt[][]=[],soil:Pt[][]=[],cut:Pt[]=[],rows:Pt[]=[],route:Pt[]=[];
  // Rightmost lane stays continuous. The extra weaving width at Palm
  // settles into a regular lane, then opens a striped gore over 40 m.
  // At the nose the two paved shoulders just touch. Only beyond the
  // nose can the ramp rise independently of the freeway.
  for(let i=0;i<=180;i++) {
    const z=round(north+5*i),[x,y]=profile(z);
    const inset=1.09*(1-ease((z-north)/80));
    const weave=ease((z-(south-110))/110);
    const bend=2.65*ease((split-z)/200)/ease(.2);
    const left=x-8.95+inset, right=x+8.95-inset;
    const inner=Math.max(right,x+7.3+bend-1);
    const outer=x+12.95+1.4*weave+bend;
    const ramp=y+4.45*ease((nose-z)/220)+(crown.at(-1)![1]-survey.at(-1)![2])*ease((z-south+20)/20);
    rows.push([z,left,right,y,inner,outer,ramp,x].map(round));
    route.push([x+9.125+bend+1.575*weave,ramp,z].map(round));
    // Keep the signed southbound carriageway and its paint. Limit each
    // road replacement to the footprint of one northbound cell row.
    if(i%2===0 && i>0) cut.push([round(rows[i-2][7]-11.75),round(x+12.5),rows[i-2][0],z]);
  }
  route.reverse();
  const join=(faces:Pt[][],a:Pt[],b:Pt[])=>{
    for(let j=1;j<a.length;j++) {
      if(b[j][0]>b[j-1][0]) faces.push([a[j-1],b[j-1],b[j]]);
      if(a[j][0]>a[j-1][0]) faces.push([a[j-1],b[j],a[j]]);
    }
  };
  function through([z,left,right,y,,,,x]:Pt) {
    if(z<south-20 && z>north+25) return [[left,y,z],[right,y,z]];
    if(z<=north+25) {
      const blend=1-ease((z-north)/25);
      return [[left,round(y-.115*blend),z],[x,y,z],[right,round(y-.119*blend),z]];
    }
    return crown.map(([d,h])=>[round(x+d),round(y+(h-survey.at(-1)![2])*ease((z-south+20)/20)),z]);
  }
  function exit([z,,,,west,east,h]:Pt) {
    return [[west,h,z],[east,h,z]];
  }
  function banks([z,l,r,y,w,e,h]:Pt) {
    const bearing=Math.max(bridge[0]-z,z-bridge[1]);
    const depth=.075+(slab-.075)*ease(1-bearing/tie);
    return [
      // Continue below the opposite shoulder where median earth tiles
      // are absent. Keep the bank under the lower southbound dip.
      [[l-12,y-4.8,z],[l,y-depth,z]],
      [[r,y-.075,z],[(w+r)/2,y-.075-Math.min(1.55,(w-r)*.13),z],[w,h-.075,z]],
      [[e,h-depth,z],[e+4,h-depth-.245,z],[e+16,h-3.2,z]],
    ].map(line=>line.map(p=>p.map(round)));
  }
  const flat=([z,l,r,y]:Pt)=>[[l,y,z],[r,y,z]];
  // Close the formation behind each bearing. Both banks and the
  // full-width earth seat meet the underside of the slab at the joint.
  const bed=([z,l,,y,,e]:Pt)=>{
    const d=Math.max(bridge[0]-z,z-bridge[1]);
    const h=round(y-slab+(slab-.4)*ease(d/tie));
    return [[l,h,z],[e,h,z]];
  };
  for(let i=1;i<rows.length;i++) {
    const a=rows[i-1],b=rows[i];
    const section=b[0]<=north+25 || a[0]>=south-20 ? through : flat;
    join(deck,section(a),section(b));
    join(deck,exit(a),exit(b));
    if(a[0]>=bridge[0] && b[0]<=bridge[1]) continue;
    if(a[0]>=bridge[0]-tie && b[0]<=bridge[1]+tie) join(soil,bed(a),bed(b));
    const lo=banks(a),hi=banks(b);
    for(let j=0;j<lo.length;j++) join(soil,lo[j],hi[j]);
  }
  for(const [i,joint] of bridge.entries()) {
    const dir=i ? -1 : 1;
    const approach=rows.filter(([z])=>dir*(z-joint)>=0 && dir*(z-joint)<=tie);
    if(i) approach.reverse();
    soil.push(...abutmentFill(approach.map(([z,l,,y,,e])=>[z,l,e,y,2.8,2.7]),slab));
  }
  return {split,nose,bridge,slab,tie,rows,route,cut,deck,soil};
}
