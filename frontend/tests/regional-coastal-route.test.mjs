import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import RAPIER from "@dimforge/rapier3d-compat";
import { buildCoastalRouteDocument, coastalLandscapeWitnesses, coastalRouteCourse, coastalRouteViews, validateCoastalRouteGeometry } from "../src/worldBuilder/generation/regionalCoastalRouteDocument.ts";
import { COASTAL_ROUTE_ROAD_IDS } from "../src/worldBuilder/generation/regionalCoastalRouteGeometry.ts";
import { authoredSurfaceHeight } from "../src/worldBuilder/generation/authoredSurfaceHeight.ts";
import { terrainIndices } from "../src/worldBuilder/document/terrainGrid.ts";
import { modelAsset } from "../src/worldBuilder/models/modelCatalog.ts";
import { roadAsset, roleSolid } from "../src/worldBuilder/roads/roadCatalog.ts";
import { MAX_REGIONAL_PAYLOAD_BYTES, regionalAssetsForObjects, verifyRegionalManifest } from "../src/world/regionalManifest.ts";
import { REGIONAL_CACHE_MAX_BYTES, REGIONAL_CACHE_MAX_ENTRIES } from "../src/world/regionalPayloadCache.ts";
import { canonicalRegionalObject, verifyRegionalPayload } from "../src/world/regionalPayload.ts";
import { coastalPaintedRoad } from "../src/worldBuilder/scene/coastalRoadPaint.ts";

const source = await readFile(new URL("./fixtures/regional-coastal-route.json", import.meta.url), "utf8");
const fresh = () => JSON.parse(source);
const object = (map, id) => map.authored_layout.objects.find(item => item.id === id);

test("coastal route seals a deterministic finite three-sector pilot using only verified dependencies", async () => {
  const { map, payloads, report } = await buildCoastalRouteDocument();
  assert.equal(JSON.stringify(map, null, 2) + "\n", source);
  assert.equal(map.map_id, "road_precision");
  assert.equal(map.authored_layout.repeat, false);
  assert.equal(map.authored_layout.ground, false);
  assert.deepEqual(map.authored_layout.objects.filter(coastalPaintedRoad).map(item => item.id).sort(),
    ["u4-coastal-road-bluffs", "u4-coastal-road-harbor-grade", "u4-coastal-road-hillside-grade"],
    "The real curved pavement ribbons receive lane paint; existing model paint and rest bays stay unchanged");
  assert.equal(map.regional_manifest.world_id, "avensky-u4-coastal-route-pilot");
  assert.equal(map.regional_manifest.version, 3);
  assert.deepEqual(map.regional_manifest.sectors.map(sector => sector.id), ["u4-coastal-harbor", "u4-coastal-bluffs", "u4-coastal-hillside"]);
  assert.equal(map.regional_manifest.asset_dependencies.reduce((sum, dependency) => sum + dependency.size, 0), 1816192);
  assert.ok(Buffer.byteLength(source) <= MAX_REGIONAL_PAYLOAD_BYTES, "The private publisher can read the complete source fixture");
  const cached = [...payloads, ...map.regional_manifest.asset_dependencies];
  assert.ok(cached.length <= REGIONAL_CACHE_MAX_ENTRIES && cached.reduce((sum, item) => sum + item.size, 0) <= REGIONAL_CACHE_MAX_BYTES,
    "All three payloads and exact model bytes fit the production cache for a zero-GET return");
  assert.ok(map.authored_layout.objects.length <= 3584);
  const shapes = map.authored_layout.objects.reduce((sum, item) => sum + (item.terrain ? terrainIndices(item.terrain).length / 3
    : item.road ? roadAsset(item.road.asset).colliders.filter(part => roleSolid(part.role, item.road)).length
      : item.model ? modelAsset(item.model.asset).colliders.filter(part => item.model.visible[part.role] && item.model.collision[part.role]).length
        : item.parts.length), 0);
  assert.ok(shapes <= 20480, "Scenery stays within the server's authored shape/terrain-triangle budget");
  assert.ok(map.regional_manifest.sectors.reduce((sum, sector) => sum + sector.object_ids.length + sector.dependencies.length, 0) <= 8192);
  await verifyRegionalManifest(map);
  assert.ok(report.routeLengthM > 600 && report.routeLengthM < 1000);
  assert.ok(report.elevationGainM >= 2 && report.elevationGainM < 3, "The road stays low beside the water instead of climbing into the inland hills");
  assert.ok(report.maxGradePercent > 0 && report.maxGradePercent <= 8);
  assert.ok(report.minClearanceM >= 6, "The rest-stop shelter preserves the existing overhead clearance gate");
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
  assert.deepEqual(coastalRouteViews.map(view => view.id), ["harbor-from-hillside", "shoreline-review-camera", "airborne-corridor-review", "coastal-road-eye", "marsh-and-rest-stop", "marsh-channel-eye"]);
  assert.ok(coastalRouteViews.every(view => view.position.length === 3 && view.target.length === 3));
});

test("coastal measurements reject physical gaps, excessive grades, low clearance and discontinuous scenery", () => {
  const variants = [
    [map => { object(map, "u4-coastal-road-harbor-grade").position[0] += .05; }, /pavement join/],
    [map => { const road = object(map, "u4-coastal-road-bluffs"); road.terrain.points[30][1] += 2 / road.size[1]; road.terrain.points[31][1] += 2 / road.size[1]; }, /physical pavement grade/],
    [map => { const clearance = validateCoastalRouteGeometry(map).minClearanceM;
      object(map, "u4-coastal-lookout-deck").position[1] -= clearance - 5.5; }, /overhead clearance/],
    [map => { object(map, "u4-coastal-land-bluffs").position[1] += .05; }, /land join/],
    [map => { object(map, "u4-coastal-water-bluffs").position[1] += .002; }, /water join/],
    [map => { object(map, "u4-coastal-turn-hillside").solid = false; }, /no pavement/],
    [map => { object(map, "u4-coastal-road-harbor").road.collision.surface = false; }, /measured two-way asphalt/],
    [map => { object(map, "u4-coastal-road-bluffs").terrain.traffic = "one-way"; }, /two-way pavement/],
    [map => { object(map, "u4-coastal-rest-west").solid = false; }, /rest stops need solid/],
    [map => { object(map, "u4-coastal-rest-west").position[2] += 1; }, /rest stop does not join/],
    [map => { object(map, "u4-coastal-dune-west").terrain.surface = "grass"; }, /physical sand/],
    [map => { object(map, "u4-coastal-marsh-field").position[1] += 1; }, /shallow physical channel/],
    [map => { object(map, "u4-coastal-marsh-water-0").solid = true; }, /water must be non-solid/],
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
      const half = part.size.map((value, i) => value * item.size[i] / 2);
      // Match the server's sloped-box hull for the actual graded guardrails;
      // ignoring these solids would make a blocked shoulder falsely pass.
      const collider = part.rise === undefined ? RAPIER.ColliderDesc.cuboid(...half)
        : RAPIER.ColliderDesc.convexHull(Float32Array.from([-1, 1].flatMap(side => [-half[1], half[1]].flatMap(y => [-half[2], half[2]].flatMap(z =>
          [side * half[0], y + side * part.rise * item.size[1] / 2, z])))));
      assert.ok(collider);
      world.createCollider(collider.setTranslation(...part.position.map((value, i) => value * item.size[i])), body);
    }
  }
  world.step();
  return world;
}

test("actual Rapier pavement supports both lane courses, every join and forward-gear turnarounds", async () => {
  await RAPIER.init();
  const map = fresh(), course = coastalRouteCourse(map), world = collisionWorld(map);
  try {
    assert.deepEqual(course.fromWestSpawn[0], { x: -304, y: 5, z: -37.96 });
    assert.deepEqual(course.fromEastSpawn[0], { x: 304, y: 7, z: 37.96 });
    assert.equal(course.supportAt(0, 90), null, "water/land cannot masquerade as road support");
    const pavementIds = new Set([...COASTAL_ROUTE_ROAD_IDS, "u4-coastal-turn-harbor", "u4-coastal-turn-hillside", ...course.restStops.map(stop => stop.surfaceId)]);
    for (const path of [course.forward, course.reverse, course.eastTurn, course.westTurn, ...course.restStops.map(stop => stop.path)]) {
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
          assert.ok(pavementIds.has(hit.collider.parent().userData), "support comes from actual pavement, never underlying land");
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
    for (const stop of course.restStops) for (const [point, neighbor] of [[stop.entry, stop.path[1]], [stop.exit, stop.path.at(-2)]]) {
      const length = Math.hypot(neighbor.x - point.x, neighbor.z - point.z);
      const dx = (neighbor.x - point.x) / length, dz = (neighbor.z - point.z) / length;
      for (const along of [-.04, .04]) for (const side of [-.8, .8]) {
        const x = point.x + along * dx - side * dz, z = point.z + along * dz + side * dx;
        const expected = course.supportAt(x, z);
        assert.ok(expected, "Every pull-off entry and exit has paved wheel support on both sides of its join");
        const hit = world.castRay(new RAPIER.Ray({ x, y: expected.y + .8, z }, { x: 0, y: -1, z: 0 }), 1.2, true);
        assert.ok(hit && pavementIds.has(hit.collider.parent().userData));
        assert.ok(Math.abs(hit.toi - .8) < .005, "A rest-stop transition cannot fall through to the beach or shoulder");
      }
    }
    const shelter = coastalLandscapeWitnesses(map).shelterClearancePoint, support = course.supportAt(shelter.x, shelter.z);
    assert.ok(support);
    const overhead = world.castRay(new RAPIER.Ray({ x: shelter.x, y: support.y + .05, z: shelter.z }, { x: 0, y: 1, z: 0 }), 12, true);
    assert.ok(overhead);
    assert.equal(overhead.collider.parent().userData, "u4-coastal-lookout-deck");
    assert.ok(overhead.toi + .05 >= 6, "The actual shelter underside clears a vehicle above the rest-stop surface");
    for (const [a, b] of [[course.forward.at(-1), course.eastTurn[0]], [course.eastTurn.at(-1), course.reverse[0]],
      [course.reverse.at(-1), course.westTurn[0]], [course.westTurn.at(-1), course.forward[0]]]) {
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .00002, "turn courses are continuous without teleportation");
    }
  } finally { world.free(); }
});

test("physical sand, coastal rock and marsh beds meet the low road without substituting water for support", async () => {
  await RAPIER.init();
  const map = fresh(), course = coastalRouteCourse(map), witness = coastalLandscapeWitnesses(map), world = collisionWorld(map);
  const terrain = map.authored_layout.objects.filter(item => item.solid && item.terrain);
  const hitAt = (point, offset = .5, distance = 2) => {
    const hit = world.castRay(new RAPIER.Ray({ x: point.x, y: point.y + offset, z: point.z }, { x: 0, y: -1, z: 0 }), distance, true);
    assert.ok(hit, `Physical landscape has no support at ${point.x},${point.z}`);
    return { id: hit.collider.parent().userData, y: point.y + offset - hit.toi };
  };
  const worldRows = item => {
    const angle = item.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle), rows = [];
    for (let i = 0; i < item.terrain.points.length; i += item.terrain.columns) rows.push(item.terrain.points.slice(i, i + item.terrain.columns).map(([x, y, z]) => ({
      x: item.position[0] + x * item.size[0] * c + z * item.size[2] * s,
      y: item.position[1] + y * item.size[1], z: item.position[2] - x * item.size[0] * s + z * item.size[2] * c,
    })));
    return rows;
  };
  try {
    for (const p of course.centerline) assert.ok(p.y - witness.seaLevelM >= 4 && p.y - witness.seaLevelM <= 8,
      "Actual pavement stays in the low coastal band; inland peaks cannot redefine road elevation");
    for (const beach of witness.beaches) {
      const hit = hitAt(beach.point);
      assert.equal(hit.id, beach.objectId);
      assert.equal(object(map, hit.id).terrain.surface, "sand");
      assert.ok(Math.abs(hit.y - beach.point.y) < .005 && hit.y > witness.seaLevelM + .2 && hit.y < witness.seaLevelM + 2.5);
      assert.ok(beach.dryAreaM2 >= 500, "A colored strip cannot stand in for a substantial dry beach");
    }
    const coast = witness.shoreline.filter(p => p.x >= -224 && p.x <= 224);
    for (const p of coast) {
      const hit = hitAt(p);
      assert.match(hit.id, /^u4-coastal-(?:cliff|dune|seabed)-/);
      assert.ok(Math.abs(hit.y - witness.seaLevelM) < .005, "The physical shore reaches the visible sea datum");
      assert.equal(course.supportAt(p.x, p.z), null, "The shoreline cannot satisfy a pavement readiness contact");
    }
    for (const sector of course.sectors.slice(1)) {
      const seam = coast.find(p => Math.abs(p.x - sector.bounds[0]) < .001);
      assert.ok(seam, "The shoreline includes every regional boundary");
      const near = [];
      for (const dx of [-.04, -.001, .001, .04]) {
        const p = { ...seam, x: seam.x + dx }, hit = hitAt(p);
        const expected = authoredSurfaceHeight(terrain, p.x, p.z);
        assert.ok(Number.isFinite(expected), "The seam's physical terrain triangles cover both sides");
        assert.match(hit.id, /^u4-coastal-(?:cliff|dune|seabed)-/);
        assert.ok(Math.abs(hit.y - expected) < .005, "Collision follows the actual steep shoreline triangle on either side of the sector edge");
        if (Math.abs(dx) === .001) near.push(hit.y);
      }
      assert.ok(Math.abs(near[0] - near[1]) < .02, "The two shoreline sides meet without a vertical step at the regional seam");
    }
    for (const cliff of witness.cliffs.filter(cliff => cliff.top.x >= -224 && cliff.top.x <= 224)) {
      // Sample inside each face rather than exactly on separately normalized
      // shared vertices, where a zero-width ray is sensitive to f32 rounding.
      const samples = [[cliff.top, .01], [cliff.toe, -.01]].map(([p, dz]) => {
        const z = p.z + dz, y = authoredSurfaceHeight(terrain, p.x, z);
        assert.ok(Number.isFinite(y));
        const hit = hitAt({ x: p.x, y, z });
        assert.ok(Math.abs(hit.y - y) < .005);
        return hit;
      });
      const [top, toe] = samples;
      assert.ok(top.y - toe.y > 4.5, "The coastal cliff has a real drop in its collision surface");
    }
    for (const water of witness.wetland) {
      const hit = hitAt({ ...water.point, y: water.waterLevelM });
      assert.equal(hit.id, water.surfaceId, "The channel is supported by its physical marsh bed, not a solid water rectangle");
      assert.ok(Math.abs(hit.y - water.point.y) < .005);
      assert.ok(water.waterLevelM - hit.y >= .25 && water.waterLevelM - hit.y <= .8);
      assert.equal(course.supportAt(water.point.x, water.point.z), null, "Marsh water cannot substitute for road support");
    }
    for (const margin of witness.marshMargins) {
      const hit = hitAt(margin);
      assert.ok(["u4-coastal-marsh-field", "u4-coastal-land-bluffs"].includes(hit.id));
      assert.ok(Math.abs(hit.y - margin.y) < .005 && hit.y > 1.15, "Dry field margins remain above the shallow channel");
    }
    // Probe actual contact on both sides of the two field/embankment sector
    // seams. Shared descriptors alone cannot establish a continuous surface.
    for (const ids of [["u4-coastal-field-harbor", "u4-coastal-marsh-field", "u4-coastal-field-hillside"],
      ["u4-coastal-land-harbor", "u4-coastal-land-bluffs", "u4-coastal-land-hillside"]]) {
      for (let i = 1; i < ids.length; i++) {
        const a = worldRows(object(map, ids[i - 1])).at(-1), b = worldRows(object(map, ids[i]))[0];
        assert.equal(a.length, b.length);
        for (let j = 0; j < a.length; j++) assert.ok(Math.hypot(a[j].x - b[j].x, a[j].y - b[j].y, a[j].z - b[j].z) < .00002);
        for (let j = 1; j < a.length; j++) {
          const p = { x: a[j].x, y: (a[j - 1].y + a[j].y) / 2, z: (a[j - 1].z + a[j].z) / 2 };
          // The road overlays the land's broad middle strip; its stronger
          // four-wheel test above owns that contact instead of the grass.
          if (course.supportAt(p.x, p.z)) continue;
          for (const dx of [-.04, .04]) {
            const hit = hitAt({ ...p, x: p.x + dx });
            assert.ok([ids[i - 1], ids[i]].includes(hit.id));
            assert.ok(Math.abs(hit.y - p.y) < .1, "The terrain boundary stays supported through its local grade");
          }
        }
      }
    }
  } finally { world.free(); }
});
