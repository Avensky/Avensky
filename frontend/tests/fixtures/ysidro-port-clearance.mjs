// Static clearance on the installed GPS chord leaving Internacional deck 1.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { makeWorld } from "./threeCityCollisionWorld.mjs";

const revision = "4583495551e1596d78456fc9cdc68ff9a582374e";
assert.ok(process.argv[2], "Supply the clean #520 target checkout");
const root = resolve(process.argv[2]);
const git = (...args) => execFileSync("git", ["--no-optional-locks", "-C", root, ...args], { encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), revision, "target revision changed");
const mapFile = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
assert.equal(git("status", "--porcelain"), "", "modified target inputs");
const load = name => import(pathToFileURL(resolve(root, "frontend/src/navigation/lanes", name)).href);
const { buildDrivingMap } = await load("drivingLanes.ts");
const { locateLane, lanePath, routePoints } = await load("laneRoute.ts");
const { objects } = JSON.parse(readFileSync(resolve(root, mapFile))).authored_layout;
const bay = objects.find(o => o.id === "curb-park-bin-ib-palm-3-0-0");
const rail = objects.find(o => o.id === "bi-internacional-deck-parapet--1-20");
assert.ok(bay && rail?.solid && rail.terrain);
const map = buildDrivingMap(objects);
const [x, y, z] = bay.position;
const start = locateLane(map, { x: 1536.044, z: 2435.048 }, Math.PI / 2, "road", "bi-internacional-deck-0");
const end = locateLane(map, { x, y, z });
const path = lanePath(map, start, end);
assert.ok(path && map.lanes[end.lane].road === "bin-ib-palm-3");
const points = routePoints(map, path, start.point, end.point);
const a = points[21], b = points[22];
assert.ok(Math.hypot(a.x-1558.491, a.z-2431.256, b.x-1547.836, b.z-2422.067) < .01, "connector moved");
await RAPIER.init();
const world = makeWorld({ objects: [rail] });
try {
  const delta = { x: b.x-a.x, y: b.y-a.y, z: b.z-a.z };
  // The ray uses the full displacement, so time of impact is a chord fraction.
  const probe = offset => {
    const ray = new RAPIER.Ray({ x:a.x, y:a.y+offset, z:a.z }, delta);
    const hit = world.castRay(ray, 1, true);
    return hit ? { fraction: hit.toi, position: ray.pointAt(hit.toi), collider: hit.collider.parent().userData.id } : null;
  };
  const bodyHeight = probe(1.5), highControl = probe(4);
  console.log(JSON.stringify({ revision, rail: rail.id, segment: [21, 22], bodyOffsetM: 1.5, bodyHeight, highControl }, null, 2));
  assert.equal(highControl, null, "high control unexpectedly struck the rail");
  assert.equal(bodyHeight, null, "1.5 m clearance line intersects the installed parapet");
} finally {
  world.free();
}
