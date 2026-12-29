import assert from "node:assert/strict";
import test from "node:test";
import { freewayStudy, sampledStretch, studyLaneCount } from "../src/worldBuilder/roads/freewaySurvey.ts";
import { geo } from "../src/worldBuilder/generation/miniSanDiegoProjection.ts";

const study = (route, profile, elevated = false) =>
  freewayStudy(route, 0, "reviewed", elevated, "mini_san_diego", profile);
const travel = layout => layout.objects.filter(o => o.terrain?.traffic === "one-way");
const near = (a, b) => assert.ok(Math.abs(a - b) < .005, `${a} should be close to ${b}`);

test("reviewed profiles require the named section and its own survey alignment", () => {
  for (const [route, profile, lon, lat] of [
    ["5", "i5Through", -117.09158, 32.61821],
    ["5", "i5Link", -117.0872, 32.58336],
    ["54", "sr54Through", -117.0815, 32.65781],
  ]) {
    const first = sampledStretch(route, 0, profile).points[0];
    near(first.x, geo(lon, lat).x);
    near(first.z, geo(lon, lat).z);
  }
  assert.throws(() => study("5", undefined), /named section/);
  assert.throws(() => study("5", "sr54Through"), /corridor/);
  assert.throws(() => study("5", "i5Auxiliary"), /corridor/);
  assert.throws(() => studyLaneCount("805", 0), /between two and eight/);
  assert.equal(travel(freewayStudy("5", .5, 5, false)).length, 5);
  assert.equal(travel(freewayStudy("5", .5, 7, true, "mini_san_diego", "i5Through")).length, 7);
});

test("each reviewed carriageway has full-width travel lanes and its own direction of travel", () => {
  for (const [route, profile, count] of [["5", "i5Through", 4], ["5", "i5Link", 3], ["54", "sr54Through", 4]]) {
    const section = study(route, profile);
    const lanes = travel(section);
    assert.equal(lanes.length, count * 2);
    assert.equal(new Set(section.objects.map(o => o.id)).size, section.objects.length);
    for (const side of ["forward", "return"]) {
      const group = lanes.filter(o => o.id.startsWith("study-" + side + "-lane-"));
      assert.equal(group.length, count);
      for (const lane of group) {
        const [a, b] = lane.terrain.points;
        near(Math.hypot((a[0] - b[0]) * lane.size[0], (a[2] - b[2]) * lane.size[2]), 3.65);
      }
    }
    const [a, b] = section.spawns;
    assert.ok(Math.cos((a.yaw - b.yaw) * Math.PI / 180) < -.9);
    assert.ok(section.objects.some(o => o.piece === "concrete-divider"));
    assert.ok(section.objects.some(o => !o.solid));
  }
});

test("deck width follows both carriageways and the Palm taper without adding a travel lane", () => {
  const deck = (route, profile) => study(route, profile, true).objects.filter(o => o.piece === "viaduct-deck");
  near(deck("5", "i5Through")[0].size[0], 2 * 17.9 + 1.6);
  near(deck("54", "sr54Through")[0].size[0], 2 * 20.6 + 1.6);
  const link = deck("5", "i5Link");
  assert.ok(link[0].size[0] < 31);
  assert.ok(link.every((o, i) => !i || o.size[0] > link[i-1].size[0]));
  near(link.at(-1).size[0], 2 * 17.9 + 1.6);
});
