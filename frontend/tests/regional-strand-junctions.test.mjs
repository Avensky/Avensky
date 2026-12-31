import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import {
  rainbowBend, rowPoint, sideRainbow, strandSideRows, strandStops,
} from "../src/worldBuilder/roads/strandJunctions.ts";
import { onPalmRainbow } from "../src/world/palmRainbow.ts";

const sides=strandSideRows(plan.beach);
const area=(a,b,c)=>(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
function top(mesh,p) {
  let y=-Infinity;
  for(const [a,b,c] of mesh) {
    const det=area(a,b,c),u=area(a,p,c)/det,v=area(a,b,p)/det;
    if(Math.min(u,v,1-u-v)<-1e-5) continue;
    y=Math.max(y,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
  }
  return y;
}
function paved(p,tolerance=.025) {
  const y=top(plan.street,p);
  assert.ok(Math.abs(y-p[1])<tolerance,"missing surface or height error at "+p);
  assert.ok(top(plan.deck,p)<y+.01,"raised walk in traffic at "+p);
  assert.ok(onPalmRainbow(p[0],p[2]),"view mask did not follow road at "+p);
}

test("The signed skew approaches keep traffic separate from the cycle buffer",()=>{
  const arms=name=>strandStops.filter(s=>s.junction===name);
  const nb=arms("Rainbow").find(s=>s.dir==="NB");
  assert.deepEqual(nb.lanes,["L","T","T","R"]);
  assert.deepEqual(arms("Rainbow").find(s=>s.road==="Rainbow").lanes,["L","LTR"]);
  assert.deepEqual(arms("Rainbow").find(s=>s.dir==="SB").lanes,["L","T","T"]);
  const {cuts}=nb.markings;
  assert.ok(cuts[3][0]-cuts[2][1]>1.79);
  assert.ok(arms("7th").every(s=>s.provisional));
  assert.deepEqual(arms("7th").filter(s=>!s.crosswalk).map(s=>s.dir),["EB"]);
  assert.ok(arms("Palm7th").every(s=>s.control==="unverified"));
  for(const s of strandStops) {
    assert.equal(s.centers.length,s.lanes.length);
    assert.equal(s.markings.cuts.length,s.lanes.length);
    const [x,z]=s.heading;
    for(const [i,a] of s.centers.entries()) {
      if(!i) continue;
      const b=s.centers[i-1];
      assert.ok(x*(a[2]-b[2])-z*(a[0]-b[0])>3,"lane order or width");
    }
  }
});

test("The full Old Palm to Rainbow link follows its curved side street without gaps",()=>{
  assert.equal(sides.rainbow[0].extra,1);
  assert.equal(sides.rainbow.at(-1).extra,0);
  for(const rows of [sides.rainbow,sides.north,sides.south,sides.access]) {
    for(let i=1;i<rows.length;i++) {
      for(const t of [.12,.37,.65,.88]) {
        const a=rowPoint(rows[i-1],t), b=rowPoint(rows[i],t);
        for(const f of [.08,.5,.94]) paved(a.map((n,k)=>n+(b[k]-n)*f));
      }
    }
  }
  for(const d of [-3.3,0,3.3]) {
    for(const sign of [-1,1]) for(let i=9;i<=16;i++) paved(sideRainbow(sign*i,d));
  }
});

test("Only the driveways interrupt the new deck and both turning bays have pavement",()=>{
  for(const s of [-27,-19,-12,-4,0,6,11,18,24]) {
    for(const d of [-10.7,-9.25]) paved(rainbowBend.at(s,d));
    if(s<0) for(const d of [9.35,11.15]) paved(rainbowBend.at(s,d));
  }
  for(const x of [4178,4181,4184,4189]) for(let z=14652;z<=14664;z+=.5) {
    const p=[x,6.06,z];
    paved(p,.04);
  }
});
