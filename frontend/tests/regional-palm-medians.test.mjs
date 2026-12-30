import { westShift } from "../src/worldBuilder/roads/palmWest.ts";
import assert from "node:assert/strict";
import test from "node:test";
import medians from "../../avenlab-server/src/world/palmMedians.json" with { type:"json" };
import west from "../../avenlab-server/src/world/palmWest.json" with { type:"json" };
import { intersectionMedians, pocketFactor, fitTurnPockets } from "../src/worldBuilder/roads/intersectionMedian.ts";
import { buildPalmMedians, palmDivider, palmPocket } from "../src/worldBuilder/roads/palmMedians.ts";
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

test("A short block bounds opposing pockets and the missing arm never grants a turn",()=>{
  const cross=(x,north=40)=>({x,half:7,north,south:40,turnBay:true});
  const twoWay={forward:3,backward:3};
  const fitted=fitTurnPockets([cross(80),cross(0),cross(140,0)],twoWay,47,6.4);
  assert.deepEqual(fitted.map(j=>[j.forward,j.backward]),[[47,40],[40,0],[0,47]]);
  const oneWay=fitTurnPockets([cross(0)],{forward:0,backward:2},47,6.4);
  assert.equal(pocketFactor(oneWay,-18,1),0);
  assert.equal(pocketFactor(oneWay,18,-1),1);
});

test("Palm uses a bare Saturn-width return, full turn lane and direction-specific T approaches",t=>{
  const layers=palmMedians(),plants=plantPlacements(layers);
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const site=x=>medians.beds.findIndex(rows=>rows[0][0]<=x && x<=rows.at(-1)[0]);
  let lefts=0;
  for(const j of west.junctions)for(const d of [-1,1]) {
    if(j.name==="Saturn" && d<0)continue; // Separate I-5 double left.
    const enabled=j.half>=7 && (d<0?j.south:j.north)>0;
    const x=j.x-d*24, [,,c]=westSection(x);
    assert.equal(palmPocket(x,d),Number(enabled),j.name+" "+d);
    if(!enabled)continue;
    lefts++;
    const bed=site(x),rows=medians.beds[bed];
    const [,,n,,s]=samplePalm(rows,x);
    assert.ok(Math.abs(s-n-.75)<.001,j.name+" curb width");
    const inside=c+d*(3.3+(d<0?westShift(x):0));
    assert.ok(Math.abs((inside-palmDivider(x,c,d))*d-.26-3.55)<.001);
    for(const [k,row] of rows.slice(1).entries()) {
      const dist=(j.x-(rows[k][0]+row[0])/2)*d;
      if(dist>0 && dist<47)assert.ok(medians.concrete[bed][k],j.name+" bare taper");
    }
    for(const p of plants) {
      const dist=(j.x-p.x)*d;
      if(dist>0)assert.ok(dist-p.radius>=47,j.name+" vegetation in turn at "+p.x);
    }
  }
  assert.equal(lefts,9);
  assert.ok(medians.concrete[site(6540)].every(Boolean));
  assert.ok(plants.some(p=>p.kind==="palm" && p.x>4942 && p.x<4998));
});
