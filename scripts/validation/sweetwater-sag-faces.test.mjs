import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import test from "node:test";
import { readFileSync } from "node:fs";

const layout = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const main = "7cc96f12bbcbbef8f4d61c4bbb5265a48b96c1dd";
const shared = "9559a36d79563e4d7dfd33b12ee5a98a2fd0ecac";
const subtract = (a, b) => a.map((n, i) => n - b[i]);
const crossXZ = (a, b) => a[0] * b[2] - a[2] * b[0];
const interpolate = (a, b, fraction) => a.map((n, i) => n + fraction * (b[i] - n));

// Follow the straight plan chord at a fixed fraction across successive rows. At the grid diagonal
// the surface height comes from the diagonal endpoints, not the row means.
function profile([left, right], [nextLeft, nextRight], fraction = 0.5) {
  const start = interpolate(left, right, fraction), end = interpolate(nextLeft, nextRight, fraction);
  const chord = subtract(end, start), diagonal = subtract(nextLeft, right);
  const offset = subtract(right, start);
  const denominator = crossXZ(chord, diagonal);
  assert.ok(Math.abs(denominator) > 1e-10, "degenerate projected strip");
  const t = crossXZ(offset, diagonal) / denominator;
  const u = crossXZ(offset, chord) / denominator;
  assert.ok(t > 0 && t < 1 && u > 0 && u < 1, "diagonal outside strip");
  const height = right[1] + u * diagonal[1];
  const length = Math.hypot(chord[0], chord[2]);
  return [{length:t * length, grade:100 * (height - start[1]) / (t * length)},
    {length:(1 - t) * length, grade:100 * (end[1] - height) / ((1 - t) * length)}];
}

const faceGrades = (...args) => profile(...args).map(face => face.grade);

test("a twisted strip has opposite face grades despite level row midpoints", () => {
  assert.deepEqual(faceGrades([[0,0,0],[2,2,0]], [[0,2,10],[2,0,10]]), [20,-20]);
});

for (const [revision, suffix, row] of [[main, "0-154", 5], [shared, "0-56", 22]]) {
  test("reproduce the saved NB to EB sag on both mesh faces at " + revision, t => {
    const world = JSON.parse(execFileSync("git", ["show", revision + ":" + layout],
      { maxBuffer: 64 * 1024 * 1024 }));
    assert.equal(world.map_id, "binational_practice");
    assert.equal(world.authored_layout.map_id, world.map_id);
    const id = "south-bay-ramp-i5-sr54-1-" + suffix;
    const matches = world.authored_layout.objects.filter(o => o.id === id);
    assert.equal(matches.length, 1);
    const [object] = matches;
    assert.equal(object.terrain.columns, 2);
    assert.equal(object.solid, true);
    // Translation and yaw preserve height differences and horizontal length.
    const points = object.terrain.points.map(p => p.map((n, i) => n * object.size[i]));
    const section = i => points.slice(2 * i, 2 * i + 2);
    const incoming = faceGrades(section(row - 1), section(row));
    const outgoing = faceGrades(section(row), section(row + 1));
    const step = outgoing[0] - incoming[1];
    t.diagnostic(JSON.stringify({revision, id, row, incoming, outgoing, stepPercentagePoints:step}));
    assert.ok(Math.abs(incoming[1]) < 0.05 && step > 7.5 && step < 8.5,
      "pinned baseline no longer reproduces the abrupt sag");
  });
}

test("screen off-centre face transitions on the separate held feeder", t => {
  const bytes = readFileSync(new URL("./fixtures/sweetwater-held-nb-eb-feeder.json", import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),
    "83735d6678708f41d6a1073c528cabe707c2d5d2562cf57b5f4c027a03269dd8");
  const object = JSON.parse(bytes);
  assert.equal(object.id, "swr-i5-north-east-feeder");
  assert.equal(object.terrain.columns, 2);
  const points = object.terrain.points.map(p => p.map((n, i) => n * object.size[i]));
  for (const fraction of [0.25, 0.5, 0.75]) {
    let previous, largest = {step:0}, fastest = {rate:0};
    for (let i = 0; i + 3 < points.length; i += 2) {
      const faces = profile(points.slice(i,i+2), points.slice(i+2,i+4), fraction);
      for (const [face, sample] of faces.entries()) {
        const grade = sample.grade;
        if (previous !== undefined && Math.abs(grade - previous.grade) > largest.step) {
          largest = {step:Math.abs(grade - previous.grade), row:i/2, face, previous:previous.grade, grade};
        }
        if (previous) {
          const rate = Math.abs(grade - previous.grade) / ((sample.length + previous.length) / 2);
          if (rate > fastest.rate) fastest = {rate, row:i/2, face};
        }
        previous = sample;
      }
    }
    t.diagnostic(JSON.stringify({fraction,largest,fastest}));
    assert.equal(largest.row, 7);
    assert.ok(largest.step > 0.91 && largest.step < 0.92);
    assert.ok(fastest.rate > 0.3, "held mesh still exceeds the provisional grade-rate screen");
  }
});
