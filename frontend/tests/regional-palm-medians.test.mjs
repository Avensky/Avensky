import assert from "node:assert/strict";
import test from "node:test";
import medians from "../../avenlab-server/src/world/palmMedians.json" with { type:"json" };
import west from "../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import { intersectionMedians, pocketFactor } from "../src/worldBuilder/roads/intersectionMedian.ts";
import { buildPalmMedians, palmDivider } from "../src/worldBuilder/roads/palmMedians.ts";
import { avenueGrade, avenueLanes, samplePalm } from "../src/world/palmAvenue.ts";
import { palmMedians } from "../src/world/palmMedians.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";
import { westSection } from "../src/world/palmWestSurface.ts";

test("Median builder merges openings, omits short remnants, follows grade and tapers only the approaching side",()=>{
  const spec={
    from:0,to:100,riser:.16,limits:()=>[-3,3],grade:(x,z)=>1+.03*x-.02*z,
    openings:[{x:32,half:6},{x:20,half:9},{x:90,half:5},{x:0,half:2}],
  };
  const beds=intersectionMedians(spec);
  assert.deepEqual(beds.map(b=>[b[0][0],b.at(-1)[0]]),[[2,11],[38,85]]);
  for(const bed of beds) {
    for(const row of [bed[0],bed.at(-1)]) assert.ok(Math.abs(row[4]-row[2]-.4)<.001);
    for(const [x,y,n,h,s] of bed) {
      assert.ok(Math.abs(y-spec.grade(x,n)-.16)<.001);
      assert.ok(Math.abs(h-spec.grade(x,s)-.16)<.001);
    }
  }
  const turn=[{x:100,half:8,pocket:47}];
  for(const dir of [-1,1]) {
    assert.equal(pocketFactor(turn,100-dir*48,dir),0);
    assert.equal(pocketFactor(turn,100-dir*40.5,dir),.5);
    assert.equal(pocketFactor(turn,100-dir*20,dir),1);
    assert.equal(pocketFactor(turn,100+dir*20,dir),0);
  }
  for(const bad of [{from:100},{riser:0},{openings:[{x:5,half:0}]},
    {limits:()=>[1,1.2]},{grade:()=>NaN}])
    assert.throws(()=>intersectionMedians({...spec,...bad}));
});

test("The median bake matches road edges, crosswalk openings and both BRZ axles through the beach turn",()=>{
  assert.deepEqual(buildPalmMedians(),medians);
  const {beds}=medians;
  assert.ok(beds.some(b=>b[0][0]>6515));
  for(const {x,half} of [...west.junctions,{x:4301,half:22.6}]) {
    for(const bed of beds)
      assert.ok(bed.at(-1)[0]<=x-half-6.399 || bed[0][0]>=x+half+6.399);
  }
  for(const bed of beds) for(const [x,y,n,h,s] of bed) {
    assert.ok(Math.fround(n)<Math.fround(s));
    const [,level,c,,,,,slope]=westSection(x);
    const {mn,ms}=avenueLanes(x);
    const left=x<6515?palmDivider(x,c,-1):mn;
    const right=x<6515?palmDivider(x,c,1):ms;
    assert.ok(n>=left-.001 && s<=right+.001,"median in lane at "+x);
    for(const [z,top] of [[n,y],[s,h]]) {
      const ground=x<6515?level-Math.abs(c-z)*slope:avenueGrade(x,z);
      assert.ok(Math.abs(top-ground-.14)<.001);
    }
  }
  for(const path of Object.values(west.routes)) for(let i=1;i<path.length;i++) {
    const [x,,z]=path[i-1],[u,,v]=path[i],length=Math.hypot(u-x,v-z);
    for(let t=0;t<=length;t+=.4) for(const axle of [-1.3,1.3]) for(const side of [-.82,.82]) {
      const a=x+((u-x)*(t+axle)-(v-z)*side)/length;
      const b=z+((v-z)*(t+axle)+(u-x)*side)/length;
      const bed=beds.find(r=>r[0][0]<=a && r.at(-1)[0]>=a);
      if(!bed) continue;
      const [,,n,,s]=samplePalm(bed,a);
      assert.ok(b<n-.15 || b>s+.15,"tire touches median at "+a);
    }
  }
});

test("Median plants repeat deterministically and every root sits on its raised bed",t=>{
  const a=palmMedians(),b=palmMedians();
  t.after(()=>[...a,...b].forEach(({geometry})=>geometry.dispose()));
  const plants=plantPlacements(a);
  // Probe the actual rendered soil, without counting the trunk triangles
  // in the plant brush's separate material batch as a supporting face.
  const soil=a.find(({layer})=>layer===13).geometry.getAttribute("position");
  const p=i=>[soil.getX(i),soil.getY(i),soil.getZ(i)],faces=[];
  for(let i=0;i<soil.count;i+=3) faces.push([p(i),p(i+1),p(i+2)]);
  assert.deepEqual(plants,plantPlacements(b));
  assert.deepEqual(new Set(plants.map(p=>p.kind)),new Set(["palm","flower","bush","agave"]));
  for(const {x,y,z,kind,radius} of plants) {
    const bed=medians.beds.find(r=>x>=r[0][0]+9 && x<=r.at(-1)[0]-9);
    assert.ok(bed,"unsupported planting at "+x);
    const [,a,n,b,s]=samplePalm(bed,x);
    assert.ok(z-radius>n && z+radius<s,"plant overhang at "+x);
    assert.ok(Math.abs(y-(a+(b-a)*(z-n)/(s-n)))<.001);
    assert.ok(Math.abs(y-elevation(faces,x,z))<.001,"root off rendered bed at "+x);
    if(kind==="palm") {
      assert.ok(s-n>5.8);
      assert.ok(x>=bed[0][0]+21 && x<=bed.at(-1)[0]-21);
    }
  }
});
