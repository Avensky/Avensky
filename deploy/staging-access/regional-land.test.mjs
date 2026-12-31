import assert from "node:assert/strict";
import test from "node:test";
import {validRegionalAdmission} from "../../frontend/src/net/regionalLand.ts";
import {binary, spawnGroundedPair, withDrivers} from "./driver-fixture.mjs";

test("stock BRZ and Rally FR-S share the regional world with different land settings", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the game server",
  timeout: 150000,
}, t => withDrivers(async connect => {
  const a = await connect("RegionA", "male"), b = await connect("RegionB", "female");
  a.send({type:"snapshot_format",version:0,regional_land:1});
  const map = "binational_practice";
  const entry = a.latest.get("social_state").data.regional_world_id;
  assert.ok(Number.isSafeInteger(entry));
  assert.equal(entry,b.latest.get("social_state").data.regional_world_id);
  assert.notEqual(entry,a.latest.get("social_state").data.garage_world_id);
  // The shared staging entry is the complete Silver Strand patch. Exercise
  // the streamed map protocol in a dedicated region, as in regional-crossing.
  const {world_id} = await a.ok("world_create",{name:"Rally suspension",map,listed:true});
  assert.notEqual(world_id,entry);
  // Mirror the garage Rally preset. Observe the authoritative configuration
  // on the other client as well as waiting for four-wheel contact on both.
  const ride = {height:2,spring:-2,compression:-1,rebound:1,front:-1,rear:-1};
  let stock;
  const configs = Promise.all([a,b].map(driver => driver.wait(p => {
    if(p.type!=="vehicle_config") return false;
    if(p.data.player_id===a.self()) stock=p.data.config;
    return p.data.player_id===b.self() && stock && p.data.config.suspension_sag>stock.suspension_sag;
  }, 45000)));
  const [tuned] = await Promise.all([configs,
    spawnGroundedPair([a,b],world_id,map,new Map([[b,{vehicle:"frs",ride}]]))]);
  assert.deepEqual(tuned[0].data,tuned[1].data);
  const config=tuned[0].data.config;
  const height=c=>c.suspension_rest_length+c.suspension_max_length-c.suspension_sag;
  assert.ok(Math.abs(height(config)-height(stock)-.02)<1e-5);
  assert.ok(Math.abs(config.suspension_sag*.8-stock.suspension_sag)<1e-5);
  const stream = a.latest.get("map_snapshot"), full = b.latest.get("map_snapshot");
  const accepts = packet => validRegionalAdmission({...packet.data,
    combat_world_id:packet.world_id,regionalLand:packet.regional_land});
  assert.ok(accepts(stream) && accepts(full));
  assert.equal(stream.world_id,world_id);
  assert.equal(full.world_id,world_id);
  assert.equal(full.regional_land,undefined);
  assert.equal(stream.regional_land.sequence,0);
  assert.equal(stream.data.map_revision,full.data.map_revision);
  assert.deepEqual(stream.data.collider_chunks,full.data.collider_chunks);
  const isLand = o => o.id.startsWith("binational-land-");
  const objects = packet => packet.data.authored_layout.objects;
  assert.deepEqual(objects(stream).filter(o=>!isLand(o)),objects(full).filter(o=>!isLand(o)));
  assert.equal(objects(stream).filter(isLand).length,stream.regional_land.count);
  assert.ok(stream.regional_land.count>0 && objects(stream).length<objects(full).length);
  const [left,right] = await Promise.all([a,b].map(driver=>
    driver.wait(p=>p.type==="horton_signal" && p.world_id===world_id,30000)));
  assert.deepEqual(left,right);
  assert.equal(left.map_revision,stream.data.map_revision);
  assert.deepEqual(left.colors,left.junctions.horton);
  assert.deepEqual(Object.keys(left.junctions).sort(),["barrio","east","horton","park"]);
  for(const [name,phases] of Object.entries(left.junctions)){
    const walk=left.pedestrians[name];
    assert.ok(walk==="wait" || walk==="walk" || (Number.isInteger(walk) && walk>=1 && walk<=12));
    if(walk!=="wait")assert.ok(phases.every(c=>c==="red"));
    assert.equal(phases.length,name==="barrio"?3:2);
    assert.ok(phases.every(c=>["red","amber","green"].includes(c)));
    assert.ok(phases.filter(c=>c!=="red").length<=1);
  }
  // Portal admission restores the vehicle before the socket reader can
  // process the returning client's snapshot_format request.
  const before = a.vehicle().position;
  await a.close();
  const returning = await a.reconnect();
  assert.equal(returning.latest.get("session_restored")?.reason,"PRESERVED");
  assert.equal(returning.latest.get("welcome").room_id,world_id);
  assert.equal(returning.latest.get("map_snapshot").regional_land,undefined);
  t.diagnostic("Full map restored. Requesting a regional window on the replacement socket.");
  const setup = returning.wait(p => p.type === "map_snapshot" && p.regional_land,10000);
  returning.send({type:"snapshot_format",version:0,regional_land:1});
  const resumed = await setup;
  assert.ok(accepts(resumed));
  assert.equal(resumed.world_id,world_id);
  assert.equal(resumed.data.map_revision,stream.data.map_revision);
  assert.deepEqual(resumed.regional_land,stream.regional_land);
  assert.deepEqual(objects(resumed),objects(stream));
  await returning.wait(p=>p.type==="snapshot" && returning.vehicle());
  assert.ok(Math.hypot(...returning.vehicle().position.map((v,i)=>v-before[i]))<1);
  assert.equal(b.latest.get("map_snapshot"),full);
  t.diagnostic(JSON.stringify({world_id,streamed:objects(stream).length,full:objects(full).length}));
}, 75000));
