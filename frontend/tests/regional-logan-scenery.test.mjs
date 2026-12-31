import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { loganScenery } from "../src/world/loganScenery.ts";
import { plantPlacements } from "../src/world/palmPlacements.ts";

function strip(left, right, near, far, y, layer = 2) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([
    left,y,near, left,y,far, right,y,far, right,y,near,
  ], 3));
  geometry.setIndex([0,1,2,0,2,3]);
  return { layer, geometry };
}
function points(layers, layer) {
  return layers.filter(piece => layer == null || piece.layer === layer).flatMap(({ geometry }) => {
    const p = geometry.getAttribute("position");
    return Array.from({ length: p.count }, (_,i) => [p.getX(i),p.getY(i),p.getZ(i)]);
  });
}

test("Coronado parapets follow loaded strips and leave missing pavement open", () => {
  const left = strip(928,1002,2765.5,2784.5,38);
  const right = strip(1012,1076,2765.5,2784.5,40);
  const original = left.geometry.getAttribute("position").array.slice();
  const scene = loganScenery(1006,2775,[[left],[right]],false);
  const cap = points(scene,17);
  assert.ok(cap.length > 100);
  assert.ok(cap.every(([x,y,z]) => (x <= 1002 || x >= 1012) &&
    Math.abs(y-(x < 1012 ? 39.04 : 41.04)) < .001 && Math.abs(z-2775) > 9.3));
  assert.ok(points(scene).some(([,y]) => y < 0));
  assert.deepEqual(left.geometry.getAttribute("position").array, original);
  assert.deepEqual(loganScenery(1006,2775,[],true), []);
  assert.deepEqual(loganScenery(1006,2775,[[strip(928,1076,2765,2785,1)]],false), []);
});

test("a lower road under the bridge rules out piers through it", () => {
  const high = strip(980,1030,2765.5,2784.5,38);
  const low = strip(995,1020,2740,2800,3);
  const scene = loganScenery(1006,2775,[[high],[low]],false);
  assert.ok(points(scene,14).length);
  assert.ok(points(scene).every(([,y]) => y >= 36));
});

test("Logan arrival shows nearby shells and trees, keeps the driveway and native lane open", () => {
  const road = strip(2800,3100,1639,1649,29.86);
  const land = strip(2800,3100,1500,1800,35,1);
  const scene = loganScenery(2964,1644,[[road,land]],false);
  const palms=plantPlacements(scene);
  assert.ok(palms.length && palms.every(p=>p.kind==="palm" && p.y===35 && p.radius===2.3 &&
    Math.abs(p.z-1644)>5+p.radius && (Math.abs(p.x-2980)>=32+p.radius || Math.abs(p.z-1615)>=34+p.radius)));
  assert.equal(points(scene,13).length,0);
  // Layer 12 still carries a cottage in this district.
  assert.ok(points(scene,12).length && points(scene,9).length);
  assert.ok(points(scene,8).some(([,y]) => y === 30));
  assert.ok(scene.every(s => s.layer >= 7 && s.layer <= 17));
  assert.ok(points(scene).every(([x,,z]) => Math.abs(z-1644) > 5 &&
    (Math.abs(x-2980) >= 32 || Math.abs(z-1615) >= 34)));
  assert.deepEqual(loganScenery(2964,1644,[[strip(2800,3100,1500,1800,29)]],false), []);
});

test("Chicano Park color panels and Downtown windows stay local in the road camera", () => {
  const park = strip(1750,1930,1870,1880,15);
  const drive = loganScenery(1844,1876,[[park]],false);
  assert.ok(points(drive,16).length && plantPlacements(drive).length);
  assert.equal(points(drive,12).length+points(drive,13).length,0);
  assert.ok(points(drive).every(([x]) => x > 1700));
  const bay = loganScenery(1844,1876,[[park]],true);
  assert.ok(points(bay,9).some(([x,y]) => x < 400 && y > 40));
  assert.deepEqual(loganScenery(2540,10490,[[park]],true), []);
});

test("a shared deck split between tiles never gets a parapet on its center seam",()=>{
  const a=strip(928,1076,2765.5,2775,38);
  const b=strip(928,1076,2775,2784.5,38);
  assert.equal(points(loganScenery(1006,2775,[[a]],false),17).length,0);
  const cap=points(loganScenery(1006,2775,[[b],[a]],false),17);
  assert.ok(cap.length>100 && cap.every(([,,z])=>Math.abs(z-2775)>9.3));
  assert.equal(points(loganScenery(1006,2775,[[a]],false),17).length,0);
});
