import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { coastalRouteCourse } from "../../frontend/src/worldBuilder/generation/regionalCoastalRouteGeometry.ts";
import { measureCoastalSupport } from "./coastal-surface-measurement.mjs";

const document = JSON.parse(await readFile(new URL("../../frontend/tests/fixtures/regional-coastal-route.json", import.meta.url), "utf8"));
const route = coastalRouteCourse(document);
const surface = (y = 7, id = "road") => ({ y, objectId: id, surfaceId: id });

test("exact coastal support keeps its measured height and identity without probing", () => {
  const exact = route.supportAt(301.30136, 37.973503);
  assert.ok(exact);
  let queries = 0;
  const measured = measureCoastalSupport(() => { queries++; return exact; }, 301.30136, 37.973503);
  assert.equal(queries, 1);
  assert.equal(measured.support, exact);
  assert.deepEqual(measured.probes, []);
});

test("the recorded coastal replay seam has opposing support on the original surface", () => {
  const x = 300.90036, z = 37.97246;
  assert.equal(route.supportAt(x, z), null, "Retain the actual CI witness, not a modified fixture");
  const measured = measureCoastalSupport(route.supportAt, x, z);
  assert.deepEqual(measured.support, { y: 7, objectId: "u4-coastal-road-hillside", surfaceId: "u4-coastal-road-hillside" });
  assert.ok(measured.probes.every(probe => Math.hypot(probe.point[0] - x, probe.point[1] - z) <= .000250001));
  assert.ok(measured.probes.some(probe => probe.point[0] < x && probe.support?.surfaceId === measured.support.surfaceId));
  assert.ok(measured.probes.some(probe => probe.point[0] > x && probe.support?.surfaceId === measured.support.surfaceId));
});

test("an actual road edge stays unsupported even when one inward probe hits pavement", () => {
  const x = 301, z = 44.25006;
  assert.equal(route.supportAt(x, z), null);
  assert.ok(route.supportAt(x, z - .00025), "The test must exercise a nearby outside edge");
  const measured = measureCoastalSupport(route.supportAt, x, z);
  assert.equal(measured.support, null);
  assert.ok(measured.probes.some(probe => probe.support));
});

test("one millimetre and larger real gaps cannot acquire support", () => {
  for (const width of [.001, .003]) {
    const query = (x, _z) => Math.abs(x) < width / 2 ? null : surface();
    for (const x of [0, width / 2 - .0001, -width / 2 + .0001]) {
      assert.equal(measureCoastalSupport(query, x, 0).support, null, `gap ${width} at ${x}`);
    }
  }
});

test("opposing probes cannot bridge a height discontinuity", () => {
  const query = (x, _z) => Math.abs(x) < .0001 ? null : surface(x < 0 ? 7 : 7.001);
  const measured = measureCoastalSupport(query, 0, 0);
  assert.equal(measured.support, null);
  assert.ok(measured.probes.some(probe => probe.support?.y === 7));
  assert.ok(measured.probes.some(probe => probe.support?.y === 7.001));
});

test("matching heights cannot merge two different surface identities", () => {
  const query = (x, _z) => Math.abs(x) < .0001 ? null : surface(7, x < 0 ? "road-a" : "road-b");
  assert.equal(measureCoastalSupport(query, 0, 0).support, null);
});

test("diagonal seam probes remain within the same bounded radius", () => {
  const query = (x, z) => Math.abs((x + z) * Math.SQRT1_2) < .0002 ? null : surface(7 + .08 * x);
  const measured = measureCoastalSupport(query, 0, 0);
  assert.deepEqual(measured.support, surface());
  assert.ok(measured.probes.every(probe => Math.hypot(...probe.point) <= .000250001));
});
