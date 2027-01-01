import assert from "node:assert/strict";
import test from "node:test";
import trace from "../src/worldBuilder/roads/coronadoTrace.json" with {type:"json"};
import { coronadoCoastOutline, coronadoCoastStops } from "../src/worldBuilder/roads/coronadoCoast.ts";
import { buildStrandCorridor } from "../src/worldBuilder/roads/strandCorridor.ts";
import { strandShoreBounds, strandShoreDistance, strandWaterRings } from "../src/worldBuilder/roads/strandShore.ts";
import { buildBackdrop, reliefSampler } from "../src/world/regionalBackdrop.ts";

test("Pacific, sandbar and bay remain distinct across the open Strand", () => {
  assert.equal(strandShoreDistance(2200, 11000), 96);
  assert.ok(strandShoreDistance(2600, 11000) < 0);
  assert.equal(strandShoreDistance(3600, 11000), 96);
  assert.equal(strandShoreDistance(strandShoreBounds.west, 7500), 96, "survey crop edge in the open ocean");
  assert.equal(strandShoreDistance(strandShoreBounds.west - 1, 7500), null);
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

test("the island review follows one connected waterline from the Del around North Island to Glorietta Bay", () => {
  assert.ok(coronadoCoastOutline.length > 250);
  assert.deepEqual(coronadoCoastOutline[0], coronadoCoastStops[0].point);
  assert.deepEqual(coronadoCoastOutline.at(-1), coronadoCoastStops.at(-1).point);
  let last = -1;
  for (const {name, point} of coronadoCoastStops) {
    const index = coronadoCoastOutline.findIndex(([x,z]) => x === point[0] && z === point[1]);
    assert.ok(index > last, name);
    last = index;
  }
  for (let i = 1; i < coronadoCoastOutline.length; i++) {
    const [a,b] = coronadoCoastOutline[i-1], [c,d] = coronadoCoastOutline[i];
    assert.ok(Math.abs(strandShoreDistance((a+c)/2, (b+d)/2)) < .01, "gap or shortcut in shoreline");
    assert.ok(Math.abs(strandShoreDistance((3*a+c)/4, (3*b+d)/4)) < .01, "quarter point off waterline");
  }
  // Ocean, northern bay, central point near the ferry and Glorietta Bay.
  for (const [x,z,wet] of [
    [-2900,3680,true], [-2900,3140,false], [-4160,-140,true], [-4160,1800,false],
    [-640,1630,true], [-675,2075,false], [-980,4025,true], [-640,3970,false],
  ]) assert.equal(strandShoreDistance(x,z) > 0,wet);
});

test("the established Orange and island street traces are inland and the bridge crosses open water", () => {
  for (const name of ["orange","third","pomona","landing"]) {
    const line = trace[name];
    for (let i = 1; i < line.length; i++) {
      const [a,b] = line[i-1], [c,d] = line[i], steps = Math.ceil(Math.hypot(c-a,d-b)/4);
      for (let j = 0; j <= steps; j++) {
        const shore = strandShoreDistance(a+(c-a)*j/steps, b+(d-b)*j/steps);
        assert.ok(shore !== null && shore <= 0, name);
      }
    }
  }
  assert.ok(trace.bridge.some(([x,z]) => strandShoreDistance(x,z) === 96), "midspan bay");
  assert.ok(strandShoreDistance(-550,2650) < -60, "island landing");
  assert.ok(strandShoreDistance(1800,2100) < -60, "mainland landing");
});
