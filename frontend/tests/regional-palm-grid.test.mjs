import assert from "node:assert/strict";
import test from "node:test";
import {buildPalmGrid} from "../src/worldBuilder/roads/palmGrid.ts";
import {gridCrossings} from "../src/worldBuilder/roads/palmGridLinks.ts";
import trace from "../src/worldBuilder/roads/palmGridTrace.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import {onPalmStreet} from "../src/world/palmWestSurface.ts";
import {samplePalm} from "../src/world/palmAvenue.ts";

const grid=edits=>Object.fromEntries(buildPalmGrid(edits).segments.map(s=>[s.id,s]));
const first="saturn-palm-donax", next="saturn-donax-coronado", north="saturn-plaza-palm";
const choice={forward:2,backward:1,center:true,verified:false};

test("Saturn propagates only south of Palm, preserving locks and separating turn storage",()=>{
  const base=grid(),changed=grid({[first]:choice});
  assert.deepEqual(base[first].lanes,{forward:2,backward:2,center:false});
  assert.deepEqual(base[north].lanes,{forward:2,backward:2,center:false});
  assert.deepEqual(changed[north],base[north]);
  assert.equal(changed[next].suggestedFrom,first);
  assert.equal(changed[next].source,"inherited");
  assert.deepEqual(changed[next].section,changed[first].section);
  assert.equal(changed[next].section.forward.length,2);
  assert.ok(changed[next].section.turn<changed[next].section.forward[0]);
  assert.equal(changed[first].source,"selected");
  const locked=grid({[next]:{...choice,verified:true,forward:1},[first]:choice});
  assert.equal(locked[next].source,"verified");
  assert.deepEqual(locked[next].lanes,base[next].lanes);
  assert.deepEqual(grid(),base);
});

test("Unknown, impossible and reversed ramp counts fail before export",()=>{
  for(const bad of [{noStreet:choice},{[first]:{...choice,forward:-1}},{[first]:{...choice,backward:0}},
    {exitCoronadoNB:choice},{beach:choice},{[next]:{...choice,verified:1}},{[next]:{...choice,forward:2.3}}])
    assert.throws(()=>buildPalmGrid(bad));
  const g=grid({exitCoronadoSB:{...choice,center:false,backward:0}});
  assert.equal(g.exitCoronadoSB.section.backward.length,0);
  assert.deepEqual(g.exitCoronadoNB.lanes,{forward:1,backward:0,center:false});
  assert.equal(g.exitPalmSB.lanes,null);
  assert.deepEqual(grid({"palm-13th":choice,"palm-11th":{...choice,forward:1}})["palm-12th"],grid()["palm-12th"]);
});

test("The two movements share the westbound Palm approach up to Delaware",()=>{
  const {segments}=buildPalmGrid(),g=grid();
  assert.equal(Object.keys(g).length,segments.length);
  for(const s of segments)assert.ok(s.lengthM>0 && s.points.length>1);
  assert.deepEqual(g["palm-ninth"].lanes,{forward:2,backward:3,center:false});
  assert.equal(g["palm-ninth"].source,"photo");
  assert.deepEqual(grid({"palm-13th":choice})["palm-ninth"],g["palm-ninth"]);
  const {approaches}=buildPalmGrid();
  assert.ok(approaches.ninth.merge>approaches.fork.right.exit);
  assert.deepEqual(approaches.stops.find(s=>s.junction==="Rainbow" && s.dir==="NB").lanes,["L","T","T","R"]);
  for(const branch of [g.beach,g.strand]){
    assert.deepEqual(branch.points[0],g["palm-ninth"].points.at(-1));
    assert.deepEqual(branch.lanes,{forward:2,backward:0,center:false});
  }
  assert.ok(g.beach.points.at(-1)[1]>g.strand.points.at(-1)[1]);
});

test("Six additional links cross Donax on level corners. Partial streets end without a bridge",()=>{
  const cross=gridCrossings();
  assert.equal(cross.filter(c=>c.south).length,11);
  assert.deepEqual(cross.filter(c=>!c.south).map(c=>c.name),["Florence","16th"]);
  const donax=plan.links.find(s=>s.name==="Donax");
  const south=plan.links.find(s=>s.name==="Imperial Beach / Coronado");
  for(const name of ["Emory","10th","Florida","12th","Georgia","18th","Florence"]) {
    const arms=plan.roads.filter(r=>r.name===name && r.rows[0][0]>14650);
    assert.equal(arms.length,name==="Florence"?1:2);
    for(const [i,arm] of arms.entries()){
      const [z,x,y,w,g]=arm.rows.at(-1);
      const axis=i?south:donax;
      assert.equal(g,0);
      assert.ok(axis.openings.some(([s,h,n,b])=>s===x && h===w && n && b===+(i===0 && arms.length===2)));
      for(const d of [-1,1])
        assert.ok(axis.rows.some(([s,c,e,k,f])=>Math.abs(s-x-d*w)<.001 && Math.abs(c-k-z)<.001 && e===y && f===0));
    }
  }
});

test("Hollister to Saturn follows the mapped Coronado centerline independently of grade",()=>{
  const [x,z]=grid()[next].points.at(-1);
  const road=plan.links.find(s=>s.name==="Imperial Beach / Coronado");
  const saturn=plan.roads.find(s=>s.name==="Saturn" && s.lanes===3);
  const [lip,cross,height,width,fall]=saturn.rows.at(-1);
  const [,center,y,half]=samplePalm(road.rows,x);
  assert.deepEqual([cross,center,lip,height,fall],[x,z,z-half,y,0]);
  assert.ok(road.openings.some(([s,w,n,,signal])=>s===x && w===width && n && signal));
  assert.equal(plan.routes.coronadoWest[0][0],x-1);
  assert.equal(plan.routes.saturnSouth.at(-1)[2],lip-11.5);
  assert.equal(plan.routes.saturnNorth[0][2],lip-12.5);

  const source=trace.coronadoWest.toReversed();
  const [end,last]=road.rows.at(-1);
  // Check every breakpoint from either piecewise-linear centerline.
  // The real avenue has a slight drift, well within a single lane.
  for(const [s] of [...road.rows,...source]) {
    if(s<x || s>end)continue;
    const [,actual]=samplePalm(road.rows,s);
    assert.ok(Math.abs(actual-samplePalm(source,s)[1])<.4,"off trace at "+s);
    assert.ok(Math.abs(actual-(z+(last-z)*(s-x)/(end-x)))<1.5,"bend at "+s);
  }
});

test("Exit 4 retains independent highway and ramp counts across both bridge approaches",()=>{
  const g=grid(),road=plan.links.find(s=>s.name==="Imperial Beach / Coronado");
  for(const r of ["Palm","Coronado"])for(const d of ["NB","SB"]) {
    const id="exit"+r+d;
    assert.deepEqual(g[id].points,trace[id]);
    assert.equal(g[id].installed,true);
    if(r==="Palm")assert.equal(g[id].lanes,null);
  }
  const [x,z]=road.rows.at(-1);
  assert.equal(x,trace.exitCoronadoSB.at(-1)[0]-10);
  assert.ok(onPalmStreet(x-2,z));
  assert.ok(!onPalmStreet(x+5,z) && !onPalmStreet(7545,z));
  assert.equal(g.terminal.installed,true);
  assert.equal(g.i5SB.lanes.forward,4);
  assert.equal(g.i5NB.installed,true);
  assert.deepEqual(g.i5NB.lanes,g.i5SB.lanes);
  assert.equal(g.exitCoronadoSB.lanes.forward,1);
  assert.equal(g.exitCoronadoSB.source,"photo");
  assert.deepEqual(g.exitCoronadoSB.approach.turns,["left","through","right"]);
  assert.equal(g.outer.installed,true);
  assert.equal(g.exitCoronadoNB.source,"estimate");
  assert.deepEqual(g.exitCoronadoNB.approach.turns,["left","right"]);
  assert.equal(g.i5CoronadoApproachNB.lanes.forward,4);
  assert.ok(g.i5CoronadoApproachNB.points.some(p=>p[0]===trace.exitCoronadoNB[0][0] && p[1]===trace.exitCoronadoNB[0][1]));
  const bridge=g["south-outer-rd"];
  assert.ok(bridge.installed && bridge.bikes);
  assert.deepEqual(bridge.lanes,{forward:2,backward:2,center:false});
  assert.equal(g["south-i-5-south"].points[0][0],x);
  assert.ok(plan.routes.coronadoApproach[0][0]>7350);
  assert.ok(plan.routes.coronadoApproach.at(-1)[0]<4547);
});

test("Palm preserves its divider from 16th to Saturn across lane edits and suggestions",()=>{
  for(const g of [grid(),grid({"palm-thermal":choice}),grid({"palm-13th":choice})]) {
    const divided=Object.values(g).filter(s=>s.raisedMedian);
    assert.deepEqual(divided.map(s=>[s.from,s.to]),[["Thermal","16th"],["18th","Thermal"],["Saturn","18th"]]);
    for(const s of divided)assert.equal(s.section.turn,null);
    const south=Object.values(g).filter(s=>s.palmAccess==="right-in-out" && s.from==="Palm");
    assert.deepEqual(south.map(s=>s.id),["thermal-palm-donax","18th-palm-donax"]);
    for(const s of south)assert.ok(s.installed && s.to==="Donax");
  }
  assert.equal(grid({"palm-13th":choice})["palm-thermal"].section.forward.length,choice.forward);
});

test("The six north-only turns stay separate from southern streets and the new links retain their surveyed ends",()=>{
  const g=grid();
  const rights=Object.values(g).filter(s=>s.palmAccess==="right-in-out" && s.to==="Palm");
  assert.deepEqual(rights.map(s=>s.street),["15th St","16th St","Thermal Ave","Alice St","Betty St","Claire St"]);
  for(const s of rights) {
    assert.ok(s.installed && s.source==="estimate" && s.to==="Palm");
    assert.ok(trace.palmWest.some(([x,z])=>x===s.points.at(-1)[0] && z===s.points.at(-1)[1]));
    const name=s.street.split(" ")[0];
    const arm=plan.roads.find(r=>r.name===name && r.rows.at(-1)[0]<14640);
    assert.ok(arm && arm.lanes===2 && arm.rows.at(-1)[4]===0);
  }
  assert.ok(g["thermal-ave-north"].points.at(-1)[0]-g["thermal-palm-donax"].points[0][0]>220);
  assert.equal(g["thermal-ave-north"].group===g["thermal-palm-donax"].group,false);
  for(const [link,a,b] of [["carol-st","thermalNorth","saturnNorth"],["calla-ave","florenceNorth","street13North"],
    ["cypress-ave","florenceNorth","street13North"],["doris-st","alice","saturnNorth"]]) {
    const {points,street}=g[link+"-north"];
    for(const [source,p] of [[a,points[0]],[b,points.at(-1)]])
      assert.ok(trace[source].some(([x,z])=>x===p[0] && z===p[1]),source);
    assert.ok(plan.links.some(l=>l.name===street.split(" ")[0]));
  }
  const plaza=plan.links.find(l=>l.name==="Southland Plaza");
  const [x,z,h]=plaza.rows.at(-1);
  for(const d of [-1,1])for(const e of [-1,1]) {
    const s=x-10+9*d;
    assert.ok(onPalmStreet(s,z+e*9));
    assert.equal(samplePalm(plaza.rows,s)[2],h);
  }
});
