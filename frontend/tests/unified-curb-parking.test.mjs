import assert from "node:assert/strict";
import test from "node:test";
import { curbParking, parkingDepth } from "../src/worldBuilder/roads/curbParking.ts";

const eps = 1e-8;
const near = (a, b) => assert.ok(Math.abs(a - b) < eps, a + " differs from " + b);
const modes = ["parallel", "diagonal"];

// Transform independently as a parking-bay marker would be rotated in the editor.
function local(bay, [x, z]) {
  const radians = bay.yaw * Math.PI / 180, c = Math.cos(radians), s = Math.sin(radians);
  return [(x - bay.x) * c - (z - bay.z) * s, (x - bay.x) * s + (z - bay.z) * c];
}

test("Both curbs face with traffic, keep the full vehicle footprint off travel lanes and fit the sidewalk", () => {
  for (const mode of modes) for (const side of [-1, 1]) for (const edge of [3.96, 8.55, 11.9]) {
    const bays = curbParking(mode, side, edge, -39, 27);
    assert.equal(bays.length, mode === "parallel" ? 10 : 16);
    for (const [i, bay] of bays.entries()) {
      const { width, length, corners, yaw } = bay;
      assert.deepEqual([width, length], mode === "parallel" ? [2.5, 6.5] : [2.8, 5.5]);
      assert.equal(yaw, (side < 0 ? 0 : 180) - (mode === "parallel" ? 0 : 45));
      const noseX = (corners[2][0] + corners[3][0]) / 2;
      const noseZ = (corners[2][1] + corners[3][1]) / 2;
      assert.ok((noseZ - bay.z) * side < 0);
      near((noseX - bay.x) * side, mode === "diagonal" ? length / Math.sqrt(8) : 0);
      for (const [j, [x, z]] of corners.entries()) {
        const [u, v] = local(bay, [x, z]);
        near(u, [1, 2].includes(j) ? width / 2 : -width / 2);
        near(v, j < 2 ? -length / 2 : length / 2);
        assert.ok(side * x >= edge + .15 - eps && side * x <= edge + parkingDepth(mode) - .15 + eps);
        assert.ok(z >= -39 - eps && z <= 27 + eps);
      }
      if (i > 0) {
        const previous = bays[i - 1];
        const [u, v] = local(previous, [bay.x, bay.z]);
        // The diagonal projections overlap along the street, but the boxes must not.
        assert.ok(Math.abs(u) >= width - eps || Math.abs(v) >= length - eps);
      }
    }
  }
});

test("Parking fits complete stalls to each available run, including exact fits and short curbs", () => {
  assert.equal(parkingDepth("none"), 0);
  assert.deepEqual(curbParking("none", 1, 4, 0, 100), []);
  for (const mode of modes) {
    const diagonal = mode === "diagonal";
    const span = diagonal ? (2.8 + 5.5) / Math.SQRT2 : 6.5;
    const pitch = diagonal ? 4 : 6.5;
    for (const count of [1, 2, 9]) {
      const length = span + (count - 1) * pitch;
      const bays = curbParking(mode, -1, 4, 0, length);
      assert.equal(bays.length, count);
      near(Math.min(...bays[0].corners.map(p => p[1])), 0);
      near(Math.max(...bays.at(-1).corners.map(p => p[1])), length);
      assert.equal(curbParking(mode, -1, 4, 0, length - .001).length, count - 1);
    }
    assert.deepEqual(curbParking(mode, 1, 5, 7, 7), []);
    assert.deepEqual(curbParking(mode, 1, 5, -30, 30, [[-35, 150]]), []);
  }
});

test("Unsorted, touching and overlapping driveway and pole reservations stay clear on both sides", () => {
  const exclusions = Object.freeze([[55, 66], [15, 20], [-70, -40], [48, 55], [6, 16],
    [5, 9], [12, 13], [-15, -15], [100, 101]].map(a => Object.freeze(a)));
  for (const mode of modes) for (const side of [-1, 1]) {
    const fits = (a, b) => curbParking(mode, side, 8.5, a, b);
    const bays = curbParking(mode, side, 8.5, -50, 60, exclusions);
    assert.deepEqual(bays, [...fits(-40, -15), ...fits(-15, 5), ...fits(20, 48)]);
    for (const { corners } of bays) {
      const along = corners.map(p => p[1]);
      for (const [a, b] of exclusions)
        assert.ok(Math.max(...along) <= a + eps || Math.min(...along) >= b - eps);
    }
  }
});

test("Malformed plans fail before any parking is emitted", () => {
  assert.throws(() => parkingDepth("arbitrary"), /mode/);
  for (const args of [[0, 5, 0, 12], [1, -4, 0, 40], [1, 0, 0, 4], [1, 4, 3, 2],
    [-1, 5, 0, Infinity], [1, 1, NaN, 50], [1, 2, 0, Number.MAX_VALUE], [1, NaN, 0, 20]])
    assert.throws(() => curbParking("diagonal", ...args), /bounds/);
  for (const gap of [[5, 3], [2, NaN], [-Infinity, 3], [7], [1, 2, 3], null])
    assert.throws(() => curbParking("parallel", 1, 4, 0, 120, [[50, 70], gap]), /exclusion/);
});
