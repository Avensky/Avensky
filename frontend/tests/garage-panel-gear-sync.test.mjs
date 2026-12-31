import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { bindGearTransport, flushGearSaves, receiveGearProfile } from "../src/net/garageGearSync.ts";
import { setGarageCopyContext } from "../src/net/garageCopyContext.ts";
import { buildFor, saveBuild, saveRide, saveTires, rideFor, ridePresets, ridePayload } from "../src/net/rideSetup.ts";
import { tiresFor, stockTires } from "../src/net/tireSetup.ts";

test("chassis edits follow the selected career and copy without replacing unrelated parts", async t => {
  const writes = [], failures = [];
  const active = (slot, copy, records = {}) => {
    setGarageCopyContext("owner", slot, {brz:copy});
    receiveGearProfile({id:"owner",active_character_id:slot,progression:{garage_gear:records}});
  };
  t.after(() => {
    receiveGearProfile();
    setGarageCopyContext(null,null,{});
  });
  bindGearTransport(async (action, request) => {
    writes.push({action,...request});
    return { key:request.vehicle+"#"+request.garage_copy, character_slot_id:request.character_slot_id,
      revision:request.revision+1 };
  }, () => failures.push(true));

  setGarageCopyContext("owner","one",{brz:2});
  saveBuild("brz",{ stages:{brakes:2} });
  saveRide("brz",ridePresets.Rally);
  active("one",2);
  assert.deepEqual(rideFor("brz"),ridePresets.Rally, "device tune survives a pre-sync save");
  const tires={compound:"mud",front:0,rear:0,pressure:-1,width:2,sidewall:1};
  saveTires("brz",tires);
  saveRide("brz",ridePresets.Baja);
  saveBuild("brz",{stages:{brakes:2,tires:1,suspension:2}});
  await settle();
  assert.equal(writes.length,0);
  flushGearSaves();
  await settle();
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0],{action:"garage_running_gear_save",character_slot_id:"one",vehicle:"brz",garage_copy:2,
    revision:0,setup:{ride:ridePresets.Baja,setting:null,tires,stages:{tires:1,suspension:2}}});
  active("two",2);
  assert.deepEqual(tiresFor("brz"),stockTires);
  receiveGearProfile();
  setGarageCopyContext("owner","one",{brz:2});
  saveTires("brz",stockTires);
  saveRide("brz",ridePresets.Stock);
  saveBuild("brz",{stages:{brakes:3}});
  const records={"brz#2":{revision:1,setup:writes[0].setup}};
  active("one",1,records);
  assert.deepEqual(rideFor("brz"),ridePresets.Stock);
  active("one",2,records);
  assert.deepEqual(rideFor("brz"),ridePresets.Baja);
  assert.deepEqual(ridePayload("brz").ride.tire_setup,tires);
  assert.deepEqual(buildFor("brz").stages,{brakes:3,tires:1,suspension:2});
  await settle();
  assert.equal(writes.length,1,"restoring must not save again");

  saveTires("brz",stockTires);
  flushGearSaves();
  await settle();
  assert.equal(writes[1].revision,1);
  active("one",2,records);
  assert.deepEqual(tiresFor("brz"),stockTires,"a late snapshot cannot undo a confirmed reset");
  assert.deepEqual(failures,[]);
});

test("numbered truck upgrades save under their fitted copy and serialize quick adjustments", async t => {
  const id="review-tacoma-baja", base="review-tacoma-single-cab";
  const queued=[], warnings=[];
  t.after(() => { receiveGearProfile(); setGarageCopyContext(null,null,{}); });
  setGarageCopyContext("owner","truck",{[base]:3},{[base]:id});
  receiveGearProfile({id:"owner",active_character_id:"truck",progression:{garage_gear:{}}});
  bindGearTransport((_action, request) => new Promise(resolve => queued.push({request,resolve})), () => warnings.push(1));
  saveRide(id,ridePresets.Rally);
  await new Promise(resolve=>setTimeout(resolve,500));
  assert.equal(queued.length,1);
  const first=queued[0];
  assert.equal(first.request.garage_copy,3);
  assert.equal(first.request.vehicle,id);
  saveRide(id,ridePresets.Baja);
  saveTires(id,{compound:"all-terrain",front:0,rear:0});
  first.resolve({key:id+"#3",character_slot_id:"truck",revision:1});
  await settle();
  assert.equal(queued.length,2);
  assert.equal(queued[1].request.revision,1);
  assert.deepEqual(queued[1].request.setup.ride,ridePresets.Baja);
  assert.equal(queued[1].request.setup.tires.compound,"all-terrain");
  receiveGearProfile();
  setGarageCopyContext("guest","another",{});
  queued[1].resolve({key:id+"#3",character_slot_id:"truck",revision:2});
  await settle();
  assert.deepEqual(rideFor(id),ridePresets.Stock);
  assert.deepEqual(warnings,[]);
});
