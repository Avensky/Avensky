import test from "node:test";
import assert from "node:assert/strict";
import { installedTeleports } from "../src/ui/Minimap/cityChart.ts";

const pin = "0b2c2a0b49d2c9f16e51b81ac9253af395b55d3d4f565cdb4df15f25ec5693af";
const map_revision = "60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87";
const map = {combat_world_id:14, map_revision, map_id:"binational_practice"};
const ids = ["exit-5a-inside", "exit-5a-outside", "palm-signal", "palm-east"];
const sites = ids.map((id,i)=>({id, label:id, x:6900+i, z:14600+i}));
const native = {
  source:"regional_mixed", halted:false, exit_5a:true, palm_crossing:1,
  manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
  collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c",
  palm_teleports:sites,
};
const receipt = {world_id:14, main_world_id:14, map:map.map_id, profile_id:"tester", map_revision, native};
const origin = "https://staging.avensky.com";

test("Palm map points require an admitted staging room and a matching installation",()=>{
  assert.deepEqual(installedTeleports(map,receipt,pin,origin),sites);
  assert.deepEqual(installedTeleports(map,receipt,pin,"https://avensky.com"),[]);
  assert.deepEqual(installedTeleports(map,receipt,undefined,origin),[]);
  for(const change of [{world_id:15},{main_world_id:15},{profile_id:""},{map_revision:"stale"},
    ...[{palm_crossing:0},{exit_5a:false},{halted:true},{collision_sha256:"stale"}].map(v=>({native:{...native,...v}}))]) {
    assert.deepEqual(installedTeleports(map,{...receipt,...change},pin,origin),[]);
  }
});

test("Stable pin numbers, with no unknown, duplicate, incomplete or invalid destinations",()=>{
  const read = palm_teleports=>installedTeleports(map,{...receipt,native:{...native,palm_teleports}},pin,origin);
  assert.deepEqual(read([...sites].reverse()),sites);
  assert.deepEqual(read(sites.slice(1)),[]);
  for(const override of [{id:"unknown"},{id:ids[2]},{x:NaN},{z:0},{label:""}]) {
    assert.deepEqual(read([{...sites[0],...override},...sites.slice(1)]),[]);
  }
});
