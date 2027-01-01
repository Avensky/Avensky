import assert from "node:assert/strict";
import test from "node:test";
import plan from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import {
  rainbowBend, rowPoint, seventhBend, sideRainbow, strandSideRows, strandStops,
} from "../src/worldBuilder/roads/strandJunctions.ts";
import { strandEntry } from "../src/worldBuilder/roads/strandEntry.ts";
import { buildPalmGrid } from "../src/worldBuilder/roads/palmGrid.ts";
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
  assert.deepEqual(arms("7th").filter(s=>!s.crosswalk).map(s=>[s.road,s.dir]),[["75","SB"]]);
  assert.ok(arms("Palm7th").every(s=>s.control==="signal" && s.crosswalk));
  assert.deepEqual(arms("Palm7th").find(s=>s.dir==="EB").lanes,["L","R"]);
  for(const s of strandStops) {
    assert.equal(s.centers.length,s.lanes.length);
    assert.equal(s.markings.cuts.length,s.lanes.length);
    const [x,z]=s.heading;
    for(const [i,a] of s.centers.entries()) {
      if(!i) continue;
      const b=s.centers[i-1];
      const width=x*(a[2]-b[2])-z*(a[0]-b[0]);
      assert.ok(s.road==="7th"?width>=3:width>3,"lane order or width");
    }
  }
});

test("7th keeps auxiliary movements and restrictions local to the correct approach",()=>{
  const {stops}=buildPalmGrid().approaches;
  const main=stops.filter(s=>s.junction==="7th" && s.road==="75");
  assert.deepEqual(main.map(s=>[s.dir,s.auxiliary,s.forbidden]),
    [["SB","exit",[]],["NB","right",["left","u-turn"]]]);
  for(const s of main) {
    assert.deepEqual(s.lanes,["T","T","T","R"]);
    assert.equal(s.provisional,false);
    assert.equal(s.bounds.length,4);
    assert.ok(s.bounds.every(([l,r],i)=>r-l>=3-1e-9 && (!i || s.bounds[i-1][1]===l)));
  }
  const north=main.find(s=>s.dir==="NB");
  for(const [x,,z] of plan.edge.filter(r=>r[0]>=4194 && r[0]<=4204))
    assert.ok(seventhBend.offset(x,z)-north.bounds[3][1]>1.2,"pinched bike shoulder");
  // The original through paths stay clear of the new turn lane, even at
  // the skew crossing. Lane zero is the outside route in the native test.
  for(const lane of [0,1]) {
    const [a,b]=north.bounds[2-lane];
    const samples=strandEntry(lane).filter(([x])=>x>=4146 && x<=4215.635);
    assert.ok(samples.length>30);
    for(const [x,,z] of samples) {
      const v=seventhBend.offset(x,z);
      assert.ok(v>a+1 && v<b-1,"through guide on stripe or auxiliary at "+x);
    }
  }
  assert.equal(stops.filter(s=>s.forbidden.length).length,1);
  assert.ok(stops.some(s=>s.junction==="Rainbow" && s.dir==="NB" && s.lanes[0]==="L"));
});

test("The 12 m connector fits two lanes in each direction on the existing ramp",()=>{
  const link=strandStops.filter(s=>s.road==="7th" &&
    (s.junction==="7th"?s.dir==="NB":s.dir==="SB"));
  assert.deepEqual(link.map(s=>s.lanes),[["L","TR"],["T","R"]]);
  for(const {markings:{surface,cuts}} of link) {
    assert.deepEqual(cuts,[[0,3],[3,6]]);
    // Native 7th ends on a slanted lip. Test the fitted extension from
    // there to the crosswalk, including the lane boundaries.
    for(const d of [.15,1.5,3,4.5,5.85]) {
      for(const u of [-2,0,1.5,3]) {
        const p=surface(u,d);
        if(p[2]>=14632)paved(p,.006);
      }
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
