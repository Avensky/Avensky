import assert from "node:assert/strict";
import test from "node:test";
import { buildCoronadoStreetNetwork } from "../src/worldBuilder/roads/coronadoStreetNetwork.ts";
import { buildCoastalItineraries } from "../src/worldBuilder/roads/coastalItineraries.ts";
import { buildCaysNorthPavement } from "../src/worldBuilder/roads/caysNorthPavement.ts";

const network=buildCoronadoStreetNetwork();

test("northbound travel uses the two interior survey stations and the southbound itinerary stays independent",()=>{
  const {ninthToOrange,ninthToBridgeLanding,bridgeLandingToNinth}=network.routes;
  assert.equal(ninthToOrange.refs[0],636005344);
  assert.equal(ninthToOrange.refs.at(-1),-636467997);
  assert.equal(ninthToBridgeLanding.refs.at(-1),195709847);
  assert.equal(bridgeLandingToNinth.refs.at(-1),195354881);
  for(const route of [ninthToOrange,ninthToBridgeLanding]) {
    const jumps=route.steps.filter(s=>s.via==="registered-passage");
    assert.equal(jumps.length,1);
    const [step]=jumps,p=network.caysPassage;
    assert.equal(step.from,636005456);assert.equal(step.to,-195709648);
    assert.equal(step.fromStationM,p.fromStationM);assert.equal(step.toStationM,p.toStationM);
    assert.ok(p.attachments.from.offsetM>4 && p.attachments.to.offsetM>7);
    assert.equal(p.attachments.to.status,"adjacent-pavement-unverified");
    assert.ok(!route.refs.includes(195709647),"do not substitute the nearby ramp");
  }
  assert.ok(bridgeLandingToNinth.steps.every(s=>s.via==="junction"));
  const held=buildCoastalItineraries(network.turns);
  assert.equal(held.ninthToOrange,null);
  assert.deepEqual(held.bridgeLandingToNinth,bridgeLandingToNinth);
});

test("two lane ribbons share their full divider and put directed navigation on the drivable mesh",()=>{
  const p=network.caysPassage, baked=buildCaysNorthPavement(p,2);
  assert.throws(()=>buildCaysNorthPavement(p,NaN));
  assert.equal(baked.lanes.length,2);assert.equal(baked.objects.length,2);
  const [inner,outer]=baked.objects;
  function world(item,p) {return p.map((n,i)=>item.position[i]+n*item.size[i]);}
  for(const o of baked.objects){assert.equal(o.terrain.traffic,"one-way");assert.equal(o.terrain.columns,2);}
  for(let i=0;i<p.points.length;i++){
    const divider=world(inner,inner.terrain.points[i*2]),other=world(outer,outer.terrain.points[i*2+1]);
    assert.ok(Math.hypot(...divider.map((x,k)=>x-other[k]))<.001);
    for(const [j,ref] of [[0,"innerLane"],[1,"outerLane"]]){
      const obj=baked.objects[j],a=world(obj,obj.terrain.points[i*2]),b=world(obj,obj.terrain.points[i*2+1]);
      const lane=baked.lanes[j].points[i];
      assert.ok(lane.every((v,k)=>Math.abs(v-(a[k]+b[k])/2)<.001));
      assert.ok(Math.hypot(lane[0]-p[ref][i][0],lane[2]-p[ref][i][1])<.002);
      if(i)assert.ok(lane[2]<baked.lanes[j].points[i-1][2]);
    }
  }
  assert.ok(Number.isFinite(baked.maxLaneHeightResidualM));
});
