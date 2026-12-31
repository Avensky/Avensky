import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { measureEdge } from "./fixtures/ysidro-port-wheel-step.mjs";

await RAPIER.init();

function platform(centerZ, surfaceY) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(2, 0.5, 4)
    .setTranslation(0, surfaceY - 0.5, centerZ));
  world.step();
  return world;
}

for (const drop of [0, 0.2, -0.2]) {
  test(`recovers the signed wheel-track step of ${drop} m`, () => {
    const upper = platform(-4, 1);
    const lower = platform(4, 1 - drop);
    try {
      const result = measureEdge(upper, lower, [0, 1, -5], [0, 1, 5], 1.38, -0.84);
      assert.ok(Math.abs(result.dropM - drop) < 0.0001);
      assert.ok(Math.abs(result.chassisStationM - (5 - 1.38)) < 0.001);
      assert.equal(result.wheelXZ[0], -0.84);
    } finally {
      upper.free();
      lower.free();
    }
  });
}

test("an unsupported exit cannot be reported as a measured step", () => {
  const upper = platform(-4, 1);
  const lower = platform(8, 1);
  try {
    assert.throws(() => measureEdge(upper, lower, [0, 1, -5], [0, 1, 5], 1.38, -0.84),
      /missing port pavement/);
  } finally {
    upper.free();
    lower.free();
  }
});
