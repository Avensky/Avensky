import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { detailedCityPlacements, indexCitySectors, isCitySkyline, nearbyCityObjects, sectorAt, threeCityRanges, visibleCityDistrict } from "../src/world/threeCityStreaming.ts";

import { isCityScenery, nearScenery } from "../src/worldBuilder/props/sceneryDetail.ts";
import { structureDistance } from "../src/worldBuilder/scene/transitFit.ts";

const map = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json",import.meta.url)));
const objects = map.authored_layout.objects;
const catalog = JSON.parse(readFileSync(new URL("../../avenlab-server/src/assets/models/tricity-buildings.json",import.meta.url))).assets;

test("native scenery streams by rotated footprint; moving districts replaces scenery and keeps elevated surfaces", () => {
  const index = indexCitySectors(objects);
  const near = (x,z)=>nearbyCityObjects(index,sectorAt(x),sectorAt(z),250);
  const models=objects.filter(o=>o.model);
  const west=models.reduce((a,b)=>a.position[0]<b.position[0]?a:b);
  const east=models.reduce((a,b)=>a.position[0]>b.position[0]?a:b);
  const left=near(west.position[0],west.position[2]);
  const right=near(east.position[0],east.position[2]);
  assert.ok(left.includes(west) && !left.includes(east));
  assert.ok(right.includes(east) && !right.includes(west));
  assert.ok(left.length<objects.length/2 && right.length<objects.length/2);
  const deck={position:[0,18,0],size:[12,1,920],yaw:90};
  const long=indexCitySectors([deck]);
  assert.deepEqual(nearbyCityObjects(long,sectorAt(450),0,0),[deck]);
  assert.deepEqual(nearbyCityObjects(long,0,sectorAt(450),0),[]);
  assert.equal(new Set(left).size,left.length);
});

test("all city shells have a closed footprint, an independent roof and a bounded collision cost", () => {
  assert.equal(catalog.length,46);
  for(const model of catalog) {
    assert.deepEqual(model.colliders.map(c=>c.role),["floor","walls","roof"], model.id);
    const [floor,walls,roof]=model.colliders;
    assert.ok(floor.vertices.length>=3 && floor.vertices.length<=8);
    assert.equal(walls.indices.length,floor.vertices.length*2);
    assert.equal(roof.indices.length,floor.vertices.length-2);
    for(const c of model.colliders) {
      for(const tri of c.indices) assert.ok(tri.every(k=>Number.isInteger(k) && k>=0 && k<c.vertices.length));
      for(const v of c.vertices) assert.ok(v.every(Number.isFinite));
    }
  }
});

test("nearby buildings retain full-detail slots even when fixtures are nearer the camera", () => {
  const fixture = { asset: "tricities-industrial-prop-bin" };
  const building = { asset: "tricities-ridge-library" };
  const nearest = [...Array(5).fill(fixture), ...Array(16).fill(building)].map((o, i) => ({ ...o, id: String(i) }));
  assert.deepEqual(detailedCityPlacements(nearest, "fast", "auto"), ["0", "5", "6", "7", "8", "9", "10", "11", "12", "13"]);
  assert.equal(detailedCityPlacements(nearest, "balanced", "auto").length, 18);
  assert.equal(detailedCityPlacements(nearest, "balanced", "high").length, 19);
  assert.deepEqual(detailedCityPlacements(nearest, "fast", "low"), []);
  const unique = Array.from({length: 40}, (_, i) => ({id: String(i), asset: "tricities-building-" + i}));
  assert.equal(detailedCityPlacements(unique, "fast", "auto").length, 3);
  const warehouse = { model: {asset: "tricities-industrial-freight-court"}, position: [0,0,0], size: [90,12,20], yaw: 90 };
  assert.equal(structureDistance(warehouse, {x: 0, y: 2, z: 47}), 2);
});

test("long industrial lots stream at their gates and release after the driver leaves", () => {
  const lot = { piece: "stage-refinery", position: [10, 5, 0], size: [400, 20, 40], yaw: 90 };
  const gate = { x: 10, y: 6, z: 350 };
  assert.ok(nearScenery(lot, gate, false));
  assert.equal(nearScenery(lot, { ...gate, x: 395, z: 0 }, false), false);
  assert.equal(nearScenery(lot, { ...gate, z: 380 }, false), false);
  assert.ok(nearScenery(lot, { ...gate, z: 380 }, true));
  assert.equal(nearScenery(lot, { ...gate, z: 400 }, true), false);
  assert.equal(isCityScenery("stage-tree-maple-2"), false);
  assert.ok(isCityScenery("stage-container-ship"));
  assert.ok(isCityScenery("stage-prop-139"));
});

test("a driver sees distant building designs without streaming distant equipment", () => {
  const {skyline, middle, clip} = threeCityRanges(500, true, false);
  assert.equal(skyline, 4000); assert.equal(middle, 650); assert.ok(clip > skyline);
  assert.equal(threeCityRanges(500, true, true).skyline, 1600);
  assert.equal(threeCityRanges(250, false, false).skyline, 250);
  const make = (id, x, asset) => ({id, position:[x,0,0], size:[12,8,20], yaw:0, model:{asset}});
  const building = make("tower", 3000, "tricities-tower");
  const fixture = make("lamp", 3000, "tricities-industrial-prop-lamp-assembly-a");
  const block = make("near", 100, "tricities-suburbs-market-row");
  const end = make("past the horizon", 5000, "tricities-flatiron");
  const mall = {...make("mall", 3020), piece:"north-market-galleria"};
  const all = [building,fixture,block,end,mall];
  const designs = all.filter(isCitySkyline);
  const index = indexCitySectors(all);
  assert.deepEqual(visibleCityDistrict(index, designs, 0, 0, 500, skyline).map(o=>o.id).sort(), ["mall","near","tower"]);
  const travelled = visibleCityDistrict(index, designs, sectorAt(3000), 0, 500, skyline);
  assert.ok(travelled.includes(fixture) && travelled.includes(building) && travelled.includes(end));
});
