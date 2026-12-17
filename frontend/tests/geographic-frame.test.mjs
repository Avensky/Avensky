import test from "node:test";
import assert from "node:assert/strict";
import { geographicFrame } from "../src/worldBuilder/generation/geographicFrame.ts";

test("a different coastal district projects north toward -Z and round-trips geographic control points", () => {
  const region = geographicFrame({ origin: [151.21, -33.86], bounds: [151, -34, 151.4, -33.7], horizontalScale: .2, verticalScale: .3 });
  const point = region.project(151.235, -33.81);
  assert.ok(point.x > 0 && point.z < 0);
  const back = region.unproject(point.x, point.z);
  assert.ok(Math.abs(back.longitude - 151.235) < 1e-9 && Math.abs(back.latitude + 33.81) < 1e-9);
  assert.ok(region.bounds.west < 0 && region.bounds.east > 0);
  assert.equal(region.elevationScale, .3);
});

test("frames with a reversed or discontinuous footprint are rejected", () => {
  assert.throws(() => geographicFrame({origin: [179, 15], bounds: [178, 13, -179, 16], horizontalScale: .125, verticalScale: .25}));
});
