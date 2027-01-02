import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as settle } from "node:timers/promises";
import { previewSuspension } from "../src/game/preview/suspensionPreview.ts";
import { setGarageCopyContext } from "../src/net/garageCopyContext.ts";
import { bindGearTransport, flushGearSaves, receiveGearProfile } from "../src/net/garageGearSync.ts";
import { applyRoadSetup, fittedSetting, fleetSuspension, installSuspension, rideFor,
  ridePayload, ridePresets, saveRide, saveTires } from "../src/net/rideSetup.ts";
import { suspensionSettings } from "../src/net/suspensionKits.ts";
import { allTerrainTires, stockTires } from "../src/net/tireSetup.ts";

for (const vehicle of ["brz", "review-tacoma-baja"]) {
  test(vehicle + " keeps the last confirmed suspension through copy switches and stale reconnects", async t => {
    const hero = vehicle === "brz";
    const slot = "suspension-" + vehicle;
    const key = vehicle + "#2";
    const writes = [], warnings = [];
    const select = (copy, record) => {
      const base = hero ? vehicle : "review-tacoma-single-cab";
      setGarageCopyContext("driver", slot, { [base]:copy }, hero ? {} : { [base]:vehicle });
      receiveGearProfile({ id:"driver", active_character_id:slot, progression:{ garage_gear:{ [key]:record } } });
    };
    t.after(() => { receiveGearProfile(); setGarageCopyContext(null, null, {}); });
    bindGearTransport(async (_action, request) => {
      writes.push(request);
      return { key, character_slot_id:slot, revision:request.revision + 1 };
    }, () => warnings.push(true));
    const departure = () => hero ? ridePayload(vehicle) : fleetSuspension(vehicle);
    const original = { revision:1, setup:{
      ride:ridePresets.Rally, setting:null, tires:allTerrainTires, stages:{ tires:0, suspension:0 },
    } };
    select(2, original);
    const tune = { ...ridePresets.Baja, spring:1, compression:2, rebound:-1, rear:2 };
    if (hero) installSuspension(vehicle, "lift");
    else saveRide(vehicle, tune);
    const expected = hero
      ? { ride:{ ...suspensionSettings.lift.ride, air_preset:"lift", tire_setup:allTerrainTires, gearbox:"stock" } }
      : { suspension:{ ...tune, tire_setup:allTerrainTires } };
    flushGearSaves();
    await settle();
    assert.deepEqual(departure(), expected);
    const cancel = previewSuspension(vehicle, null, ridePresets.Circuit);
    assert.deepEqual(departure(), expected, "a preview must never change Drive Out");
    cancel();
    select(1, original);
    assert.deepEqual(departure(), {});
    receiveGearProfile();
    select(2, original);
    assert.deepEqual(departure(), expected, "revision 1 must not undo a confirmed revision 2");
    assert.equal(fittedSetting(vehicle), hero ? "lift" : null);

    // A later tire-only edit must keep the kit or all six manual settings.
    saveTires(vehicle, stockTires);
    flushGearSaves();
    await settle();
    assert.deepEqual(writes[1].setup.ride, writes[0].setup.ride);
    assert.equal(writes[1].setup.setting, writes[0].setup.setting);
    assert.deepEqual(rideFor(vehicle), writes[0].setup.ride);
    applyRoadSetup(vehicle, "factory");
    flushGearSaves();
    await settle();
    receiveGearProfile();
    select(2, { revision:3, setup:writes[1].setup });
    assert.deepEqual(departure(), {}, "a confirmed factory reset must also survive");
    assert.equal(fittedSetting(vehicle), "stock");
    select(2, { ...original, revision:5 });
    assert.deepEqual(rideFor(vehicle), ridePresets.Rally, "a newer confirmed edit still wins");
    flushGearSaves();
    await settle();
    assert.deepEqual(writes.map(w => [w.garage_copy, w.revision]), [[2,1],[2,2],[2,3]]);
    assert.deepEqual(warnings, []);
  });
}
