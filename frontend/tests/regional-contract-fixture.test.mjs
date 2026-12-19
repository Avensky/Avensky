import assert from "node:assert/strict";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildDrivingMap } from "../src/navigation/lanes/drivingLanes.ts";
import { lanePath, locateLane } from "../src/navigation/lanes/laneRoute.ts";
import { layoutJSON, parseLayoutText, updatePiece } from "../src/worldBuilder/document/layoutDocument.ts";
import { mapExport, parseMapText } from "../src/worldBuilder/document/mapDocument.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { terrainGeometry } from "../src/worldBuilder/scene/terrainSurface.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { regionalContractFixture, validateRegionalFixtureSeams } from "../src/worldBuilder/generation/regionalContractFixture.ts";
import { waterSurfaceAt } from "../src/worldBuilder/generation/waterRegions.ts";
import { makeWorld } from "./fixtures/threeCityCollisionWorld.mjs";

const layoutOf = fixture => fixture.map.authored_layout;
const item = (fixture, id) => layoutOf(fixture).objects.find(o => o.id === id);
const height = x => 6 + .04 * x;
const close = (actual, expected, tolerance = .02) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);

function acrossRoad(graph, reverse = false) {
  const x = reverse ? 80 : -80, heading = reverse ? -Math.PI / 2 : Math.PI / 2;
  const z = reverse ? 2 : -2;
  const start = locateLane(graph, { x, y: height(x), z }, heading);
  const end = locateLane(graph, { x: -x, y: height(-x), z }, heading);
  assert.ok(start && end);
  return lanePath(graph, start, end);
}

test("R-F01 exports one finite asset-free fixture and preserves its shared and protected identities", () => {
  const fixture = regionalContractFixture(), layout = layoutOf(fixture);
  assert.deepEqual(regionalContractFixture(), fixture, "the same source produces the same fixture");
  assert.deepEqual(validateRegionalFixtureSeams(fixture), { roadSeams: 1, waterSeams: 1 });
  assert.equal(layout.repeat, false);
  assert.equal(layout.ground, false);
  assert.equal(fixture.map.visuals.length, 0);
  assert.ok(layout.objects.every(o => !o.model && !o.road && !o.vehicle));
  assert.deepEqual(parseLayoutText(layoutJSON(layout)), layout);
  const saved = parseMapText(mapExport(fixture.map));
  assert.deepEqual(saved.authored_layout, layout);
  assert.deepEqual(saved.team_spawns.red[0].local, [-80, -2]);
  assert.equal(saved.team_spawns.red[0].surface_y, height(-80));
  assert.deepEqual(validateRegionalFixtureSeams({ ...fixture, map: saved }), { roadSeams: 1, waterSeams: 1 });

  const shared = fixture.sharedFeatures[0];
  assert.equal(layout.objects.filter(o => o.id === shared.objectId).length, 1);
  assert.equal(shared.ownerSectorId, "u4-west");
  assert.ok(fixture.sectors.every(sector => sector.objectIds.includes(shared.objectId)));
  const protectedId = fixture.protectedParcel.objectIds[0];
  assert.equal(item(fixture, protectedId).locked, true);
  assert.throws(() => updatePiece(layout, protectedId, { position: [0, 0, 0] }), /Unlock/);
  const restored = JSON.parse(JSON.stringify(fixture));
  assert.deepEqual(restored.savedLocation, fixture.savedLocation);
  assert.equal(restored.savedLocation.deckId, restored.savedLocation.surfaceId);
  assert.deepEqual(restored.protectedParcel, fixture.protectedParcel);
});

test("R-F01 uses actual graded triangles and keeps two-way navigation separate from the upper deck", () => {
  const fixture = regionalContractFixture(), layout = layoutOf(fixture);
  for (const id of ["u4-road-west", "u4-road-east", "u4-bridge-deck"]) {
    const road = item(fixture, id), geometry = terrainGeometry(road, "asphalt");
    try {
      assert.deepEqual([...geometry.index.array], terrainIndices(road.terrain));
      const vertices = geometry.attributes.position;
      road.terrain.points.forEach((point, i) => point.forEach((v, axis) =>
        close(vertices.array[i * 3 + axis], v, 1e-6)));
    } finally { geometry.dispose(); }
  }
  for (const id of ["u4-road-west", "u4-road-east"]) {
    const survey = landSurvey([item(fixture, id)]);
    for (const z of [-4.25, -2, 0, 2, 4.25]) close(survey(0, z), 6);
  }
  const graph = buildDrivingMap(layout.objects);
  for (const reverse of [false, true]) {
    const route = acrossRoad(graph, reverse);
    assert.ok(route && route.length > 1);
    assert.deepEqual(new Set(route.map(i => graph.lanes[i].road)), new Set(["u4-road-west", "u4-road-east"]));
  }
  assert.ok(graph.lanes.every(lane => lane.next.every(next =>
    (lane.road === "u4-bridge-deck") === (graph.lanes[next].road === "u4-bridge-deck"))));
  for (const [y, expected] of [[6, "u4-road-west"], [14, "u4-bridge-deck"]]) {
    const found = locateLane(graph, { x: 0, y, z: 0 });
    assert.ok(found);
    if (y === 6) assert.match(graph.lanes[found.lane].road, /^u4-road-/);
    else assert.equal(graph.lanes[found.lane].road, expected);
  }
  const [x, y, z] = fixture.savedLocation.position;
  const upper = locateLane(graph, { x, y, z });
  assert.equal(graph.lanes[upper.lane].road, fixture.savedLocation.surfaceId);
  close(landSurvey([item(fixture, fixture.savedLocation.surfaceId)])(x, z), y);
});

test("R-F01 native contact probes retain support at the road seam and upper deck", async () => {
  await RAPIER.init();
  const fixture = regionalContractFixture(), world = makeWorld(layoutOf(fixture));
  try {
    for (let step = -8; step <= 8; step++) {
      const x = step * .5;
      for (const z of [-3, -1, 1, 3]) {
        const ray = new RAPIER.Ray({ x, y: height(x) + .6, z }, { x: 0, y: -1, z: 0 });
        const hit = world.castRayAndGetNormal(ray, 1, true);
        assert.ok(hit, `missing physical support at ${x},${z}`);
        assert.match(hit.collider.parent().userData.id, /^u4-road-(west|east)$/);
        if (x !== 0) assert.equal(hit.collider.parent().userData.id, x < 0 ? "u4-road-west" : "u4-road-east");
        close(hit.toi, .6);
        assert.ok(hit.normal.y > .99);
      }
    }
    for (const p of [-12, -.5, 0, .5, 12]) {
      const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x: p, y: 14.6, z: p }, { x: 0, y: -1, z: 0 }), 1, true);
      assert.equal(hit?.collider.parent().userData.id, "u4-bridge-deck");
      close(hit.toi, .6);
    }
  } finally { world.free(); }
});

test("R-F01 water reaches share one mean plane and world-coordinate wave sample", () => {
  const fixture = regionalContractFixture(), west = item(fixture, "u4-water-west"), east = item(fixture, "u4-water-east");
  for (const z of [24, 32, 44, 56, 64]) {
    for (const x of [-.01, 0, .01]) close(waterSurfaceAt([west, east], x, z), 0, 1e-9);
    for (const seconds of [0, 3, 17]) {
      close(waterSurfaceAt([west], 0, z, seconds), waterSurfaceAt([east], 0, z, seconds), 1e-9);
    }
  }
});

test("R-F01 rejects real seam defects even when navigation or claimed witness points still agree", () => {
  const lip = regionalContractFixture();
  item(lip, "u4-road-east").position[1] += .05;
  assert.ok(acrossRoad(buildDrivingMap(layoutOf(lip).objects)), "lane proximity alone tolerates this unsafe lip");
  lip.seamWitnesses[0].points = [[0, 6.05, 0]];
  assert.throws(() => validateRegionalFixtureSeams(lip), /road seam geometry/);

  for (const axis of [0, 2]) {
    const gap = regionalContractFixture();
    item(gap, "u4-road-east").position[axis] += .05;
    assert.throws(() => validateRegionalFixtureSeams(gap), /road seam/);
  }
  const water = regionalContractFixture();
  item(water, "u4-water-east").position[1] += .01;
  water.seamWitnesses[1].points = [[0, .01, 44]];
  assert.throws(() => validateRegionalFixtureSeams(water), /water seam geometry/);
  const missing = regionalContractFixture();
  missing.sectors[1].objectIds = missing.sectors[1].objectIds.filter(id => id !== "u4-water-east");
  assert.throws(() => validateRegionalFixtureSeams(missing), /missing sector object/);
});

test("R-F01 a closure cannot route across a missing sector road or through the upper deck", () => {
  const layout = layoutOf(regionalContractFixture()), graph = buildDrivingMap(layout.objects);
  const eastLane = graph.lanes.find(lane => lane.road === "u4-road-east").start;
  for (const objects of [layout.objects.filter(o => o.id !== "u4-road-east"), layout.objects]) {
    const closed = buildDrivingMap(objects, new Set(["u4-road-east"]));
    assert.equal(locateLane(closed, eastLane, undefined, "road", "u4-road-east"), null);
    const west = locateLane(closed, { x: -40, y: height(-40), z: -2 });
    const upper = locateLane(closed, { x: 0, y: 14, z: 0 });
    assert.equal(lanePath(closed, west, upper), null);
  }
});
