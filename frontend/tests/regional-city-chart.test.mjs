import assert from "node:assert/strict";
import test from "node:test";
import {
  bayLoopOrder, bayLoopView, bayView, districtLabels, loganRevision, departureName, admittedCityChart, cityFit, cityScale, cityFreeDrive, closestStops, decodeCityChart, installedStops, relativePosition, residentialPins,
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

test("Full map fits the actual road extent on both phone orientations", () => {
  const streets = decodeCityChart([2, "-5000,-2000,5000;4999,-2000,5000;"]);
  assert.deepEqual([streets.width,streets.depth], [10000,20000]);
  for (const aspect of [.5,1,2,3]) {
    const range = cityFit(streets.width,streets.depth,aspect);
    const zoom = Math.max(streets.width / (range * Math.max(1,aspect)),
      streets.depth / (range / Math.min(1,aspect)));
    assert.ok(zoom > .88 && zoom < .91);
  }
});

test("scale bars measure real world distance across the fitted city and local details", () => {
  for (const width of [320,700,1200]) for (const metres of [.25,2,20,100]) for (const miles of [true,false]) {
    const scale = cityScale(metres,width,miles);
    const [length,unit] = scale.label.split(" ");
    const factor = {mi:1609.344,ft:.3048,km:1000,m:1}[unit];
    assert.ok(miles ? ["ft","mi"].includes(unit) : ["m","km"].includes(unit));
    assert.ok(scale.pixels <= width * .3 + .001 && scale.pixels > 0);
    assert.ok(Math.abs(Number(length)*factor - metres * scale.pixels) < .001);
  }
});

test("Bay map gives context to the real start without inventing street links or labelling other worlds", () => {
  const home = { x: 2980, z: 1615, name: "Barrio Logan" };
  const ib = { x: 4518, z: 14751, name: "Imperial Beach" };
  const homes = [home,ib];
  assert.equal(departureName(home, homes), "Barrio Logan");
  assert.equal(departureName(ib, homes), "Imperial Beach");
  assert.equal(departureName({x:2541,z:10480}, homes), "Silver Strand");
  assert.equal(departureName({x:0,z:0}, homes), "");
  assert.deepEqual(districtLabels("elsewhere", home, 400, 360, 10, homes, home, home), []);
  for (const [width,height] of [[320,460],[640,246],[1240,700]]) {
    const unit = 1.12 * Math.max(16000/width, 19800/height);
    const labels = districtLabels(loganRevision, { x:-860,z:5600 }, width, height, unit, homes, home, home);
    for (const name of ["Coronado Bridge","I-5","Downtown edge"]) assert.ok(labels.some(l => l.name === name));
    const aspect = width / height;
    const focus = bayView(aspect);
    for (const p of [home, {x:-940,z:0}, {x:1006,z:2775}, {x:3250,z:2395}]) {
      assert.ok(Math.abs(p.x - focus.x) * 2 < focus.range * Math.max(1,aspect));
      assert.ok(Math.abs(p.z - focus.z) * 2 < focus.range / Math.min(1,aspect));
    }
  }
});

test("Bay Loop fits both orientations and numbers only supplied pavement in the current installation", () => {
  const spans = "822,1482,1;3602,2750,1;7322,2825,1;7322,2020,1;5245,1270,1;4000,795,1;1125,-425,1;1387,503,1;";
  const reply = { world_id: 7, main_world_id: 7, map: "binational_practice", map_revision: loganRevision,
    profile_id: "driver", native: {source: "regional_mixed", halted: false}, road_overview: [2, spans] };
  const chart = admittedCityChart(reply, 7, loganRevision);
  const forward = bayLoopOrder(chart.bay, false), back = bayLoopOrder(chart.bay, true);
  assert.deepEqual(forward.map(p => p.name), ["Barrio Logan", "I-5 South", "Palm Ave West",
    "Imperial Beach", "Coronado Cays", "Silver Strand", "Orange / Fourth", "Coronado Bridge"]);
  assert.deepEqual(back.map(p => p.name), ["Barrio Logan", "Coronado Bridge", "Pomona / Third",
    "Silver Strand", "Coronado Cays", "Imperial Beach", "Palm Ave East", "I-5 North"]);
  assert.equal(back[1].pavement, forward[7].pavement);
  for (const district of forward) {
    assert.equal(district.pavement, "M" + (district.x - 1) + " " + district.z + "h2");
    assert.ok(chart.strips.some(strip => strip.d.includes(district.pavement)));
  }
  for (const [w,h] of [[320,460],[375,170],[640,246],[1240,700]]) {
    const fit = bayLoopView(forward, w/h), unit = fit.range / Math.min(w,h);
    for (const p of forward) {
      assert.ok(Math.abs((p.x - fit.x) / unit + p.dx) + 11 < w/2);
      assert.ok(Math.abs((p.z - fit.z) / unit + p.dy) + 11 < h/2);
      for (const other of forward) if (p !== other) {
        const dx = (p.x - other.x) / unit + p.dx - other.dx;
        const dy = (p.z - other.z) / unit + p.dy - other.dy;
        assert.ok(Math.hypot(dx, dy) >= 22, p.name + " overlaps " + other.name);
      }
    }
  }
  for (const patch of [{main_world_id:8}, {profile_id:null}, {map_revision:"other"},
    {road_overview:[2, spans.replace("7322,2020,1;", "")]},
    {road_overview:[2, spans.replace("1387,503,1;", "")]}]) {
    assert.equal(admittedCityChart({...reply, ...patch}, 7, patch.map_revision ?? loganRevision).bay, undefined);
  }
});
