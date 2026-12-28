import assert from "node:assert/strict";
import test from "node:test";
import {
  admittedCityChart, cityFreeDrive, closestStops, decodeCityChart, installedStops, relativePosition, residentialPins,
} from "../src/ui/Minimap/cityChart.ts";

test("Free Drive opens the city map without revealing other modes", () => {
  assert.equal(cityFreeDrive("binational_practice", false), true);
  assert.equal(cityFreeDrive("binational_practice", true), false);
  assert.equal(cityFreeDrive("harbor_loop", false), false);
  assert.equal(cityFreeDrive(undefined, false), false);
});

test("roads reach undiscovered districts in signed world coordinates", () => {
  const chart = decodeCityChart([2, "-501,-3,5;0,0,10;1,0,10;3000,10,1;"]);
  assert.deepEqual(chart.strips, [
    { z: -2000, d: "M-6 -1001h10" },
    { z: 0, d: "M0 1h20M0 3h20" },
    { z: 6000, d: "M20 6001h2" },
  ]);
  assert.equal(chart.x, 8);
  assert.equal(chart.z, 2500);
  assert.ok(chart.range >= 7004);
});

test("only the active native room may provide a bounded city chart", () => {
  const reply = { map: "binational_practice", world_id: 5, map_revision: "a",
    native: { source: "regional_mixed", halted: false }, road_overview: [4, "-1,2,3;"] };
  assert.ok(admittedCityChart(reply, 5, "a"));
  assert.equal(admittedCityChart(reply, 6, "a"), null);
  assert.equal(admittedCityChart(reply, 5, "b"), null);
  assert.equal(admittedCityChart({ ...reply, native: { ...reply.native, halted: true } }, 5, "a"), null);
  assert.equal(admittedCityChart({ ...reply, native: null }, 5, "a"), null);
  for (const bad of [null, [1, "0,0,1;"], [4, "0,0,-1;"], [4, "0,0,1"], [2, "0,0,1;".repeat(90000)]])
    assert.equal(decodeCityChart(bad), null);
});

test("mark only the designated garage bays and give the driver's direction from home", () => {
  const pins = residentialPins({ authored_layout: { objects: [
    { id: "residence-logan-home-bay", position: [0, 57, 0] },
    { id: "residence-imperial-beach-bay", position: [-100, 32, 100] },
    { id: "unrelated", position: [0, 0, 0] },
  ] } });
  assert.deepEqual(pins, [
    { name: "Barrio Logan", x: 0, z: 0 },
    { name: "Imperial Beach", x: -100, z: 100 },
  ]);
  assert.equal(relativePosition(pins[0], pins[1], false), "141 m SW");
  assert.equal(relativePosition(pins[0], { x: 0, z: -1609 }, true), "1.0 mi N");
  assert.equal(relativePosition(pins[0], pins[0], true), "Here");
});

test("garage pins use the same fixed grid origin as the parking service", () => {
  const map = { layout: {kind: "fixed_grid", origin: [2, -3]}, cell: [30,20],
    authored_layout: {objects: [{id: "residence-logan-home-bay", position: [10,0,9]}]} };
  const [home] = residentialPins(map);
  assert.deepEqual([home.x,home.z], [70,-51]);
});

test("only reachable street pins use native world coordinates, with fuel ranked by driver distance", () => {
  const marker = (id, name) => ({ id: "civic-" + id, name: name + " · street reference", solid: false, position: [3,4,5] });
  const objects = [
    marker("palm-fuel-frontage","Palm"), marker("park-frontage","Park"), marker("closed-fuel-frontage","Closed"),
    marker("palm-arrival","Entry"), marker("palm-facility","Building"),
    { ...marker("unused-frontage","Building"), solid: true }, marker("bad-frontage","Bad"),
    marker("harbor-fuel-frontage","Harbor"),
  ];
  const map = { map_id:"binational_practice", combat_world_id:7, map_revision:"test", authored_layout:{objects},
    layout:{kind:"fixed_grid", origin:[2,-3]}, cell:[30,20] };
  const reply = { world_id:7, main_world_id:7, profile_id:"driver", map:map.map_id, map_revision:"test",
    native:{ source:"regional_mixed", halted:false, point_loma_start:[30,-10], civic_stops: [
      {id:"civic-palm-fuel-frontage",x:100,z:80}, {id:"civic-park-frontage",x:10,z:-10},
      {id:"civic-palm-arrival",x:9,z:-9}, {id:"civic-palm-facility",x:8,z:-8},
      {id:"civic-unused-frontage",x:7,z:-7}, {id:"civic-bad-frontage",x:Infinity,z:5},
      {id:"civic-unknown-frontage",x:10,z:10}, {id:"civic-palm-fuel-frontage",x:3,z:4},
      {id:"civic-harbor-fuel-frontage",x:-20,z:-20}, null,
    ] } };
  const pin = "d".repeat(64);
  const stops = installedStops(map,reply,pin);
  assert.deepEqual(stops.map(p => p.name),["Palm","Park","Harbor"]);
  const near = closestStops(stops,{x:0,z:0});
  assert.deepEqual(near.map(p => p.name),["Park","Harbor","Palm"]);
  assert.deepEqual(near.find(p => p.fuel),{placeId:"civic-harbor-fuel-frontage",name:"Harbor",x:-20,z:-20,fuel:true});
  assert.equal(closestStops(stops,{x:90,z:80}).find(p => p.fuel).name,"Palm");
  assert.equal(stops[0].name,"Palm");
  for (const patch of [{world_id:8},{map_revision:"old"},{native:null},{native:{...reply.native,halted:true}},
    {native:{...reply.native,civic_stops:undefined}}]) {
    assert.deepEqual(installedStops(map,{...reply,...patch},pin),[]);
  }
});

test("Point Loma fuel requires the admitted grid and matching installed collision", () => {
  const map = { map_id:"binational_practice", combat_world_id:7,
    map_revision:"60cf963c1bfc50b45c19c9d8dadf60392f7368ac81520fa9ee47d3c4ea159f87" };
  const reply = { world_id:7, main_world_id:7, profile_id:"driver", map:map.map_id, map_revision:map.map_revision,
    native:{ source:"regional_mixed", halted:false, point_loma_start:[-54,8],
      manifest_sha256:"d9d4cc503932af299a2be07db0b65a7da645462234b87f99931b7e263dda543f",
      collision_sha256:"3120008244452b3ae9a5c2d899f2563d4e42435ff78ba9e3e4a63b926ee2e14c" } };
  const pin = "b".repeat(64);
  assert.deepEqual(installedStops(map,reply,pin), [{placeId:"point-loma-start",name:"Point Loma start",x:-54,z:8,fuel:true}]);
  for (const patch of [{point_loma_start:null},{point_loma_start:[10,NaN]},{collision_sha256:pin},{manifest_sha256:pin}]) {
    assert.deepEqual(installedStops(map,{...reply,native:{...reply.native,...patch}},pin),[]);
  }
  assert.deepEqual(installedStops(map,{...reply,profile_id:""},pin),[]);
});
