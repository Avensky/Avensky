import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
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

test("garage checkpoints follow the confirmed career through switches and reconnects", async t => {
  const vite = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false } });
  t.after(() => vite.close());
  const { useSocialStore: social } = await vite.ssrLoadModule("/src/store/social/socialStore.ts");
  const state = social.getState;
  const world = { id: 7, name: "Test world", map: garages.world_id, locked: false,
    players: 0, max_players: 8, members: [] };
  const view = (profile, checkpoint) => ({ profile, world_resume: checkpoint, main_world_id: world.id,
    limits: { max_active_worlds: 8 }, players: [], teammates: [], requests: [], groups: [],
    worlds: [world], world_invites: [], maps: [world.map] });
  const profile = (id, career, revision) => ({ id, name: "Driver", active_character_id: career,
    progression: { cosmetics_revision: revision } });
  // Synthetic server fixtures exercise two distinct registry IDs without installing a property.
  const at = id => {
    const home = garages.locations.find(place => place.id === id);
    return { world_id: world.id, world_map: world.map, district_id: home.district_id,
      position: [5, 1, 9], yaw: 0, garage_id: home.id, kind: "garage", revision: 1 };
  };
  const shown = () => confirmedResume(state().view?.world_resume, state().view?.main_world_id, world.map);
  const first = profile("owner", "career-a", 1), second = profile("owner", "career-b", 2);
  const logan = at("logan_home"), imperial = at("imperial_beach");
  state().receive(view(first, logan));
  assert.deepEqual(shown(), logan);
  state().acknowledgeCharacter(second);
  assert.equal(shown(), null, "a career acknowledgement carries no new checkpoint");
  state().receive(view(first, logan));
  assert.equal(shown(), null, "a late view for the previous career cannot supply a location");
  state().acknowledgeCharacter(second, imperial);
  assert.deepEqual(shown(), imperial, "an explicit career receipt restores its own checkpoint immediately");
  state().acknowledgeCharacter({ ...second });
  assert.deepEqual(shown(), imperial, "a same-career edit keeps the confirmed location");
  state().receive(view(first, logan));
  assert.deepEqual(shown(), imperial, "a stale career cannot replace the confirmed location");
  state().acknowledgeCharacter(second, null);
  assert.equal(shown(), null, "a confirmed release is different from an omitted field");
  state().receive(view(second, imperial));
  assert.deepEqual(shown(), imperial);
  state().receive(view(second, null));
  assert.equal(shown(), null, "a server release clears the current career's checkpoint");
  state().receive(view(second, imperial));
  state().reset();
  assert.equal(shown(), null);
  state().receive(view(second, imperial));
  assert.deepEqual(shown(), imperial);
  state().receive(view(profile("other", "career-c", 1), undefined));
  assert.equal(shown(), null, "an account without a checkpoint uses its normal world entry");
  const legacy = profile("legacy", undefined, 1);
  const parking = { ...imperial, kind: "parking", garage_id: null, district_id: "world" };
  state().receive(view(legacy, parking));
  state().acknowledgeCharacter({ ...legacy, active_character_id: null });
  assert.deepEqual(shown(), parking, "an existing account-only parking checkpoint survives a profile edit");
  state().acknowledgeCharacter(profile("legacy", "first-career", 2));
  assert.equal(shown(), null);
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
    const trip={vehicle:"brz",copy:2,parked:[8,1,12,0]};
    const onFoot={...saved,kind:"street",garage_id:null,trip};
    assert.ok(validWorldResume(onFoot));
    assert.ok(validWorldResume({...onFoot,trip:{...trip,parked:null}}));
    for(const invalid of [null,{...trip,copy:-1},{...trip,parked:[8,1,NaN,0]},{...trip,vehicle:"../brz"}])
      assert.equal(validWorldResume({...onFoot,trip:invalid}),false);
    const site={id:"highland-race-start",world_id:7,district_id:"highland",
      position:[10,1,10],radius_m:15,installed:true,requires_world_visit:true};
    const rider={world_id:7,position:[12,1,12],on_foot_or_parked:true};
    assert.equal(canTestAtSite(site,rider),true);
    assert.equal(canTestAtSite(site,{...rider,on_foot_or_parked:false}),false);
    assert.equal(canTestAtSite(site,{...rider,world_id:8}),false);
    assert.equal(canTestAtSite(site,{...rider,position:[100,1,100]}),false);
    assert.equal(canTestAtSite({...site,installed:false},rider),false);
});
