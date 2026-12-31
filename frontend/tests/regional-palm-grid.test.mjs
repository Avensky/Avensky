import assert from "node:assert/strict";
import test from "node:test";
import {buildPalmGrid} from "../src/worldBuilder/roads/palmGrid.ts";
import {gridCrossings} from "../src/worldBuilder/roads/palmGridLinks.ts";
import trace from "../src/worldBuilder/roads/palmGridTrace.json" with {type:"json"};
import plan from "../../avenlab-server/src/world/palmStreets.json" with {type:"json"};
import {onPalmStreet} from "../src/world/palmWestSurface.ts";

const grid=edits=>Object.fromEntries(buildPalmGrid(edits).segments.map(s=>[s.id,s]));
const first="saturn-palm-donax", next="saturn-donax-coronado", north="saturn-plaza-palm";
const choice={forward:2,backward:1,center:true,verified:false};

test("Saturn propagates only south of Palm, preserving locks and separating turn storage",()=>{
  const base=grid(),changed=grid({[first]:choice});
  assert.deepEqual(base[first].lanes,{forward:1,backward:1,center:true});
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
  assert.equal(g.exitCoronadoNB.lanes,null);
  assert.equal(g.exitPalmSB.lanes,null);
  assert.deepEqual(grid({"palm-13th":choice,"palm-11th":{...choice,forward:1}})["palm-12th"],grid()["palm-12th"]);
});

test("The two movements share the westbound Palm approach up to Delaware",()=>{
  const {segments}=buildPalmGrid(),g=grid();
  assert.equal(Object.keys(g).length,segments.length);
  for(const s of segments)assert.ok(s.lengthM>0 && s.points.length>1);
  assert.equal(g["palm-ninth"].lanes.forward,3);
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
    const arms=plan.roads.filter(r=>r.name===name);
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

test("Exit 4 retains independent highway and ramp counts with only the westbound movement fitted",()=>{
  const g=grid(),road=plan.links.find(s=>s.name==="Imperial Beach / Coronado");
  for(const r of ["Palm","Coronado"])for(const d of ["NB","SB"]) {
    const id="exit"+r+d;
    assert.deepEqual(g[id].points,trace[id]);
    assert.equal(g[id].installed,r==="Palm" || d==="SB");
    if(id!=="exitCoronadoSB")assert.equal(g[id].lanes,null);
  }
  const [x,z]=road.rows.at(-1);
  assert.equal(x,trace.exitCoronadoSB.at(-1)[0]-10);
  assert.ok(onPalmStreet(x-2,z));
  assert.ok(!onPalmStreet(x+5,z) && !onPalmStreet(7545,z));
  assert.equal(g.terminal.installed,true);
  assert.equal(g.i5SB.lanes.forward,4);
  assert.equal(g.i5NB.installed,false);
  assert.equal(g.exitCoronadoSB.lanes.forward,1);
  assert.equal(g.exitCoronadoSB.source,"photo");
  assert.deepEqual(g.exitCoronadoSB.approach.turns,["left","through","right"]);
  assert.equal(g.outer.installed,false);
  assert.equal(g["south-outer-rd"].installed,false);
  assert.equal(g["south-i-5-south"].points[0][0],x);
  assert.ok(plan.routes.coronadoApproach[0][0]>7350);
  assert.ok(plan.routes.coronadoApproach.at(-1)[0]<4547);
});
