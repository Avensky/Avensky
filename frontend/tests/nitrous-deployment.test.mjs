import test from "node:test";
import assert from "node:assert/strict";
import { ridePayload, saveBuild } from "../src/net/rideSetup.ts";
import { fleetBottleSelection, setCabinLayout } from "../src/game/heroes/cabinLayout.ts";
import { useHeroLoadouts } from "../src/vehicles/cosmetics/heroLoadouts.ts";

test("garage removal omits nitrous while preserving unrelated upgrades", () => {
  saveBuild("camaro", { stages: { turbo: 1, nitrous: 2 } });
  setCabinLayout("camaro", "bottle");
  assert.equal(ridePayload("camaro").ride.nitrous_bottle, true);
  assert.equal(ridePayload("camaro").ride.stages.nitrous, 2);
  setCabinLayout("camaro", "empty");
  assert.deepEqual(ridePayload("camaro").ride.stages, { turbo: 1 });
  assert.equal(ridePayload("camaro").ride.nitrous_bottle, undefined);
  saveBuild("unverified-model", { stages: { nitrous: 3 } });
  setCabinLayout("unverified-model", "bottle");
  assert.deepEqual(ridePayload("unverified-model"), {});
});

test("seat restoration leaves only a separately installed trunk bottle", () => {
  setCabinLayout("brz", "pair");
  assert.equal(ridePayload("frs").ride.nitrous_bottle, true);
  setCabinLayout("brz", "seat");
  assert.deepEqual(ridePayload("brz"), {});
  useHeroLoadouts.setState({ loadouts: { brz: { trunkProp: "blue-bottle" } } });
  assert.equal(ridePayload("brz").ride.nitrous_bottle, true);
  useHeroLoadouts.setState({ loadouts: {} });
  assert.deepEqual(ridePayload("brz"), {});
});

for (const id of ["timecar", "enforcer", "interceptor"]) {
  test(id + " cargo mount can be equipped and emptied without a seat swap", () => {
    setCabinLayout(id, "bottle");
    assert.equal(ridePayload(id).ride.nitrous_bottle, true);
    setCabinLayout(id, "empty");
    assert.deepEqual(ridePayload(id), {});
  });
}

test("marina selection explicitly installs and removes the A80 bottle only on its trial", () => {
  const car = "stage-supra-1998";
  setCabinLayout(car, "bottle");
  assert.deepEqual(fleetBottleSelection(car), { nitrous_bottle: true });
  for (const id of ["supra-1998", "stage-city-bus", "timecar", "stage-harbor-rib"]) {
    assert.deepEqual(fleetBottleSelection(id), {});
  }
  setCabinLayout(car, "empty");
  assert.deepEqual(fleetBottleSelection(car), { nitrous_bottle: false });
});

import { readKit, customize, recordReserve, refill, slots, useKits, linePressure } from "../src/vehicles/nitrousInventory.ts";
import { purgePulse } from "../src/vehicles/nitrousPulse.ts";
import { cargoFits } from "../src/vehicles/nitrousFits.ts";

test("each surveyed road trial transmits its own kit, including removals", () => {
  for (const id of Object.keys(cargoFits).filter(x=>x.startsWith("stage-"))) {
    setCabinLayout(id,"bottle");
    customize(id,{size:"Compact"});
    assert.deepEqual(fleetBottleSelection(id),{nitrous_bottle:true,nitrous_compact:true});
    setCabinLayout(id,"empty");
    assert.deepEqual(fleetBottleSelection(id),{nitrous_bottle:false});
  }
});

test("individual shelf inventory survives reload, cosmetic edits and slot changes", () => {
  const saved = new Map();
  const old = globalThis.localStorage;
  globalThis.localStorage = {getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  try {
    setCabinLayout("brz","pair");
    useHeroLoadouts.setState({loadouts:{brz:{trunkProp:"blue-bottle"}}});
    assert.equal(ridePayload("frs").ride.nitrous_count,3);
    recordReserve("FRS",.43);
    customize("brz",{mount:"Bronze",color:"Crimson"});
    assert.deepEqual(readKit("brz").Standard,[43,43,43]);
    assert.equal(readKit("brz").style.color,"Crimson");
    assert.equal(ridePayload("brz").ride.nitrous_fill,43);
    setCabinLayout("brz","seat");
    refill("brz",slots("brz","seat","blue-bottle"));
    assert.deepEqual(readKit("brz").Standard,[43,43,100]);
    customize("brz",{size:"Compact"});
    assert.equal(ridePayload("brz").ride.nitrous_compact,true);
    recordReserve("brz",0);
    assert.equal(ridePayload("brz").ride.nitrous_fill,0);
    assert.deepEqual(readKit("brz").Compact,[100,100,0]);
    recordReserve("brz",null);
    recordReserve("brz",NaN);
    assert.equal(useKits.getState().brz.Compact[2],0);
    recordReserve("brz",.82);
    assert.equal(readKit("brz").Compact[2],82);
    saved.set("avensky.nitrous.v1.brz",'{"Standard":[900,-3,null],"style":{"color":"constructor"}}');
    assert.deepEqual(readKit("brz").Standard,[100,100,100]);
    assert.equal(readKit("brz").style.color,"Blue");
  } finally {
    globalThis.localStorage=old;
    useHeroLoadouts.setState({loadouts:{}});
    setCabinLayout("brz","seat");
  }
});

test("vent fades once, pressure follows supply and drops under flow",()=>{
  assert.equal(purgePulse(1,1),0);
  assert.ok(purgePulse(1.04,1) > purgePulse(1.22,1));
  assert.equal(purgePulse(2,1),0);
  assert.equal(linePressure(null,false),null);
  assert.equal(linePressure(0,false),0);
  assert.equal(linePressure(1,false),950);
  assert.ok(linePressure(.5,true)<linePressure(.5,false));
});

import { selectPurgePort } from "../src/vehicles/nitrousInventory.ts";
import { portNames, ports, validPort, placeWisp, wisps } from "../src/vehicles/purgePorts.ts";
import { Object3D } from "three";

test("FR-S outlet choices persist independently of charge and emit mirrored plumes",()=>{
  const saved = new Map(), old = globalThis.localStorage;
  globalThis.localStorage = {getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  try {
    const before=useKits.getState().brz.Standard;
    for (const key of portNames) {
      selectPurgePort(key);
      assert.equal(readKit("brz").port,key);
      assert.deepEqual(readKit("brz").Standard,before);
      const left=new Object3D(),right=new Object3D();
      for(let i=0;i<wisps;i++){
        for (const side of [-1,1]) placeWisp(side<0?left:right,ports[key],side,i,.08,purgePulse(.08,0));
        assert.equal(left.position.x,-right.position.x);
        assert.ok(right.position.y>=ports[key].y && right.scale.x>0);
      }
    }
    assert.equal(validPort("constructor"),"Fenders");
  } finally {selectPurgePort("Fenders");globalThis.localStorage=old;}
});
