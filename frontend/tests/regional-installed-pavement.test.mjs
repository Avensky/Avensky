import assert from "node:assert/strict";
import test from "node:test";
import { inspectPavement } from "../src/game/qa/installedPavement.mjs";
import { inspectStagingWorld } from "../src/game/qa/stagingLap.mjs";

// Continuous synthetic raster at 16 m, optionally split across the north
// Strand. The intact I-5 side must not let a shortcut hide a missing leg.
function overview(breakRow = false) {
  const runs = [];
  for (let row=40; row<=960; row++) {
    const left = breakRow && row===400 ? 200 : -100;
    runs.push([row,left,500-left].join(","));
  }
  return [16,runs.join(";")+";"];
}

test("reported road cells must connect the ordered district samples, including the return", () => {
  const valid = inspectPavement(overview());
  assert.equal(valid.total,11);
  assert.equal(valid.covered,valid.total);
  assert.equal(valid.joined,valid.total);
  const gap = inspectPavement(overview(true));
  assert.equal(gap.covered,valid.total);
  assert.deepEqual(gap.gaps,["Silver Strand → North Strand"]);
  assert.equal(gap.joined,valid.total-1);
  const absent = inspectPavement([2,"7322,2020,1;"]);
  assert.equal(absent.covered,1);
  assert.ok(!absent.missing.includes("Imperial Beach"));
  assert.equal(absent.joined,0);
  for (const invalid of [null,[3,"0,0,1;"],[2,"0,0,0;"],[2,"0,0,1"]]) assert.throws(() => inspectPavement(invalid));
});

test("pavement admission verifies the installation, requests the overview and releases only its own ticket", async t => {
  const original = globalThis.WebSocket, location = globalThis.location;
  t.after(() => {
    globalThis.WebSocket = original;
    if (location) globalThis.location = location; else delete globalThis.location;
  });
  const actions = [];
  const live = {main_world_id:8,regional_world_id:8,profile:{id:"owner",active_character_id:"career"},
    worlds:[{id:8,listed:true,locked:false,mode:null,map:"binational_practice"}]};
  const receipt = {map:"binational_practice",main_world_id:8,world_id:8,profile_id:"owner",road_overview:overview(),
    map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87",
    native:{source:"regional_mixed",halted:false,speed_limit_mps:62,
      manifest_sha256:"46e8f286c2ce06a270cd74ee6e7d72558b2b0fc2e02d8cf914942291614dddcf",
      collision_sha256:"3145e473aa2fcf345a56e43b58d827225af20f08755a5c9b47ed370e3157b121"}};
  globalThis.location = {origin:"https://staging.avensky.com"};
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1; readyState = 1;
    constructor(){super();queueMicrotask(()=>this.packet({type:"social_state",data:live}));}
    packet(data){this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify(data)}));}
    send(raw) {
      const p=JSON.parse(raw);
      actions.push(p);
      const data=p.action==="regional_installation_get" ? receipt :
        p.action==="garage_departure_finish" ? {released:true} :
        {world_id:8,map:receipt.map,garage_departure:p.garage_departure};
      this.packet({type:"social_result",request_id:p.request_id,ok:true,data});
    }
    close(){this.readyState=3;}
  };
  const result=await inspectStagingWorld({checkPavement:true,signal:new AbortController().signal});
  assert.equal(result.pavement.joined,11);
  assert.equal(result.pavement.identity.worldId,8);
  assert.deepEqual(actions.map(p=>p.action),["world_join","regional_installation_get","garage_departure_finish"]);
  assert.equal(actions[1].road_overview,true);
  assert.equal(actions[2].garage_departure,actions[0].garage_departure);
  assert.equal(actions[2].entered,false);
  live.current_world_id=7;
  const before=actions.length;
  await assert.rejects(inspectStagingWorld({checkPavement:true}),/Return to the Garage/);
  assert.equal(actions.length,before);
  live.current_world_id=null;
  receipt.native.collision_sha256="0".repeat(64);
  await assert.rejects(inspectStagingWorld({checkPavement:true}),/reviewed native room/);
  assert.equal(actions.at(-1).action,"garage_departure_finish");
});
