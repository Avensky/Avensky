import assert from "node:assert/strict";
import test from "node:test";
import { vehicleDirectory } from "../src/game/alpha/vehicleDirectory.ts";
import { garageCatalog } from "../src/game/heroes/garageAccess.ts";
import { workshopResults } from "../src/game/heroes/workshopGroups.ts";
import { normalizedRoad, stagingTestVehicles, workshopTrucks } from "../src/vehicles/stagingTestVehicles.ts";
import { pickupVoice } from "../src/audio/pickupVoice.ts";
import { streetPackage, factoryStreet } from "../src/vehicles/cosmetics/streetParts.ts";
import prices from "../../avenlab-server/src/assets/garage-market.json" with { type: "json" };

const cab = "review-tacoma-single-cab", ford = "review-cars3-ford-f-150-raptor";
const fleet = [...normalizedRoad,...workshopTrucks,...stagingTestVehicles];
const directory = vehicleDirectory([],fleet,new Set(fleet.map(row=>row.id)));
const search = (query, entries = directory) => workshopResults(entries,"cars",
  {query,mode:"Class",group:"",access:"",anchor:0},null,[]).results.map(row=>row.id).sort();

test("search and purchase use one base title for each Mexican GTR option",()=>{
  assert.deepEqual(search("Mexican GTR"), [cab]);
  assert.deepEqual(search(streetPackage(cab).label),[cab]);
  assert.deepEqual(search("Mexican GTR",garageCatalog(directory,[cab])),[cab]);
  assert.ok(prices[cab]>0);
  assert.equal(workshopTrucks.filter(row=>row.id===cab).length,1);
  assert.deepEqual(search(streetPackage(ford).label),[]);
  assert.equal(prices[ford],undefined);
  assert.deepEqual(search("Mexican GTR",garageCatalog(directory,["review-tacoma-baja"])),[]);
  assert.deepEqual(Object.keys(prices).filter(k=>/mexican|black-cherry|canyon-copper/.test(k)),[]);
});

test("twin-turbo V8 audio can be removed independently and stays off unrelated vehicles",()=>{
  for (const id of [cab,ford]) {
    const twin = pickupVoice(id, {...factoryStreet.parts, turbos:true});
    assert.equal(twin.profile.cylinders,8);
    assert.equal(twin.engineSetup.kit,"twin");
    const stock = pickupVoice(id,{...streetPackage(id).look.parts,turbos:false});
    assert.equal(stock.engineSetup,undefined);
    assert.equal(stock.profile.cylinders,id===cab?4:8);
  }
  for (const id of ["review-tacoma-baja","skyline34","stage-nissan-gt-r-black-edition","sierra"]) {
    assert.equal(streetPackage(id),undefined);
    assert.equal(pickupVoice(id, {turbos:true}).engineSetup,undefined);
  }
});
