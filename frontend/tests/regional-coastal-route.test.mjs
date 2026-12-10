import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildCoastalRouteDocument, coastalRouteCourse, coastalRouteViews, validateCoastalRouteGeometry } from "../src/worldBuilder/generation/regionalCoastalRouteDocument.ts";
import { COASTAL_ROUTE_ROAD_IDS } from "../src/worldBuilder/generation/regionalCoastalRouteGeometry.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import { roadAsset, roleSolid } from "../src/worldBuilder/roads/roadCatalog.ts";
import { regionalAssetsForObjects, verifyRegionalManifest } from "../src/world/regionalManifest.ts";
import { canonicalRegionalObject, verifyRegionalPayload } from "../src/world/regionalPayload.ts";

const source = await readFile(new URL("./fixtures/regional-coastal-route.json", import.meta.url), "utf8");
const fresh = () => JSON.parse(source);
const object = (map, id) => map.authored_layout.objects.find(item => item.id === id);

test("coastal route seals a deterministic finite three-sector pilot using only verified dependencies", async () => {
  const { map, payloads, report } = await buildCoastalRouteDocument();
  assert.equal(JSON.stringify(map, null, 2) + "\n", source);
  assert.equal(map.map_id, "road_precision");
  assert.equal(map.authored_layout.repeat, false);
  assert.equal(map.authored_layout.ground, false);
  assert.equal(map.regional_manifest.world_id, "avensky-u4-coastal-route-pilot");
  assert.equal(map.regional_manifest.version, 3);
  assert.deepEqual(map.regional_manifest.sectors.map(sector => sector.id), ["u4-coastal-harbor", "u4-coastal-bluffs", "u4-coastal-hillside"]);
  assert.equal(map.regional_manifest.asset_dependencies.reduce((sum, dependency) => sum + dependency.size, 0), 1816192);
  await verifyRegionalManifest(map);
  assert.ok(report.routeLengthM > 648 && report.routeLengthM < 650);
  assert.equal(report.elevationGainM, 20);
  assert.ok(report.maxGradePercent > 6.4 && report.maxGradePercent < 6.5);
  assert.ok(report.minClearanceM > 6.5 && report.minClearanceM < 6.7);
  assert.ok(report.minWidthM > 8.4999);
  assert.equal(report.joinCount, 4);
  assert.ok(report.maxJoinGapM < .00002);
  assert.ok(report.maxLandGapM < .00002);
  assert.equal(report.maxWaterGapM, 0);
  assert.equal(report.navigableBothDirections, true);
  const resident = [];
  for (const [index, sector] of map.regional_manifest.sectors.entries()) {
    const bytes = await readFile(new URL("./fixtures/regional-payloads/" + sector.payload.url.split("/").at(-1), import.meta.url));
    assert.deepEqual(bytes, Buffer.from(payloads[index].bytes));
    const records = await verifyRegionalPayload(map, sector, Uint8Array.from(bytes).buffer);
    assert.deepEqual(regionalAssetsForObjects(map, records).map(asset => asset.asset),
      index === 1 ? [] : ["commercial-cafe-01-3x2", "road_narrow"]);
    resident.push(new Map(records.map(record => [record.id, canonicalRegionalObject(record)])));
  }
  for (const feature of map.regional_manifest.shared_features) {
    const copies = map.regional_manifest.sectors.flatMap((sector, i) => feature.sector_ids.includes(sector.id) ? [resident[i].get(feature.object_id)] : []);
    assert.ok(copies.length > 1 && copies.every(copy => copy && copy === copies[0]));
  }
  assert.equal(coastalRouteViews.length, 3);
  assert.ok(coastalRouteViews.every(view => view.position.length === 3 && view.target.length === 3));
});

test("coastal measurements reject physical gaps, excessive grades, low clearance and discontinuous scenery", () => {
  const variants = [
    [map => { object(map, "u4-coastal-road-harbor-grade").position[0] += .05; }, /pavement join/],
    [map => { const road = object(map, "u4-coastal-road-bluffs"); road.terrain.points[30][1] += .15; road.terrain.points[31][1] += .15; }, /physical pavement grade/],
    [map => { object(map, "u4-coastal-lookout-deck").position[1] -= 1; }, /overhead clearance/],
    [map => { object(map, "u4-coastal-land-bluffs").position[1] += .05; }, /land join/],
    [map => { object(map, "u4-coastal-water-bluffs").position[1] += .002; }, /water join/],
    [map => { object(map, "u4-coastal-turn-hillside").solid = false; }, /no pavement/],
    [map => { object(map, "u4-coastal-road-harbor").road.collision.surface = false; }, /measured two-way asphalt/],
    [map => { object(map, "u4-coastal-road-bluffs").terrain.traffic = "one-way"; }, /two-way pavement/],
  ];
  for (const [change, message] of variants) {
    const map = fresh(); change(map);
    assert.throws(() => validateCoastalRouteGeometry(map), message);
  }
});

// Construct the actual supported collider families in this fixed source. The
// independent Rapier raycasts below detect fallback-land contact at a seam;
// a favorable lane graph or a centerline marker cannot pass that assertion.
function collisionWorld(map) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const mesh = (vertices, indices) => RAPIER.ColliderDesc.trimesh(Float32Array.from(vertices.flat()), Uint32Array.from(indices.flat()));
  for (const item of map.authored_layout.objects.filter(item => item.solid)) {
    const half = item.yaw * Math.PI / 360;
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...item.position)
      .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }));
    body.userData = item.id;
    if (item.road || item.model) {
      const asset = item.road ? roadAsset(item.road.asset) : modelAsset(item.model.asset);
      for (const part of asset.colliders) {
        if (item.road ? !roleSolid(part.role, item.road) : !item.model.visible[part.role] || !item.model.collision[part.role]) continue;
        world.createCollider(mesh(part.vertices.map(vertex => vertex.map((value, i) => value * item.size[i] / asset.size[i])), part.indices), body);
      }
    } else if (item.terrain) {
      world.createCollider(mesh(item.terrain.points.map(vertex => vertex.map((value, i) => value * item.size[i])), terrainIndices(item.terrain)), body);
    } else for (const part of item.parts.filter(part => part.solid !== false)) {
      assert.equal(part.shape, "box");
      assert.equal(part.rise, undefined);
      world.createCollider(RAPIER.ColliderDesc.cuboid(...part.size.map((value, i) => value * item.size[i] / 2))
        .setTranslation(...part.position.map((value, i) => value * item.size[i])), body);
    }
  }
  world.step();
  return world;
}

test("actual Rapier pavement supports both lane courses, every join and forward-gear turnarounds", async () => {
  await RAPIER.init();
  const map = fresh(), course = coastalRouteCourse(map), world = collisionWorld(map);
  try {
    assert.deepEqual(course.fromWestSpawn[0], { x: -304, y: 6, z: -37.96 });
    assert.deepEqual(course.fromEastSpawn[0], { x: 304, y: 26, z: 37.96 });
    assert.equal(course.supportAt(0, 90), null, "water/land cannot masquerade as road support");
    for (const path of [course.forward, course.reverse, course.eastTurn, course.westTurn]) {
      for (const [i, p] of path.entries()) {
        const before = path[Math.max(0, i - 1)], after = path[Math.min(path.length - 1, i + 1)];
        const length = Math.hypot(after.x - before.x, after.z - before.z);
        const dx = (after.x - before.x) / length, dz = (after.z - before.z) / length;
        for (const along of [-1.25, 1.25]) for (const side of [-.8, .8]) {
          const x = p.x + along * dx - side * dz, z = p.z + along * dz + side * dx;
          const expected = course.supportAt(x, z);
          assert.ok(expected, `wheel has no paved support at ${x},${z}`);
          const hit = world.castRay(new RAPIER.Ray({ x, y: expected.y + .8, z }, { x: 0, y: -1, z: 0 }), 1.2, true);
          assert.ok(hit, `wheel ray misses at ${x},${z}`);
          assert.match(hit.collider.parent().userData, /^u4-coastal-(?:road|turn)-/, "support comes from actual pavement, never underlying land");
          assert.ok(Math.abs(expected.y + .8 - hit.toi - expected.y) < .005);
        }
      }
    }
    for (const join of course.joins) for (const dx of [-.04, .04]) for (const offset of [-3, 0, 3]) {
      const x = join.point.x + dx, z = join.point.z + offset, expected = course.supportAt(x, z);
      assert.ok(expected);
      const hit = world.castRay(new RAPIER.Ray({ x, y: expected.y + .8, z }, { x: 0, y: -1, z: 0 }), 1.2, true);
      assert.ok(hit && COASTAL_ROUTE_ROAD_IDS.includes(hit.collider.parent().userData));
      assert.ok(Math.abs(hit.toi - .8) < .005);
    }
    const support = course.supportAt(0, 0);
    const overhead = world.castRay(new RAPIER.Ray({ x: 0, y: support.y + .05, z: 0 }, { x: 0, y: 1, z: 0 }), 12, true);
    assert.equal(overhead.collider.parent().userData, "u4-coastal-lookout-deck");
    assert.ok(Math.abs(overhead.toi + .05 - 7) < .005);
    for (const [a, b] of [[course.forward.at(-1), course.eastTurn[0]], [course.eastTurn.at(-1), course.reverse[0]],
      [course.reverse.at(-1), course.westTurn[0]], [course.westTurn.at(-1), course.forward[0]]]) {
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .00002, "turn courses are continuous without teleportation");
    }
  } finally { world.free(); }
});
