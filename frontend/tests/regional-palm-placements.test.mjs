import assert from "node:assert/strict";
import test from "node:test";
import { gardenBrush, palmGarden } from "../src/world/palmGarden.ts";
import { palmNorthGarden } from "../src/world/palmNorthGarden.ts";
import { palmLoop } from "../src/world/palmLoop.ts";
import { palmWest } from "../src/world/palmWest.ts";
import { palmStreets } from "../src/world/palmStreets.ts";
import { palmMain } from "../src/world/palmMain.ts";
import { plantPlacements, hidePlantProxies } from "../src/world/palmPlacements.ts";

function sample(t) {
  const g = gardenBrush(153);
  // Place non-plant details before, between and after plants in shared batches.
  const marker = color => g.tri(color, [0,0,0], [1,0,0], [0,0,1]);
  marker(13);
  g.palm([10,2,0], 6);
  marker(12);
  g.tree([20,3,0], 5);
  g.bush([30,4,0], 1, true);
  marker(22);
  g.bush([40,5,0], .8, false);
  g.agave([50,6,0], .7);
  g.mound([0,0,0], .4, .5, 12, 13);
  marker(18);
  const layers = g.finish();
  t.after(() => layers.forEach(({geometry}) => geometry.dispose()));
  return layers;
}

function visible({geometry}) {
  const n = Math.min(geometry.drawRange.count, geometry.attributes.position.count);
  return geometry.index ? Array.from(geometry.index.array.subarray(0,n)) :
    Array.from({length:n}, (_,i) => i);
}

test("Each plant owns its full multi-material crown, with stable size, yaw and per-load identity", t => {
  const layers = sample(t);
  const plants = plantPlacements(layers).sort((a,b) => a.x-b.x);
  assert.deepEqual(plants.map(p => p.kind), ["palm","tree","flower","bush","agave"]);
  const repeated = new Set(plantPlacements([...layers, ...layers]));
  assert.equal(repeated.size, plants.length);
  const reload = sample(t);
  assert.deepEqual(plantPlacements(reload), plantPlacements(layers));
  for (const p of plants) {
    assert.ok(repeated.has(p));
    assert.ok(p.yaw >= 0 && p.yaw < Math.PI*2);
    assert.equal(p.y, p.x/10 + 1);
    let height = 0, radius = 0;
    for (const {geometry} of layers) {
      const a = geometry.attributes.position;
      for (let i = 0; i < a.count; ++i) {
        if (Math.abs(a.getX(i)-p.x) > 5) continue;
        height = Math.max(height, a.getY(i)-p.y);
        radius = Math.max(radius, Math.hypot(a.getX(i)-p.x, a.getZ(i)-p.z));
      }
    }
    assert.ok(height > 0 && Math.abs(height-p.height) < .00001);
    assert.ok(radius > 0 && Math.abs(radius-p.radius) < .00001);
  }
  // A late completion from a disposed stream must never hide the new proxies.
  hidePlantProxies(reload, repeated);
  assert.ok(reload.every(({geometry}) => geometry.index === null));
});

test("A changing detail radius removes only successful instances, preserving all other faces in order", t => {
  const layers = sample(t);
  const all = layers.map(visible);
  const plants = plantPlacements(layers);
  const before = layers.map(({geometry}) => geometry.attributes.position.array.slice());
  const indices = new Map();
  for (const kinds of [[], ["palm","flower"], ["tree","flower"], plants.map(p => p.kind), [], ["tree"]]) {
    const ready = new Set(plants.filter(p => kinds.includes(p.kind)));
    hidePlantProxies(layers, ready);
    const versions = layers.map(({geometry}) => geometry.index?.version);
    hidePlantProxies(layers, ready);
    layers.forEach((layer, i) => {
      const { geometry } = layer, pos = geometry.attributes.position;
      assert.deepEqual(pos.array, before[i]);
      assert.equal(geometry.index?.version, versions[i]);
      if (indices.has(i)) assert.equal(geometry.index, indices.get(i));
      if (geometry.index) indices.set(i, geometry.index);
      const expected = all[i].filter(j => !plants.some(p =>
        ready.has(p) && Math.abs(pos.getX(j)-p.x) < 5));
      assert.deepEqual(visible(layer), expected);
    });
  }
});

test("Crossing, Saturn and surrounding Palm streams retain road geometry through swaps", () => {
  for (const build of [palmGarden,palmNorthGarden,palmLoop,palmStreets,palmWest,palmMain]) {
    const layers = build();
    try {
      const plants = plantPlacements(layers);
      assert.ok(plants.length > 0, build.name);
      // Signal batches already select the visible lenses in a static view.
      // Plant swaps must preserve their selection as well as unindexed roads.
      const fixed = new Map(layers.filter(({geometry}) => geometry.index)
        .map(({geometry}) => [geometry, geometry.index.array.slice()]));
      hidePlantProxies(layers, new Set(plants));
      assert.ok(layers.some(({geometry}) => geometry.index && !fixed.has(geometry)));
      assert.ok(layers.some(({geometry}) => !geometry.index));
      hidePlantProxies(layers, new Set());
      for (const {geometry} of layers) {
        if (fixed.has(geometry)) {
          assert.deepEqual(geometry.index.array, fixed.get(geometry));
          assert.equal(geometry.drawRange.count, Infinity);
          continue;
        }
        if (!geometry.index) continue;
        assert.equal(geometry.drawRange.count, geometry.attributes.position.count);
        assert.ok(geometry.index.array.every((value, i) => value === i));
      }
    } finally {
      layers.forEach(({geometry}) => geometry.dispose());
    }
  }
});
