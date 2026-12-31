import assert from "node:assert/strict";
import test from "node:test";
import { Bone, Group } from "three";
import { cityElectra, sheriffElectra, touringElectra, electraReleaseReady, touringElectraReady, electraRiders } from "../src/vehicles/electraFleet.ts";
import { occupiesElectra } from "../src/vehicles/electraSeat.ts";
import { bindElectraRider } from "../src/vehicles/tools/electraRider.ts";
import { electraGlides, stagingTestVehicle, stagingTestVehicles } from "../src/vehicles/stagingTestVehicles.ts";
import { vehicleDirectory } from "../src/game/alpha/vehicleDirectory.ts";
import { workshopResults } from "../src/game/heroes/workshopGroups.ts";
import { buildLabel } from "../src/vehicles/fleetFamilies.ts";
import pins from "../scripts/staging-electra-glide.json" with { type: "json" };
import catalogs from "../scripts/staging-private-asset-catalogs.json" with { type: "json" };

test("private release requires both liveries and both riders; editor inventory stays independent", () => {
  assert.ok(catalogs.includes("frontend/scripts/staging-electra-glide.json"));
  const paths = pins.map(pin => pin.url);
  assert.deepEqual(paths.toSorted(), [...electraGlides.map(bike => bike.url), ...Object.values(electraRiders)].toSorted());
  assert.ok(electraReleaseReady(url => paths.includes(url)));
  assert.ok(touringElectraReady(url => paths.includes(url)));
  const touringPath = stagingTestVehicle(touringElectra).url;
  for (const omit of paths) {
    assert.equal(electraReleaseReady(url => url !== omit), omit === touringPath);
    assert.equal(touringElectraReady(url => url !== omit), omit !== touringPath && !Object.values(electraRiders).includes(omit));
  }
  for (const bike of electraGlides) {
    assert.equal(stagingTestVehicle(bike.id), bike);
    assert.ok(!stagingTestVehicles.includes(bike));
  }
});

test("Law lists one police motorcycle family and a search selects the exact build", () => {
  const bikes = vehicleDirectory([], electraGlides, new Set([cityElectra, sheriffElectra, touringElectra]));
  const search = query => workshopResults(bikes, "law", { query, mode:"Class", group:"", access:"trial" }).results.map(item => item.id);
  assert.deepEqual(search("Harley police motorcycle"), [sheriffElectra]);
  assert.deepEqual(search("city police"), [cityElectra]);
  assert.deepEqual(search("sheriff"), [sheriffElectra]);
  assert.equal(buildLabel(sheriffElectra), "Sheriff");
  assert.equal(buildLabel(cityElectra), "City Police");
  assert.deepEqual(search("touring"), []);
  const road = workshopResults(bikes, "cars", {query:"Electra",mode:"Class",group:"Motorcycles",access:"trial"}).results;
  assert.deepEqual(road.map(item=>item.id), [touringElectra]);
  assert.equal(road[0].group, "Motorcycles");
});

test("snapshots distinguish local and remote riders, parked bikes and occupied transit seats", () => {
  const entities = [{id:"me"}, {id:"peer", driver:{body:"female"}}, {id:"empty"}];
  assert.equal(occupiesElectra("me", "me", false, entities), true);
  assert.equal(occupiesElectra("peer", "me", false, entities), true);
  assert.equal(occupiesElectra("peer", "me", true, entities), false);
  assert.equal(occupiesElectra("empty", "me", false, entities), false);
  assert.equal(occupiesElectra("me", "me", false, []), false);
  assert.equal(occupiesElectra("peer", "me", false, [...entities,{id:"bus",bus_riders:[["peer",0,false]]}]), false);
  assert.equal(occupiesElectra("me", "me", false, [...entities,{id:"kayak",paddle_crew:["me",0,0,0]}]), false);
});

test("rider skin interpolates fitted local transforms and clamps to both authored locks", () => {
  const root = new Group(), bone = new Bone(), motion = new Group();
  bone.userData.deltaIndex = 0;
  motion.name = "Motion";
  motion.userData.steer = Array.from({length:201}, (_, i) => [i,0,0,0,0,0,1]);
  root.add(bone, motion);
  const steer = bindElectraRider(root);
  assert.equal(bone.position.x, 100);
  steer(-31); assert.equal(bone.position.x, 0);
  steer(.15); assert.ok(Math.abs(bone.position.x - 100.5) < 1e-8);
  steer(31); assert.equal(bone.position.x, 200);
  assert.throws(() => bindElectraRider(new Group()), /missing/);
});
