// Read the recovery_packets server test log on stdin with AVENSKY_TOW_TRACE=1.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Matrix4, Vector3 } from "three";
import { buildRecoveryFleet } from "../src/world/recoveryFleet.ts";
import { groundAt, receiveGround } from "../src/world/softGround.ts";

const pending = new Set([true, false]);
for (const line of readFileSync(0, "utf8").split("\n")) {
  if (!line.startsWith("TOW_TRACE ")) continue;
  const { patrol, frames } = JSON.parse(line.slice("TOW_TRACE ".length));
  assert.ok(pending.delete(patrol), "unexpected recovery trace");
  assert.deepEqual(frames.map(f => f.time), [0, 3.5, 4.5, 5]);
  const { update, root, dispose } = buildRecoveryFleet();
  const lines = root.getObjectByName("Recovery cables");
  const counts = [];
  let maxError = 0;
  function checkEnd(index, y, expected) {
    const matrix = new Matrix4();
    lines.getMatrixAt(index, matrix);
    const actual = new Vector3(0, y, 0).applyMatrix4(matrix);
    // Each cylinder overlaps by 5 mm, extending 2.5 mm past the endpoint.
    maxError = Math.max(maxError, actual.distanceTo(expected));
    assert.ok(maxError < .003, `cable endpoint error ${maxError} m`);
  }
  try {
    for (const packet of frames) {
      receiveGround(packet, packet.world_id);
      const state = groundAt(packet.world_id, packet.time);
      assert.equal(state, packet);
      update(state.patrols, state.cables, state.time, state.time, false);
      counts.push(lines.count);
      assert.equal(lines.visible, lines.count > 0);
      if (!lines.count) continue;
      if (patrol) {
        const unit = state.patrols.find(p => p.target);
        const [x, z, yaw] = unit.pose;
        checkEnd(0, -.5, new Vector3(x - 3.48 * Math.sin(yaw), 2.52, z - 3.48 * Math.cos(yaw)));
        checkEnd(11, .5, new Vector3(...unit.target));
      } else {
        checkEnd(0, -.5, new Vector3(...state.cables[0].from));
        checkEnd(11, .5, new Vector3(...state.cables[0].to));
      }
    }
    // The patrol crew walks to the winch first. A player cable appears immediately.
    assert.deepEqual(counts, [patrol ? 0 : 12, 12, 12, 0]);
    console.log(patrol ? "Patrol" : "Sierra", { counts, maxError });
  } finally {
    receiveGround(undefined, null);
    dispose();
  }
}
assert.equal(pending.size, 0, "missing recovery traces, check AVENSKY_TOW_TRACE and --nocapture");
