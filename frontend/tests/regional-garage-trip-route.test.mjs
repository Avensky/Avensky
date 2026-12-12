import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { buildDrivingMap, distance } from "../src/navigation/lanes/drivingLanes.ts";
import { locateLane, lanePath, routePoints } from "../src/navigation/lanes/laneRoute.ts";

const installed = new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url);

test("the first departure seam has a directed route to an Imperial Beach curb bay", t => {
  const { objects } = JSON.parse(readFileSync(installed)).authored_layout;
  const map = buildDrivingMap(objects);
  const bay = objects.find(o => o.id === "curb-park-bin-ib-palm-3-0-0");
  assert.ok(bay, "installed curb marker missing");
  const [x, y, z] = bay.position;
  // Horizontal witness from the native drive. Constrain projection to the driven deck.
  const start = locateLane(map, { x: 1536.044, z: 2435.048 }, Math.PI / 2, "road", "bi-internacional-deck-0");
  const end = locateLane(map, { x, y, z });
  assert.ok(start && start.distance < 4, "departure crossing is off the deck lanes");
  assert.ok(end && end.distance < 4, "curb is outside the adjacent lane");
  assert.equal(map.lanes[end.lane].road, "bin-ib-palm-3");
  const path = lanePath(map, start, end);
  assert.ok(path, "no directed connection from the seam to the curb lane");
  const points = routePoints(map, path, start.point, end.point);
  const lengthM = points.slice(1).reduce((sum, point, i) => sum + distance(points[i], point), 0);
  const output = process.env.AVENSKY_GARAGE_TRIP_ROUTE;
  if (output) {
    const root = new URL("../../", import.meta.url);
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    const mapPath = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
    git("diff", "--quiet", "HEAD", "--", mapPath, "frontend/src", "packages");
    const a = points[21], b = points[22];
    // These indices identify the archived deck-to-port turn only on this alignment.
    assert.ok(a && b && Math.hypot(a.x - 1558.491, a.z - 2431.256, b.x - 1547.836, b.z - 2422.067) < 0.02,
      "the route changed; identify the deck exit again before using this diagnostic");
    const fraction = 0.615;
    const x = a.x + fraction * (b.x - a.x), z = a.z + fraction * (b.z - a.z);
    const heights = {};
    for (const id of ["bi-internacional-deck-1", "bi-ysidro-port-0", "bi-internacional-deck-parapet--1-20"]) {
      const object = objects.find(o => o.id === id);
      heights[id] = object ? landSurvey([object])(x, z) ?? null : null;
    }
    const report = {
      revision: git("rev-parse", "HEAD"), mapBlob: git("rev-parse", "HEAD:" + mapPath),
      bay: bay.id, waypoints: points.map(({ x, y, z }) => [x, y, z]),
      meshWitness: { segment: [21, 22], fraction, x, z, routeY: a.y + fraction * (b.y - a.y), heights },
    };
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    t.diagnostic(JSON.stringify(report.meshWitness));
  }
  t.diagnostic(JSON.stringify({ bay: bay.id, lanes: path.length, lengthM, curbOffsetM: end.distance,
    roads: [...new Set(path.map(i => map.lanes[i].road))] }));
});

test("garage diagnostic separates a passed target plane from a lateral miss",async()=>{
  const {evaluateWaypoint,measureApproach}=await import("../../docs/world-builder/diagnostics/garage-trip-approach.mjs");
  const path=[[0,16,0],[3,15,4]];
  // Four metres beyond the plane, three metres along the perpendicular.
  const result=measureApproach(path,1,3,9);
  assert.equal(result.horizontalDistanceM,5);
  assert.equal(result.pastTargetM,4);
  assert.equal(result.crossTrackM,3);
  const before=measureApproach(path,1,0,0);
  assert.equal(before.pastTargetM,-5);
  assert.equal(before.crossTrackM,0);
  assert.throws(()=>measureApproach(path,0,0,0),/preceding/);
  assert.throws(()=>measureApproach([path[0],path[0]],1,0,0),/Coincident/);

  // A follower may advance after crossing the target plane only while it is
  // still inside the same two-metre route corridor. This matches the retained
  // BRZ observation without allowing a lateral pass to skip a waypoint.
  assert.deepEqual(evaluateWaypoint(path,0,0,0),{
    target:0,horizontalDistanceM:0,acquired:true,reason:"radius",
  });
  assert.equal(evaluateWaypoint(path,1,3,9).acquired,false);
  const crossed=evaluateWaypoint(path,1,5.372,7.221);
  assert.ok(crossed.pastTargetM > 3.99);
  assert.ok(Math.abs(crossed.crossTrackM) < 0.04);
  assert.equal(crossed.acquired,true);
  assert.equal(crossed.reason,"target-plane");
  assert.throws(()=>evaluateWaypoint(path,1,3,4,0),/positive finite/);
});
