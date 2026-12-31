import assert from "node:assert/strict";
import test from "node:test";
import work from "../../avenlab-server/src/assets/regional-work-fleet.json" with {type:"json"};
import road from "../../avenlab-server/src/assets/regional-road-fleet.json" with {type:"json"};
import { AMBULANCE_ID } from "../src/vehicles/emergency/emergencyLenses.ts";
import { applyRoadSetup, checkRoadSetup, fleetSuspension, ridePresets, ridePayload,
  saveRide, saveTires, stockRide } from "../src/net/rideSetup.ts";
import { supportsActiveSuspension, supportsHeroSetup, supportsFleetSetup, suspensionSettings } from "../src/net/suspensionKits.ts";
import { compounds, stockTires, supportsTires, tiresFor, validTireSetup } from "../src/net/tireSetup.ts";
import { commitGear, installedGear, validGear } from "../src/game/heroes/buildRecipe.ts";

test("Dry Sport restores its rates without granting a paid kit, including older named presets",()=>{
  const id = "brz";
  try {
    applyRoadSetup(id,"sport");
    const free = installedGear(id);
    assert.equal(free.suspension.setting,null);
    assert.deepEqual(free.suspension.ride,suspensionSettings.sport.ride);
    assert.equal(free.tires.setup.compound,"track");
    applyRoadSetup(id,"factory");
    const kit = setting => ({...free,suspension:{setting,stage:0,ride:suspensionSettings[setting].ride}});
    assert.ok(commitGear(id,kit("sport"),[]));
    assert.deepEqual(installedGear(id),free);
    for (const setting of ["street","lift","left"]) assert.equal(commitGear(id,kit(setting),[]),false);
    assert.deepEqual(installedGear(id),free);
    assert.ok(commitGear(id,kit("sport"),["springs"]));
    assert.equal(installedGear(id).suspension.setting,"sport");
  } finally { applyRoadSetup(id,"factory"); }
});

test("the same bounded tire settings reach the right home departure payload for each road chassis",()=>{
  const heroes=["ae86","brz","camaro","supra","mini","fortuner","landcruiser","cx30","sierra",
    "enforcer","interceptor","charger70","skyline34","timecar"];
  const fleet=[...work,...road,"review-tacoma-baja","stage-supra-1998",AMBULANCE_ID];
  for(const vehicle of [...heroes,...fleet]){
    const regional=fleet.includes(vehicle);
    assert.equal(supportsFleetSetup(vehicle),regional,vehicle);
    assert.equal(supportsHeroSetup(vehicle),!regional,vehicle);
    assert.equal(supportsTires(vehicle),true,vehicle);
    assert.equal(supportsActiveSuspension(vehicle),!regional||vehicle==="stage-supra-1998",vehicle);
    const payload=()=>regional?fleetSuspension(vehicle):ridePayload(vehicle);
    const custom={...ridePresets.Rally,compression:0};
    try {
      saveRide(vehicle,custom);
      for (const compound of compounds) {
        const tires={...stockTires,compound,width:2,sidewall:-1,pressure:-2};
        saveTires(vehicle,tires);
        assert.deepEqual(payload(),{[regional?"suspension":"ride"]:{
          ...custom,tire_setup:tires,...(!regional && {gearbox:"stock"}),
        }},vehicle);
        assert.equal(checkRoadSetup(stockRide,tires,{}).preset,undefined);
      }
      applyRoadSetup(vehicle,"factory");
      assert.deepEqual(payload(),{},vehicle);
      assert.equal(tiresFor(vehicle),stockTires);
    } finally {
      saveRide(vehicle,stockRide);
      saveTires(vehicle,stockTires);
    }
  }
});

test("stock saves stay compact, arbitrary tire fields and unsuitable vehicles are excluded",()=>{
  const zero={...stockTires,width:0,sidewall:0,pressure:0};
  saveTires("brz",zero);
  assert.equal(tiresFor("brz"),stockTires);
  assert.ok(validTireSetup("brz",stockTires));
  for(const patch of [{width:-3},{pressure:3},{width:1.2},{sidewall:null},{pressure:"1"},
    {radius:1},{grip:1},{compound:"snow"},{front:1}]){
    const setup={...stockTires,...patch};
    assert.equal(validTireSetup("brz",setup),false,JSON.stringify(patch));
    assert.equal(validGear("brz",{tires:{setup,stage:0}}),false);
  }
  for(const id of ["tank","louisiana","stage-forklift","unknown","stage-tatra-815"]){
    assert.equal(supportsTires(id),false);
    assert.deepEqual(fleetSuspension(id),{});
  }
  const tireStage=stage=>({tires:{setup:stockTires,stage}});
  assert.equal(validGear("brz",tireStage(3)),true);
  assert.equal(validGear("sierra",tireStage(3)),false);
  assert.equal(validGear("review-tacoma-baja",tireStage(1)),false);
});
