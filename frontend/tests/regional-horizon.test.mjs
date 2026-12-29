import assert from "node:assert/strict";
import test from "node:test";
import { Fog, Vector3 } from "three";
import { createRegionalHorizon } from "../src/world/regionalHorizon.ts";

const logan = new Vector3(1600, 18, 1900);
const bridge = new Vector3(900, 75, 2920);
const clear = new Fog("#b9d7e7", 160, 930);

function settle(horizon, eye, fog = clear) {
  for (let i = 0; i < 75; i++) horizon.update(eye, fog, 1 / 60);
  return horizon.mesh.geometry.getAttribute("position");
}

test("Logan sees surveyed inland and Tijuana ridges and an open Pacific", () => {
  const horizon = createRegionalHorizon();
  const p = settle(horizon, logan);
  assert.equal(horizon.mesh.visible, true);
  const bearings = p.count / 4;
  // Each pair is a horizon vertex and the silhouette above it.
  const far = degrees => p.getY(2 * Math.round(degrees * bearings / 360) + 1);
  assert.ok(far(90) > 140);
  assert.ok(far(157.5) > 45);
  assert.equal(far(270), 0);
  for (let i = 0; i < p.count; i++) {
    assert.ok(Math.hypot(p.getX(i), p.getY(i), p.getZ(i)) < 3800);
  }
  const before = far(90);
  assert.equal(settle(horizon, bridge), p);
  assert.ok(far(90) < before, "higher bridge camera lowers the inland skyline");
  horizon.dispose();
});

test("the skyline reuses buffers and respects fog, night, and submersion", () => {
  const horizon = createRegionalHorizon();
  const p = settle(horizon, logan);
  const version = p.version;
  const night = new Fog("#060b16", 230, 1000);
  settle(horizon, logan, night);
  assert.ok(horizon.mesh.material.color.equals(night.color));
  assert.equal(horizon.mesh.material.opacity, 1);
  horizon.update(logan, new Fog("#637381", 40, 550), 1 / 60);
  assert.equal(horizon.mesh.material.opacity, .5);
  horizon.update(logan, new Fog("#113744", 4, 110), 1 / 60);
  assert.equal(horizon.mesh.visible, false);
  horizon.update(logan, clear, 1 / 60);
  assert.equal(horizon.mesh.visible, true);
  assert.equal(p.version, version);
  const hits = [];
  horizon.mesh.raycast(null, hits);
  assert.deepEqual(hits, []);
  let disposed = 0;
  horizon.mesh.geometry.addEventListener("dispose", () => disposed++);
  horizon.mesh.material.addEventListener("dispose", () => disposed++);
  horizon.dispose();
  assert.equal(disposed, 2);
});
