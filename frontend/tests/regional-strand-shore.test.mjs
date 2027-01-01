import assert from "node:assert/strict";
import test from "node:test";
import { buildStrandCorridor } from "../src/worldBuilder/roads/strandCorridor.ts";
import { strandShoreBounds, strandShoreDistance, strandWaterRings } from "../src/worldBuilder/roads/strandShore.ts";
import { buildBackdrop, reliefSampler } from "../src/world/regionalBackdrop.ts";

test("Pacific, sandbar and bay remain distinct across the open Strand", () => {
  assert.equal(strandShoreDistance(2200, 11000), 96);
  assert.ok(strandShoreDistance(2600, 11000) < 0);
  assert.equal(strandShoreDistance(3600, 11000), 96);
  assert.equal(strandShoreDistance(-5000, 7500), 96, "survey crop edge in the open ocean");
  assert.equal(strandShoreDistance(-5001, 7500), null);
  assert.equal(strandShoreDistance(NaN, 7500), null);
  assert.equal(strandShoreDistance(0, Infinity), null);
});

test("tile lookup agrees with even-odd rings and true shoreline edges", () => {
  const {west, east, north, south} = strandShoreBounds;
  function reference(x, z) {
    let wet = false, nearest = 96;
    for (const ring of strandWaterRings) {
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];
        if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) wet = !wet;
        if ((a === c && (a === west || a === east)) || (b === d && (b === north || b === south))) continue;
        const dx = c - a, dz = d - b;
        const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
        nearest = Math.min(nearest, Math.hypot(x - a - t * dx, z - b - t * dz));
      }
    }
    return wet ? nearest : -nearest;
  }
  for (const ring of strandWaterRings) {
    for (let i = 0; i < ring.length; i += 31) {
      const [x, z] = ring[i];
      for (const step of [-26, 0, 34]) {
        const a = x + step, b = z - step;
        const actual = strandShoreDistance(a, b);
        if (actual !== null) assert.ok(Math.abs(actual - reference(a, b)) < 1e-7, 'shore at ' + [a, b]);
      }
    }
  }
});

test("Imperial Beach access stays dry while the Pacific and estuary retain water", t => {
  // TIGER edge 647689046, from the west end of IB Blvd to Seacoast Dr.
  // Leave out pavement so a road cap cannot conceal a flooded approach.
  const access = [[2841.42,15453.64],[2843.39,15453.75],[2849.02,15453.98],
    [2850.9,15453.87],[2863.47,15454.11],[2881.96,15454.24],[2900.92,15454.71],[2913.31,15454.95]];
  function patch(x,z) {
    const layers = buildBackdrop(x,z,[],false);
    t.after(() => layers.forEach(({geometry}) => geometry.dispose()));
    const height = reliefSampler(layers.find(l=>l.layer === 5).geometry);
    const water = layers.find(l=>l.layer === 6).geometry;
    const p = water.getAttribute("position");
    const wet = new Set();
    for (const i of water.getIndex().array) {
      if (p.getY(i) === 0) wet.add([p.getX(i),p.getZ(i)].join(","));
    }
    return {height, wet};
  }
  const beach = patch(2880,15424);
  for (const [x,z] of access) {
    assert.ok(strandShoreDistance(x,z) < -25);
    assert.ok(beach.height(x,z) > 0, "submerged beach access at " + [x,z]);
  }
  assert.ok(!beach.wet.has("2840,15456"));
  for (const [area,x,z] of [[beach,2760,15456],[patch(3328,17792),3352,17808]]) {
    assert.ok(strandShoreDistance(x,z) > 25);
    assert.ok(area.height(x,z) < 0);
    assert.ok(area.wet.has([x,z].join(",")), "missing sea surface at " + [x,z]);
  }
});

test("all five native drive sections follow land through the Cays and beyond", () => {
  const {sections} = buildStrandCorridor();
  assert.equal(sections.length, 5);
  for (const {name, guide} of sections) {
    for (const [x, , z] of guide) assert.ok(strandShoreDistance(x, z) < -5, name + ' at ' + [x, z]);
  }
});
