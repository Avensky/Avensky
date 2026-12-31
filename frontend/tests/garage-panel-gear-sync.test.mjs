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

function career(t, slot) {
  t.after(() => { receiveGearProfile(); setGarageCopyContext(null,null,{}); });
  return (copy = 1, owner = "owner", records = {}) => {
    setGarageCopyContext(owner,slot,{brz:copy});
    receiveGearProfile({id:owner,active_character_id:slot,progression:{garage_gear:records}});
  };
}

test("a lost receipt replays once before the latest pressure edit, preserving the copy revision", async t => {
  const active = career(t,"lost-receipt");
  active(2);
  const writes = [], warnings = [];
  let revision = 0, saved;
  bindGearTransport(async (_,req) => {
    writes.push(req);
    if (saved !== req.setup) {
      assert.equal(req.revision,revision);
      revision++;
      saved = req.setup;
    }
    if (writes.length === 1) throw Error("lost receipt");
    return {key:"brz#2",character_slot_id:req.character_slot_id,revision};
  },()=>warnings.push(1));
  saveTires("brz",{...stockTires,pressure:1});
  flushGearSaves();
  saveTires("brz",{...stockTires,pressure:-1});
  saveTires("brz",{...stockTires,pressure:-2});
  await settle();
  flushGearSaves();
  await settle();
  assert.deepEqual(writes.map(r=>[r.revision,r.setup.tires.pressure]),[[0,1],[0,1],[1,-2]]);
  assert.equal(saved.tires.pressure,-2);
  assert.deepEqual(warnings,[]);
});

test("retry is bounded, remains flushable, and stops on an explicit denial", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  career(t,"retry")();
  const refusal = Error("changed on another device");
  let writes = 0, warnings = 0;
  bindGearTransport(async () => {
    if (++writes === 4) throw refusal;
    throw Error("transport unavailable");
  },()=>warnings++, error=>error===refusal);
  saveRide("brz",ridePresets.Rally);
  for (const delay of [450,750,1500,10000]) {
    t.mock.timers.tick(delay);
    await settle();
  }
  assert.deepEqual([writes,warnings],[3,1]);
  flushGearSaves();
  await settle();
  t.mock.timers.tick(10000);
  flushGearSaves();
  await settle();
  assert.deepEqual([writes,warnings],[4,2]);
  assert.deepEqual(rideFor("brz"),ridePresets.Rally);
});

test("socket recovery resumes the original career and copy only, ignoring the old socket", async t => {
  const active = career(t,"resume"), writes = [], warnings = [];
  active();
  bindGearTransport((_,req)=>new Promise(resolve=>writes.push({req,resolve})),()=>warnings.push(1));
  saveRide("brz",ridePresets.Baja);
  flushGearSaves();
  receiveGearProfile();
  active(2);
  flushGearSaves();
  assert.equal(writes.length,1);
  active();
  writes[0].resolve({key:"brz#1",character_slot_id:"resume",revision:20});
  await settle();
  flushGearSaves();
  assert.equal(writes[1].req.revision,0);
  assert.deepEqual(writes[1].req.setup.ride,ridePresets.Baja);
  receiveGearProfile();
  active(1,"other");
  flushGearSaves();
  assert.equal(writes.length,2);
  assert.deepEqual(rideFor("brz"),ridePresets.Stock);
  assert.deepEqual(warnings,[]);
});
