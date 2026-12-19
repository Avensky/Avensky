import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const target = "23482110ff703206dabab9ddc15a5312ff8b284f";
const digest = "7490750afd16c7c254838401278e053115bf895176f4ef55822087f54e03bb50";

// Between exported poses the center moves linearly and yaw follows the short arc.
// Inflate both horizontal half-extents by the maximum displacement of a corner
// during the rotation; a hit in this envelope requires a narrower review.
export function sweep(world, { halfLength, halfWidth, poses }) {
  let hitIntervals = 0, firstHit = null, maxPaddingM = 0;
  for (let i = 1; i < poses.length; i++) {
    const [x, y, z, yaw] = poses[i-1];
    const [nx, ny, nz, nextYaw] = poses[i];
    const diff = nextYaw - yaw;
    const angle = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
    const padding = 2 * Math.hypot(halfLength, halfWidth) * Math.sin(angle / 2);
    maxPaddingM = Math.max(maxPaddingM, padding);
    const shape = new RAPIER.Cuboid(halfLength + padding, 1, halfWidth + padding);
    const start = { x, y: y + .5, z };
    const rotation = { x: 0, y: -Math.sin(yaw/2), z: 0, w: Math.cos(yaw/2) };
    const motion = { x: nx-x, y: ny-y, z: nz-z };
    const hit = world.intersectionWithShape(start, rotation, shape) ??
      world.castShape(start, rotation, motion, shape, 1, true)?.collider;
    if (hit) {
      hitIntervals++;
      firstHit ??= { interval: i-1, barrier: hit.parent().userData.id };
    }
  }
  return { intervals: poses.length-1, hitIntervals, firstHit, maxPaddingM };
}

export async function replay({ revision, sha256, fixture }) {
  assert.equal(revision, target, "unexpected target revision");
  assert.equal(sha256, digest, "unexpected fixture digest");
  assert.equal(createHash("sha256").update(JSON.stringify(fixture)).digest("hex"), digest);
  await RAPIER.init();
  const fitted = makeWorld({ objects: fixture.fitted });
  const intact = makeWorld({ objects: fixture.intactMedians });
  try {
    const vehicles = fixture.vehicles.map(v => ({ id: v.id, fitted: sweep(fitted,v), intact: sweep(intact,v) }));
    return { revision, sha256, fixture: fixture.fixtureId, basis: fixture.basis, vehicles,
      passes: vehicles.every(v => !v.fitted.hitIntervals && v.intact.hitIntervals > 0) };
  } finally {
    fitted.free();
    intact.free();
  }
}

if (import.meta.main) {
  const report = await replay(JSON.parse(readFileSync(process.argv[2], "utf8")));
  console.log(JSON.stringify(report, null, 2));
  if (!report.passes) process.exitCode = 1;
}
