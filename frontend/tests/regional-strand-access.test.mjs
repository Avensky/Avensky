import assert from "node:assert/strict";
import test from "node:test";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import rainbow from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import ground from "../../avenlab-server/src/world/streetGround.json" with {type:"json"};
import { strandStops } from "../src/worldBuilder/roads/strandJunctions.ts";
import { palmJunction } from "../src/worldBuilder/roads/approachPlan.ts";
import { delawareAccess,splitAccess } from "../src/worldBuilder/roads/channelizedAccess.ts";
import { californiaApproach } from "../src/worldBuilder/roads/californiaApproach.ts";
import { samplePalm } from "../src/world/palmAvenue.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { onPalmWest } from "../src/world/palmWest.ts";
import { palmRainbow } from "../src/world/palmRainbow.ts";
import { signalLenses } from "../src/world/palmSignalCycle.ts";
import { strandSignalPlans } from "../src/world/strandSignals.ts";
import { roadSigns } from "../src/world/roadSigns.ts";

function covers([x,,z],triangles) {
  const side=([u,,v],[a,,b])=>(b-v)*(x-u)-(a-u)*(z-v);
  return triangles.some(([a,b,c])=>Math.min(side(a,b),side(b,c),side(c,a))>=-1e-6);
}

test("Delaware separates a right in and right out and keeps its island in the native deck",()=>{
  const {rows,point,length,island}=delawareAccess(west.sections);
  const j=west.junctions.find(j=>j.name==="Delaware");
  assert.equal(j.south,0);
  assert.ok(j.rightOnly);
  assert.equal(palmJunction(j).profile.control,"minor-stop");
  const [a,,b]=rows.at(-1)[0],[x,,z]=rows.at(-1).at(-1);
  assert.ok(Math.abs(Math.hypot(x-a,z-b)-7.9)<1e-6);
  for(const [u] of rows.flat())assert.ok(Math.abs(u-j.x)<=j.half);
  const concrete=rainbow.deck.slice(0,rainbow.asphaltStart);
  for(const p of rows[0])assert.ok(west.sections.some(r=>r[0]===p[0] && r[3]===p[2]));
  for(const s of [2,3,5,7,10,13,16,18])assert.ok(covers(point(s,0),concrete));
  for(let s=0;s<length;s+=.5) {
    const [a,,b]=point(s,0),[x,,z]=point(s,1);
    const half=Math.hypot(x-a,z-b);
    for(const d of [-1,1]) {
      const width=Math.min(half,4.15);
      for(const tire of [-.92,.92]) {
        const p=point(s,d*(1-(width/2+tire)/half));
        assert.ok(covers(p,west.deck),String(p));
        assert.ok(!covers(p,island),String(p));
      }
    }
  }
  assert.throws(()=>splitAccess(rows[0].toReversed(),point(length,0)),/Order the lip/);
});

// Use the installed SW–NE diagonal. A bilinear average can hide a high
// corner under one wheel even when the road centre has enough clearance.
function dryHeight(x,z) {
  for(const p of ground.patches) {
    const u=(x-p.x)/p.step,v=(z-p.z)/p.step;
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    if(i<0||j<0||j+1>=p.rows.length||i+1>=p.rows[j].length)continue;
    const [nw,ne]=p.rows[j].slice(i,i+2),[sw,se]=p.rows[j+1].slice(i,i+2);
    if([nw,ne,sw,se].includes(-32768))continue;
    return (a+b<=1?nw*(1-a-b)+ne*a+sw*b:se*(a+b-1)+sw*(1-a)+ne*(1-b))/100;
  }
  throw Error("No ground grid under the channelized approach");
}

test("Both Delaware turn guides keep four tires on grade around the island and curb returns",()=>{
  const {island}=delawareAccess(west.sections);
  const junction=west.junctions.find(j=>j.name==="Delaware");
  const [enter,leave]=junction.approachGuides;
  assert.equal(enter[0][0],4334);
  assert.equal(leave.at(-1)[0],4286);
  for(const [x,,z] of [enter[0],leave.at(-1)])
    assert.ok(Math.abs(z-samplePalm(west.sections,x)[3]-1.825)<.001);
  for(const [side,[x,,z]] of [[1,enter.at(-1)],[-1,leave[0]]]) {
    assert.ok(Math.abs(x-junction.x-side*1.975)<.001);
    const distance=z-(junction.z-junction.north);
    assert.ok(distance>1.4 && distance<=4);
  }
  for(const path of [enter,leave]) for(const [i,[x,y,z]] of path.entries()) {
    const a=path[Math.max(i-1,0)],b=path[Math.min(i+1,path.length-1)];
    const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
    const dx=(b[0]-a[0])/length,dz=(b[2]-a[2])/length;
    if(i) {
      const step=Math.hypot(x-a[0],z-a[2]);
      assert.ok(step>.95 && step<=1.001);
    }
    for(const axle of [-1.4,1.4]) for(const tire of [-.92,.92]) {
      const u=x+axle*dx-tire*dz,v=z+axle*dz+tire*dx;
      const [,h,c,n,,,,fall]=samplePalm(west.sections,u);
      const ground=v>=n?h-(c-v)*fall:elevation(west.deck,u,v);
      assert.ok(Math.abs(ground-y)<.09,"tire off pavement at "+[u,v]);
      if(v<n)assert.ok(ground-dryHeight(u,v)>.025,"dirt reaches tire at "+[u,v]);
      assert.ok(!covers([u,y,v],island),"tire on island at "+[u,v]);
    }
  }
});

test("California arms project each vehicle head in lane order and skip the bike buffer",t=>{
  const plans=strandSignalPlans(),stops=strandStops.filter(s=>s.control==="signal");
  assert.equal(stops.length,8);
  for(const [i,{centers,lanes,heading:[dx,dz]}] of stops.entries()) {
    const {plan}=plans[i],{site:[x,,z],heads}=plan.masts[0];
    assert.deepEqual(heads.map(h=>h.face),lanes.map(l=>l==="R"?"right":l==="L"?"left":"through"));
    for(const [k,[a,,b]] of centers.entries()) {
      assert.ok((x-a)*dx+(z-b)*dz>6);
      assert.ok(Math.abs((b-z)*dx-(a-x)*dz-heads[k].r)<.001);
    }
    assert.ok(!covers([x,0,z],rainbow.street),"pole in street "+i);
  }
  for(const {plan} of plans.slice(stops.length)){
    const [x,,z]=plan.masts[0].site;
    assert.ok(!onPalmWest(x,z));
  }
  const layers=palmRainbow();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  assert.equal(roadSigns(layers).filter(s=>s.kind==="street").length,plans.length);
  const lenses=layers.flatMap(({geometry})=>signalLenses(geometry));
  for(const site of [4301,4183.635,3948.55]) {
    const heads=plans.filter(p=>p.site===site).flatMap(p=>p.plan.masts.flatMap(m=>m.heads));
    const at=lenses.filter(l=>l.x===site);
    assert.equal(at.length,3*heads.length);
    assert.ok(at.every(l=>l.movement));
  }
  assert.throws(()=>californiaApproach({axis:[0,0],heading:"east",street:"",curb:[0,0,0],lanes:[]}),/bearing/);
});
