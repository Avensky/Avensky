import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { fixture, measureGuardrails, measureShoulders } from "../../scripts/validation/coastal-shoulders.mjs";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";

const roads = ["harbor-grade", "bluffs", "hillside-grade"];
const sample = () => JSON.parse(readFileSync(fixture)).authored_layout.objects;

test("both physical edges of all three coastal road ribbons stay within the measured baseline", () => {
  const result = measureShoulders(sample());
  assert.equal(result.edges.length, 6);
  assert.ok(result.samples > 3600);
  // Preserve the measured upper bound per side. Improvements can pass.
  // These ceilings are rounded up to a millimetre, not a design target.
  const ceilings = [[.208, .200], [.218, .203], [.200, .203]];
  for (const [i, edge] of result.edges.entries()) {
    const section = Math.floor(i / 2);
    assert.equal(edge.id, "u4-coastal-road-" + roads[section]);
    assert.equal(edge.side, i % 2);
    assert.ok(edge.lengthM > 90);
    assert.ok(edge.lengthM / (edge.samples - 1) <= result.spacingM);
    assert.ok(Math.abs(edge.worst.stepM) <= ceilings[section][edge.side] + 1e-6, JSON.stringify(edge));
  }
});

test("missing embankments cannot use the road itself as support", () => {
  assert.throws(() => measureShoulders(sample().filter(o => o.id !== "u4-coastal-land-bluffs")),
    /Missing shoulder support at u4-coastal-road-(?:harbor-grade|bluffs)/);
  const objects = sample();
  objects.find(o => o.id === "u4-coastal-road-hillside-grade").solid = false;
  assert.throws(() => measureShoulders(objects), /Expected one solid two-column/);
});

test("a sunken embankment raises the measured step at the bluffs", () => {
  const objects = sample();
  objects.find(o => o.id === "u4-coastal-land-bluffs").position[1] -= .1;
  const result = measureShoulders(objects);
  const original = measureShoulders(sample());
  assert.ok(Math.abs(result.edges[2].worst.stepM - original.edges[2].worst.stepM - .1) < 1e-6);
  assert.ok(result.maxAbsStepM > original.maxAbsStepM);
});

test("a rotated edge sees a short raised lip between road rows and retains the signed discrepancy", () => {
  const patch = (id, rows, surface) => {
    const result = terrainPatch(id, id, rows, "#808080", "terrain-grid", surface);
    result.yaw = 90;
    return result;
  };
  // Every ribbon spans exactly 10 m, with its origin at the midpoint.
  const ribbons = roads.map(name => patch("u4-coastal-road-" + name,
    [[[-1,1,-5],[1,1,-5]],[[-1,1,5],[1,1,5]]], "firm"));
  const base = patch("embankment", [-5,-.25,0,.25,5].map(z =>
    [[-2,z === 0 ? 1.6 : 1,z],[2,1,z]]), "grass");
  const result = measureShoulders([...ribbons, base]);
  assert.equal(result.samples, 6 * 41);
  assert.ok(Math.abs(result.maxAbsStepM - .45) < 1e-6);
  assert.ok(Math.abs(result.edges[0].worst.stepM + .45) < 1e-6);
  assert.ok(Math.abs(result.edges[1].worst.stepM + .15) < 1e-6);
  assert.equal(result.edges[0].worst.stationM, 5);
});

test("the CLI returns failure only when the supplied step budget is exceeded", () => {
  const script = fileURLToPath(new URL("../../scripts/validation/coastal-shoulders.mjs", import.meta.url));
  const run = limit => spawnSync(process.execPath, [script, String(limit)], { encoding: "utf8" });
  const broad = run(.218);
  assert.equal(broad.status, 0, broad.stderr);
  const report = JSON.parse(broad.stdout);
  assert.match(report.fixtureSHA256, /^[a-f0-9]{64}$/);
  if (report.maxAbsStepM > 0) {
    const strict = run(report.maxAbsStepM / 2);
    assert.equal(strict.status, 1, strict.stderr);
    assert.deepEqual(JSON.parse(strict.stdout), report);
  }
});

test("all 108 solid beams join in 3D outside the two intentional rest-stop openings", () => {
  const objects = sample();
  const baseline = measureGuardrails(objects.reverse());
  assert.equal(baseline.beams, 108);
  assert.equal(baseline.joins, 105);
  assert.ok(baseline.worst.gapM < .001, JSON.stringify(baseline.worst));
  const moved = objects.find(o => o.id === "u4-coastal-rail-54-2");
  moved.position[1] += .05;
  const fault = measureGuardrails(objects);
  assert.ok(Math.abs(fault.worst.gapM - .05) < .0001);
  assert.ok([fault.worst.from, fault.worst.to].includes(moved.id));
});

test("missing or decorative rail pieces cannot silently close a physical gap", () => {
  const objects = sample();
  assert.throws(() => measureGuardrails(objects.filter(o => !o.id.startsWith("u4-coastal-rail-19-"))),
    /Missing protected rail span 19/);
  assert.throws(() => measureGuardrails(objects.filter(o => o.id !== "u4-coastal-rail-25-2")),
    /Missing or duplicate rail part/);
  const beam = objects.find(o => o.id === "u4-coastal-rail-1-2").parts.find(p => p.solid !== false);
  beam.solid = false;
  assert.throws(() => measureGuardrails(objects), /Missing or ambiguous solid beam/);
});
