import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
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
  t.diagnostic(JSON.stringify({ bay: bay.id, lanes: path.length, lengthM, curbOffsetM: end.distance,
    roads: [...new Set(path.map(i => map.lanes[i].road))] }));
});
