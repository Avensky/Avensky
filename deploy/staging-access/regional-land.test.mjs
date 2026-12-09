import assert from "node:assert/strict";
import test from "node:test";
import {binary, spawnGroundedPair, withDrivers} from "./driver-fixture.mjs";

test("streaming and legacy BRZ drivers share the installed regional world", {
  skip: !binary && "Set AVENSKY_TEST_GAME_BIN to the game server",
  timeout: 150000,
}, t => withDrivers(async connect => {
  const a = await connect("RegionA", "male"), b = await connect("RegionB", "female");
  a.send({type:"snapshot_format",version:0,regional_land:1});
  const map = "binational_practice";
  const {world_id} = await a.ok("world_create", {name:"Regional terrain trial",map,listed:true});
  await spawnGroundedPair([a,b],world_id,map);
  const stream = a.latest.get("map_snapshot"), full = b.latest.get("map_snapshot");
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
  t.diagnostic(JSON.stringify({world_id,streamed:objects(stream).length,full:objects(full).length}));
}, 75000));
