import test from "node:test";
import assert from "node:assert/strict";
import {buildCoronadoCorridor} from "../src/worldBuilder/roads/coronadoCorridor.ts";
import {buildStreetCorridor,corridorPavement} from "../src/worldBuilder/roads/streetCorridor.ts";
import trace from "../src/worldBuilder/roads/coronadoTrace.json" with {type:"json"};
import strand from "../src/worldBuilder/roads/strandTrace.json" with {type:"json"};
import {generateBayRoad} from "../src/worldBuilder/roads/bayRoadPieces.ts";

const near=(a,b)=>assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<1e-6);
for (const side of ["northbound","southbound"]) {
  test(side+" exit to IB retains a continuous generated lane, including the reverse-profile bridge",()=>{
    const route=buildCoronadoCorridor(side);
    const {sections,lengthM,maxGradePct}=route;
    assert.ok(Math.abs(lengthM-(side==="northbound"?18747:18587))<2);
    assert.ok(Math.abs(maxGradePct-(side==="northbound"?6.07:4.70))<.05);
    const xz=([x,,z])=>[x,z];
    near(xz(sections[0].guide[0]),trace[side][0]);
    near(xz(sections.at(-1).guide.at(-1)),strand.at(-1));
    assert.ok(Math.max(...sections[1].guide.map(p=>p[1]))>72);
    assert.deepEqual(sections.map(s=>[s.lanes,s.opposing]),[[1,0],[2,3],[3,0],[3,0],[3,0],[2,2],[2,2]]);
    assert.ok(route.holds.some(h=>h.name.includes("Orange Avenue")));
    assert.ok(route.holds.some(h=>h.name.includes("Cays")));
    const [third,orange]=sections.slice(4,6);
    const end=third.guide.at(-1);
    near(end,orange.guide[0]);
    const [x,z]=trace.third.at(-1);
    assert.ok(Math.hypot(x-end[0],z-end[2])<10);
    let last, count=0;
    for (const {section,input,built,travel} of corridorPavement(route)) {
      const {lanes,opposing,reverse}=sections[section];
      assert.equal(built.lanes.length,lanes+opposing);
      assert.ok(built.objects.some(o=>o.solid) && built.objects.some(o=>!o.solid));
      if (last) near(last,travel[0]);
      const expected=reverse?input.guide.slice().reverse():input.guide;
      travel.forEach((p,i)=>near(p,expected[i]));
      last=travel.at(-1);
      count++;
    }
    assert.equal(count,54);
    near(last,sections.at(-1).guide.at(-1));
  });
}

test("no snap between disconnected streets, stacked roads or opposing-only lanes",()=>{
  const leg={name:"Test",profile:"singleExit",lane:0,guide:[[0,0,0],[50,0,0]]};
  for (const start of [[51,0,0],[50,5,0]]) {
    assert.throws(()=>buildStreetCorridor([leg,{...leg,guide:[start,[100,0,0]]}]),/Disconnected/);
  }
  assert.throws(()=>buildStreetCorridor([{...leg,grades:[[0,0],[1,3]]}]),/grade tie/);
  assert.throws(()=>buildStreetCorridor([{...leg,grades:[[0,0],[.6,4],[.5,2],[1,0]]}]),/grade order/);
  assert.throws(()=>buildStreetCorridor([{...leg,reverse:true}]),/No travel lane/);
  assert.throws(()=>buildCoronadoCorridor("unknown"),/approach/);
  assert.throws(()=>generateBayRoad({...leg,id:"invalid",follow:{index:1}}),/retained/);
  assert.throws(()=>generateBayRoad({...leg,id:"invalid",follow:{index:0,before:leg.guide[0]}}),/neighbouring/);
});
