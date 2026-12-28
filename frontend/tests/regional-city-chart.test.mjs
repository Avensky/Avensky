import assert from "node:assert/strict";
import test from "node:test";
import {
  admittedCityChart, cityFreeDrive, decodeCityChart, relativePosition, residentialPins,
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
