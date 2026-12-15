import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {confirmedResume,validWorldResume,canTestAtSite} from "../src/game/preview/worldGarageResume.ts";

const garages=JSON.parse(readFileSync(new URL("../src/worldBuilder/generation/unifiedGarageLocations.json",import.meta.url),"utf8"));
const atlas=JSON.parse(readFileSync(new URL("../src/worldBuilder/generation/unifiedDistrictAtlas.json",import.meta.url),"utf8"));
test("garage location plan belongs to a single connected world",()=>{
  assert.equal(garages.world_id,atlas.world_id);
  assert.equal(garages.release_state,"planned_not_installed");
  const ids=new Set(),districts=new Set(atlas.districts.map(d=>d.id));
  for(const g of garages.locations){
    assert.ok(!ids.has(g.id));ids.add(g.id);
    assert.ok(districts.has(g.district_id));
    assert.equal(g.status,"planned");
  }
  assert.equal(garages.policies.server_controls_spawn,true);
  assert.equal(garages.policies.no_client_teleport,true);
  assert.equal(garages.policies.testing_requires_in_world_visit,true);
});
test("saved location must belong to the authenticated current world",() =>{
    const saved={world_id:7,world_map:"binational_practice",district_id:"downtown",
      position:[5,1,9],yaw:1.3,garage_id:"downtown_home",kind:"garage",revision:3};
    assert.ok(validWorldResume(saved));
    assert.deepEqual(confirmedResume(saved,7,"binational_practice"),saved);
    assert.equal(confirmedResume(saved,8,"binational_practice"),null);
    assert.equal(confirmedResume(saved,7,"harbor_loop"),null);
    assert.equal(confirmedResume({...saved,position:[Infinity,0,0]},7,saved.world_map),null);
    assert.equal(confirmedResume({...saved,revision:-1},7,saved.world_map),null);
    assert.equal(confirmedResume({...saved,district_id:"../../foo"},7,saved.world_map),null);
    const site={id:"highland-race-start",world_id:7,district_id:"highland",
      position:[10,1,10],radius_m:15,installed:true,requires_world_visit:true};
    const rider={world_id:7,position:[12,1,12],on_foot_or_parked:true};
    assert.equal(canTestAtSite(site,rider),true);
    assert.equal(canTestAtSite(site,{...rider,on_foot_or_parked:false}),false);
    assert.equal(canTestAtSite(site,{...rider,world_id:8}),false);
    assert.equal(canTestAtSite(site,{...rider,position:[100,1,100]}),false);
    assert.equal(canTestAtSite({...site,installed:false},rider),false);
});

test("Logan Heights is a personal property request without a global spawn change",()=>{
  const home=garages.locations.find(g=>g.id==="logan_home");
  assert.equal(home.requested_neighborhood,"Logan Heights");
  assert.equal(home.assignment_scope,"individual_career");
  assert.equal(home.district_binding,"approach_reference_only");
  assert.equal(home.access,"owned_or_rented");
  assert.equal(home.placement_status,"parcel_position_and_yaw_unset");
  assert.equal(home.release_state,"planned_not_installed");
  assert.ok(!("spawn" in home || "owner_id" in home));
});
