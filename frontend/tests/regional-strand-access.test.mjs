import assert from "node:assert/strict";
import test from "node:test";
import west from "../../avenlab-server/src/world/palmWest.json" with {type:"json"};
import rainbow from "../../avenlab-server/src/world/palmRainbow.json" with {type:"json"};
import ground from "../../avenlab-server/src/world/streetGround.json" with {type:"json"};
import { strandStops } from "../src/worldBuilder/roads/strandJunctions.ts";
import { palmJunction } from "../src/worldBuilder/roads/approachPlan.ts";
import { delawareAccess,splitAccess } from "../src/worldBuilder/roads/channelizedAccess.ts";
import { californiaApproach } from "../src/worldBuilder/roads/californiaApproach.ts";
import { avenueBrush, palmLampSites, samplePalm } from "../src/world/palmAvenue.ts";
import { californiaSignals } from "../src/world/californiaSignals.ts";
import { elevation } from "../src/world/palmNorthGarden.ts";
import { onPalmWest } from "../src/world/palmWest.ts";
import { palmRainbow } from "../src/world/palmRainbow.ts";
import { palmAspect, palmOffset, signalLenses } from "../src/world/palmSignalCycle.ts";
import { strandSignalPlans, strandSignals } from "../src/world/strandSignals.ts";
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

const stops=strandStops.filter(s=>s.control==="signal");
const north75=stops.find(s=>s.junction==="7th" && s.road==="75" && s.dir==="NB");

test("California arms project the overhead heads in lane order and skip the bike buffer",t=>{
  const plans=strandSignalPlans();
  assert.equal(stops.length,12);
  for(const [i,{junction,centers,lanes,heading:[dx,dz]}] of stops.entries()) {
    if(junction==="Palm7th")continue;
    const {plan}=plans[i],{site:[x,,z],heads}=plan.masts[0];
    const projected=stops[i]===north75?[0,2]:centers.map((_,j)=>j);
    const overhead=heads.filter(h=>!h.low);
    assert.deepEqual(overhead.map(h=>h.face),projected.map(j=>lanes[j]==="R"?"right":lanes[j]==="L"?"left":"through"));
    for(const [k,j] of projected.entries()) {
      const [a,,b]=centers[j];
      assert.ok((x-a)*dx+(z-b)*dz>6);
      assert.ok(Math.abs((b-z)*dx-(a-x)*dz-overhead[k].r)<.001);
    }
    assert.ok(!covers([x,0,z],rainbow.street),"pole in street "+i);
  }
  for(const {plan} of plans.slice(stops.length)){
    const [x,,z]=plan.masts[0].site;
    assert.ok(!onPalmWest(x,z));
  }
  const layers=palmRainbow();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const lamps=plans.flatMap(p=>p.plan.masts).filter(m=>m.lamp);
  assert.equal(roadSigns(layers).filter(s=>s.kind==="street").length,lamps.length);
  assert.equal(roadSigns(layers).filter(s=>s.kind==="no-left-or-u").length,1);
  const lenses=layers.flatMap(({geometry})=>signalLenses(geometry));
  for(const site of [4301,4183.635,3948.55]) {
    const heads=plans.filter(p=>p.site===site).flatMap(p=>p.plan.masts.flatMap(m=>m.heads));
    const at=lenses.filter(l=>l.x===site);
    assert.equal(at.length,3*heads.length);
    assert.ok(at.every(l=>l.movement));
  }
  assert.throws(()=>californiaApproach({axis:[0,0],heading:"east",street:"",curb:[0,0,0],lanes:[]}),/bearing/);
});

test("SR-75 northbound at 7th has two circular heads, one low repeater and no left or U-turn",t=>{
  assert.deepEqual(north75.lanes,["T","T","T","R"]);
  assert.deepEqual(north75.forbidden,["left","u-turn"]);
  const {site,plan}=strandSignalPlans()[stops.indexOf(north75)];
  const [{site:[x,y,z],heads}]=plan.masts;
  assert.equal(plan.masts.length,1);
  assert.equal(heads.length,3);
  assert.deepEqual(heads[2],{r:0,face:"through",low:true});
  const g=avenueBrush();
  californiaSignals(g,site,plan);
  const layers=g.finish();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  const lenses=layers.flatMap(({geometry})=>signalLenses(geometry));
  assert.equal(lenses.length,9);
  assert.ok(lenses.every(l=>l.main && l.movement==="through" && l.x===4183.635));
  assert.equal(palmLampSites(layers).length,1);
  const [dx,dz]=north75.heading;
  const signs=roadSigns(layers);
  const blade=signs.find(s=>s.kind==="street" && s.color==="blue" && s.text==="7th St");
  const turn=signs.find(s=>s.kind==="no-left-or-u");
  function offset({position:[u,h,v],yaw}) {
    assert.ok(h>y+5.5);
    assert.ok(Math.sin(yaw)*dx+Math.cos(yaw)*dz<-.999);
    return (v-z)*dx-(u-x)*dz;
  }
  assert.ok(offset(turn)>heads[0].r+.9 && offset(turn)<heads[1].r-.9);
  assert.ok(offset(blade)>heads[1].r+1.7 && offset(blade)<-1.4);
});

test("Old Palm at 7th shares four low corner signals across two phases, separate from SR-75",t=>{
  const plans=strandSignalPlans(),site=4183.65;
  const sockets=new Set(),street=[...rainbow.street,...rainbow.deck.slice(rainbow.asphaltStart)];
  for(const [i,{junction,road,heading:[dx,dz],left:[a,,b]}] of stops.entries()) {
    if(junction!=="Palm7th")continue;
    assert.equal(plans[i].site,site);
    const {masts}=plans[i].plan;
    assert.deepEqual(masts.map(m=>m.lamp),[false,road==="Palm"]);
    for(const [k,m] of masts.entries()) {
      const [x,y,z]=m.site;
      sockets.add(String(m.site));
      assert.equal(m.span,0);
      assert.deepEqual(m.heads,[{r:0,face:"through",low:true}]);
      assert.ok((x-a)*dx+(z-b)*dz>6);
      assert.ok(((z-b)*dx-(x-a)*dz)*(k?1:-1)>0);
      for(const u of [-.25,.25]) for(const v of [-.25,.25])
        assert.ok(!covers([x+u,y,z+v],street),"base on roadway at "+m.site);
    }
  }
  assert.equal(sockets.size,4);
  // A near post can mask the opposite far signal as the road narrows.
  // Check the view from each Palm lane at the middle of the queue.
  const approaches=stops.filter(s=>s.junction==="Palm7th" && s.road==="Palm");
  for(const approach of approaches) {
    const far=plans[stops.indexOf(approach)].plan.masts;
    const other=approaches.find(s=>s!==approach);
    const near=plans[stops.indexOf(other)].plan.masts;
    for(const [x,,z] of approach.centers) {
      const eye=x-9*approach.heading[0];
      for(const {site:[a,,b]} of far) for(const {site:[u,,v]} of near)
        assert.ok(Math.abs(z+(b-z)*(u-eye)/(a-eye)-v)>.65,"signal sight line at "+approach.dir);
    }
  }
  const g=avenueBrush(),bases=[],posts=[];
  const post=g.post;
  g.post=(layer,x,y,z,r,h)=>{
    if(z>14630 && Math.abs(x-site)<10) {
      if(r===.25)bases.push([x,z]);
      if(r===.085)posts.push(h);
    }
    post(layer,x,y,z,r,h);
  };
  strandSignals(g);
  const layers=g.finish();
  t.after(()=>layers.forEach(({geometry})=>geometry.dispose()));
  assert.equal(bases.length,4);
  assert.equal(posts.filter(h=>h<4.1).length,2);
  const lamps=palmLampSites(layers).filter(p=>p.z>14630 && Math.abs(p.x-site)<10);
  assert.equal(lamps.length,2);
  for(const {x,z} of lamps)assert.ok(roadSigns(layers).some(s=>s.text==="7th St" && s.color==="blue" &&
    Math.hypot(s.position[0]-x,s.position[2]-z)<.3));
  const lenses=layers.flatMap(({geometry})=>signalLenses(geometry)).filter(l=>l.x===site);
  assert.equal(lenses.length,24);
  assert.ok(lenses.every(l=>!l.movement));
  for(const main of [true,false]) {
    assert.equal(lenses.filter(l=>l.main===main).length,12);
    assert.equal(palmAspect(site,main,palmOffset(site)+8),main?"green":"red");
    assert.equal(palmAspect(site,main,palmOffset(site)+58),main?"red":"green");
  }
});
