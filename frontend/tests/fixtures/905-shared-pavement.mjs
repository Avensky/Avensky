// Offline station samples between the exported chassis poses on the R06 connector.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const { revision, sha256, fixture } = JSON.parse(readFileSync(process.argv[2], "utf8"));
assert.equal(revision, "fa060c955dced4f11b59ba190c7ba4639c2c4c02");
assert.equal(sha256, "7490750afd16c7c254838401278e053115bf895176f4ef55822087f54e03bb50");
assert.equal(createHash("sha256").update(JSON.stringify(fixture)).digest("hex"), sha256);
assert.equal(fixture.fixtureId, "r06-sr905-west-to-i5-south");
const shared = "bi-sr905-west-0";
assert.deepEqual(fixture.support.map(o => o.id), ["bi-sr905-0", shared, "bi-i5-0-1"]);
assert.deepEqual(fixture.vehicles.map(v => v.id), ["brz", "sierra"]);

function sample(world, poses) {
  let misses = 0, firstMiss = null;
  const owners = [];
  for (let i = 1; i < poses.length; i++) {
    const [x, y, z] = poses[i].slice(0, 3).map((v, axis) => (v + poses[i-1][axis]) / 2);
    const ray = new RAPIER.Ray({ x, y: y + 1, z }, { x: 0, y: -1, z: 0 });
    const hit = world.castRay(ray, 2, true);
    if (!hit || Math.abs(hit.toi - 1) > 0.005) {
      misses++;
      firstMiss ??= { interval: i - 1, x, y, z, surfaceDeltaM: hit ? 1 - hit.toi : null };
      continue;
    }
    const id = hit.collider.parent().userData.id;
    if (owners.at(-1) !== id) owners.push(id);
  }
  return { midpoints: poses.length - 1, misses, firstMiss, owners };
}

await RAPIER.init();
const intact = makeWorld({ objects: fixture.support });
const missing = makeWorld({ objects: fixture.support.filter(o => o.id !== shared) });
try {
  const rows = fixture.vehicles.map(({ id, poses }) => ({
    id, intact: sample(intact, poses), removedShared: sample(missing, poses),
  }));
  console.log(JSON.stringify({ revision, sha256, rows }, null, 2));
  for (const row of rows) {
    assert.equal(row.intact.misses, 0, row.id + " midpoint misses the projected pavement");
    assert.deepEqual(row.intact.owners, fixture.support.map(o => o.id));
    assert.ok(row.removedShared.misses > 0, row.id + " failed to detect the missing connector");
  }
} finally {
  intact.free();
  missing.free();
}
