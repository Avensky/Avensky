import assert from "node:assert/strict";
import test from "node:test";
import { buildStrandCorridor } from "../src/worldBuilder/roads/strandCorridor.ts";
import { strandShoreDistance, strandWaterRings } from "../src/worldBuilder/roads/strandShore.ts";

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
  function reference(x, z) {
    let wet = false, nearest = 96;
    for (const ring of strandWaterRings) {
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length];
        if ((b > z) !== (d > z) && x < a + (c - a) * (z - b) / (d - b)) wet = !wet;
        if ((a === c && (a === -5000 || a === 8500)) || (b === d && (b === 1200 || b === 15500))) continue;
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

test("all five native drive sections follow land through the Cays and beyond", () => {
  const {sections} = buildStrandCorridor();
  assert.equal(sections.length, 5);
  for (const {name, guide} of sections) {
    for (const [x, , z] of guide) assert.ok(strandShoreDistance(x, z) < -5, name + ' at ' + [x, z]);
  }
});
