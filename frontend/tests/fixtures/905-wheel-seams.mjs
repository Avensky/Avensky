// Static vertical rays through the four stock wheel centers on the synthetic R06 path.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const { revision, fixture, sha256 } = JSON.parse(readFileSync(process.argv[2], "utf8"));
assert.equal(revision, "2f2ef36784baa92f0d3927459be7a444dbef3b5c");
assert.equal(sha256, "7490750afd16c7c254838401278e053115bf895176f4ef55822087f54e03bb50");
assert.equal(createHash("sha256").update(JSON.stringify(fixture)).digest("hex"), sha256);
assert.equal(fixture.fixtureId, "r06-sr905-west-to-i5-south");
const owners = ["bi-sr905-0", "bi-sr905-west-0", "bi-i5-0-1"];
assert.deepEqual(fixture.support.map(o => o.id), owners);
// Axle offset from chassis center, full track, in meters. Source: pinned vehicle_setup.rs.
const axles = { brz: [[1.38, 1.68], [-1.22, 1.78]], sierra: [[2.0058, 1.7235], [-1.703, 1.7235]] };
assert.deepEqual(fixture.vehicles.map(v => v.id), Object.keys(axles));

function trace(world, poses, along, lateral) {
  let misses = 0, firstMiss = null, previousOwner;
  let overlapSamples = 0, maxOverlapHeightDifferenceM = 0;
  const transitions = [];
  for (const [pose, [cx, cy, cz, yaw]] of poses.entries()) {
    const x = cx + along * Math.cos(yaw) - lateral * Math.sin(yaw);
    const z = cz + along * Math.sin(yaw) + lateral * Math.cos(yaw);
    const ray = new RAPIER.Ray({ x, y: cy + 1, z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, 2, true);
    const owner = hit?.collider.parent().userData.id ?? null;
    const surfaces = [];
    for (const id of owners) {
      const face = world.castRay(ray, 2, true, undefined, undefined, undefined, undefined,
        collider => collider.parent().userData.id === id);
      if (face) surfaces.push({ id, y: cy + 1 - face.toi });
    }
    if (surfaces.length > 1) {
      const heights = surfaces.map(s => s.y);
      overlapSamples++;
      maxOverlapHeightDifferenceM = Math.max(maxOverlapHeightDifferenceM, Math.max(...heights) - Math.min(...heights));
    }
    if (owner !== previousOwner) transitions.push({ pose, x, z, owner, surfaces });
    previousOwner = owner;
    if (!hit) {
      misses++;
      firstMiss ??= { pose, x, z, centerPavementY: cy };
    }
  }
  return { samples: poses.length, misses, firstMiss, transitions, overlapSamples, maxOverlapHeightDifferenceM };
}

await RAPIER.init();
const complete = makeWorld({ objects: fixture.support });
const removed = makeWorld({ objects: fixture.support.filter(o => o.id !== owners[1]) });
// Lift only the shared collider in memory to check sensitivity to a height mismatch.
const raised = makeWorld({ objects: fixture.support.map(o => o.id === owners[1]
  ? { ...o, position: [o.position[0], o.position[1] + 0.02, o.position[2]] } : o) });
try {
  const tracks = [];
  for (const { id, poses } of fixture.vehicles) {
    for (const [index, [along, width]] of axles[id].entries()) {
      for (const sign of [-1, 1]) {
        const lateral = sign * width / 2;
        tracks.push({ id, axle: index === 0 ? "front" : "rear", side: sign < 0 ? "left" : "right",
          complete: trace(complete, poses, along, lateral), removedShared: trace(removed, poses, along, lateral) });
      }
    }
  }
  const [along, width] = axles.brz[0];
  const lifted = trace(raised, fixture.vehicles[0].poses, along, -width / 2);
  const raisedOverlapM = lifted.maxOverlapHeightDifferenceM;
  console.log(JSON.stringify({ revision, sha256, tracks, raisedOverlapM }, null, 2));
  assert.ok(Math.abs(raisedOverlapM - 0.02) < 0.001, "failed to detect the 20 mm raised pavement");
  for (const track of tracks) {
    assert.equal(track.complete.misses, 0, JSON.stringify(track.complete.firstMiss));
    const visited = track.complete.transitions.map(t => t.owner);
    assert.deepEqual([...new Set(visited)], owners);
    assert.equal(visited.at(-1), owners[2]);
    assert.ok(track.complete.maxOverlapHeightDifferenceM <= 0.005, "overlapping pavement differs by more than 5 mm");
    assert.ok(track.removedShared.misses > 0);
    assert.deepEqual([...new Set(track.removedShared.transitions.map(t => t.owner))], [owners[0], null, owners[2]]);
  }
} finally {
  complete.free();
  removed.free();
  raised.free();
}
