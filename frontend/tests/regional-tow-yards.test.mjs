import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";

const atlas=JSON.parse(readFileSync(new URL("../src/worldBuilder/generation/unifiedDistrictAtlas.json",import.meta.url),"utf8"));
const yards=JSON.parse(readFileSync(new URL("../src/worldBuilder/generation/regionalTowYards.json",import.meta.url),"utf8"));

test("regional tow yards are uniquely assigned to connected single-world districts",()=>{
  assert.equal(yards.world_id,atlas.world_id);
  assert.equal(yards.release_state,"planning_only");
  assert.ok(yards.yards.length>=4);
  const ids=new Set(), districts=new Set(atlas.districts.map(d=>d.id));
  for(const yard of yards.yards){
    assert.ok(!ids.has(yard.id), "duplicate yard "+yard.id);
    ids.add(yard.id);
    assert.ok(districts.has(yard.district_id),"unknown district "+yard.district_id);
    assert.equal(yard.status,"planned");
    assert.ok(yard.services.includes("recovery") && yard.services.includes("flatbed"));
    assert.ok(Number.isInteger(yard.vehicle_capacity)&&yard.vehicle_capacity>0);
  }
  assert.equal(yards.selection_policy.require_connected_road_graph,true);
  assert.equal(yards.selection_policy.require_free_bay,true);
  assert.equal(yards.selection_policy.do_not_teleport_car,true);
});
test("phone travel tile navigates to existing taxi, rideshare and dispatch instead of inventing server calls",()=>{
  const phone=readFileSync(new URL("../src/game/hub/HarborPhone.tsx",import.meta.url),"utf8");
  assert.match(phone,/travel: \{ label: "Travel & Recovery"/);
  assert.match(phone,/onClick=\{\(\) => open\("taxi"\)\}/);
  assert.match(phone,/onClick=\{\(\) => open\("rideshare"\)\}/);
  assert.match(phone,/onClick=\{\(\) => open\("dispatch"\)\}/);
  assert.match(phone,/Not available yet/);
});
