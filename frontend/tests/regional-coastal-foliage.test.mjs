import assert from "node:assert/strict";
import test from "node:test";
import { createCoastalFoliageResources } from "../src/world/coastalFoliageResources.ts";
import { terrainPatch } from "../src/worldBuilder/document/terrainGrid.ts";
import { colliderBox } from "../src/worldBuilder/generation/excavation.ts";
import { landSurvey } from "../src/worldBuilder/generation/landSurvey.ts";
import { coastalFoliageOwners, coastalPavementClearance, COASTAL_FOLIAGE_LIMITS,
  isCoastalFoliageTree } from "../src/worldBuilder/generation/regionalCoastalFoliage.ts";
import { coastalHabitatForObject } from "../src/worldBuilder/generation/regionalCoastalHabitats.ts";

const flat = (id, x0, x1, z0, z1, y = 2, surface = "grass") => terrainPatch(id, id,
  [x0, x1].map(x => [[x, y, z0], [x, y, z1]]), "#80935f", "terrain-grid", surface);
const field = () => flat("u4-coastal-field-harbor", -350, -150, -90, -15);
const plants = owners => owners.flatMap(owner => owner.plants);

test("coastal foliage is deterministic, bounded, and owned only by actual resident habitat terrain", () => {
  const objects = [field(), flat("u4-coastal-inland-harbor", -350, -150, -185, -100, 18),
    flat("u4-coastal-dune-west", -230, -142, 40, 95, 1.4, "sand")];
  const before = structuredClone(objects), owned = coastalFoliageOwners(objects);
  assert.deepEqual(objects, before, "deriving visual instances does not edit the admitted source");
  assert.deepEqual(coastalFoliageOwners([...objects].reverse()), owned);
  assert.deepEqual(coastalFoliageOwners([...objects, structuredClone(objects[0])]), owned,
    "a shared terrain dependency contributes only one owner");
  assert.deepEqual(coastalFoliageOwners(objects.map(item => ({ ...item, locked: true }))), owned,
    "authoring locks do not turn natural ground into a pavement mask");
  assert.equal(owned.length, 3);
  assert.ok(plants(owned).length > 500);
  const treePlants = plants(owned).filter(plant => isCoastalFoliageTree(plant.species));
  assert.ok(treePlants.length > 15 && treePlants.length <= COASTAL_FOLIAGE_LIMITS.treesPerSector);
  assert.ok(plants(owned).length - treePlants.length <= COASTAL_FOLIAGE_LIMITS.lowPlantsPerSector);
  for (const owner of owned) {
    const source = objects.find(item => item.id === owner.ownerId), sample = landSurvey([source]);
    assert.equal(owner.sectorId, "u4-coastal-harbor");
    assert.ok(owner.plants.every(plant => Math.abs(plant.y - sample(plant.x, plant.z)) < 1e-8));
    assert.ok(owner.habitat === "inland" || owner.plants.every(plant => !isCoastalFoliageTree(plant.species)));
  }
  const removed = coastalFoliageOwners(objects.filter(item => item.id !== objects[0].id));
  assert.deepEqual(removed, owned.filter(owner => owner.ownerId !== objects[0].id),
    "unmounting a resident sector removes its owner without a global plant field");
  assert.deepEqual(coastalFoliageOwners([]), []);
  assert.deepEqual(coastalFoliageOwners([field()], { exclude: field().id }), []);
  const cliff = flat("u4-coastal-cliff-harbor", -350, -150, 100, 115, 2, "dirt");
  const unrelated = flat("another-world-marsh", -350, -150, 100, 115);
  assert.deepEqual(coastalFoliageOwners([cliff, unrelated]), []);
  const paved = field(); paved.terrain.surface = "firm";
  assert.equal(coastalHabitatForObject(paved), null);
  const trail = field(); trail.terrain.trail = true;
  assert.equal(coastalHabitatForObject(trail), null);
  const coarse = coastalFoliageOwners(objects, { lowDetail: true });
  assert.ok(plants(coarse).length < plants(owned).length / 2);
  const originalIds = new Set(plants(owned).map(plant => plant.id));
  assert.ok(plants(coarse).every(plant => originalIds.has(plant.id)), "lower detail retains the same roots");
});

test("road, rest-stop, edited solid and rail footprints clear the whole crown plus sightline margin", () => {
  const owner = field(), original = plants(coastalFoliageOwners([owner]));
  const site = original[12];
  const road = flat("new-coastal-road", -340, -160, -54, -45, 2.1, "firm");
  road.terrain.traffic = "two-way";
  const rest = flat("u4-coastal-rest-stop", -210, -170, -85, -55, 2.1, "firm");
  rest.terrain.traffic = "apron";
  const building = colliderBox("new-building", "building", [site.x, 2, site.z], [12, 10, 9], "#999999", 31);
  const rail = colliderBox("new-rail", "barrier", [-290, 2, -35], [1.2, 1.2, 42], "#999999", 20);
  const next = plants(coastalFoliageOwners([owner, road, rest, building, rail]));
  assert.ok(next.length > 100);
  assert.ok(!next.some(plant => plant.id === site.id));
  const pavement = landSurvey([road, rest]);
  for (const plant of next) {
    const clearance = coastalPavementClearance(plant);
    assert.equal(pavement.footprint(plant.x, plant.z, clearance * 2, clearance * 2, 0), undefined);
    for (const item of [building, rail]) {
      const a = item.yaw * Math.PI / 180, dx = plant.x - item.position[0], dz = plant.z - item.position[2];
      assert.ok(Math.abs(Math.cos(a) * dx - Math.sin(a) * dz) >= item.size[0] / 2 + plant.radiusM + .6 ||
        Math.abs(Math.sin(a) * dx + Math.cos(a) * dz) >= item.size[2] / 2 + plant.radiusM + .6);
    }
  }
});

test("ocean overlap keeps dry shores while shallow marsh reeds follow the real water and soil levels", () => {
  const owner = field(), ocean = colliderBox("u4-coastal-water-harbor", "coastal-water-visual",
    [-250, -2, -55], [250, 2, 160], "#39788b", 0, false);
  assert.deepEqual(coastalFoliageOwners([owner, ocean]), coastalFoliageOwners([owner]));
  const flood = structuredClone(ocean); flood.position[1] = 2;
  assert.equal(plants(coastalFoliageOwners([owner, flood])).length, 0);
  const marsh = terrainPatch("u4-coastal-marsh-field", "Marsh", [-120, 120].map(x =>
    [[x, 1.7, 10], [x, .55, 32], [x, .55, 56], [x, 1.7, 78]]), "#7c935c", "terrain-grid", "grass");
  const channel = colliderBox("u4-coastal-marsh-water-field", "coastal-water-visual", [0, -.85, 44], [240, 2, 32], "#466e66", 0, false);
  const growth = plants(coastalFoliageOwners([marsh, channel]));
  assert.ok(growth.length > 300);
  assert.ok(growth.some(plant => plant.species === "marsh-reed" && plant.y < 1.15));
  assert.ok(growth.some(plant => plant.species === "meadow-grass"));
  assert.ok(growth.every(plant => !isCoastalFoliageTree(plant.species)));
  for (const plant of growth.filter(plant => Math.abs(plant.z - 44) < 16)) {
    assert.ok(plant.y >= 1.15 + (plant.species === "marsh-reed" ? -.65 : .12) - 1e-8);
  }
});

test("terrain translation and rotation move its deterministic roots and update the geometry identity", () => {
  const original = field(), before = coastalFoliageOwners([original])[0], afterSource = structuredClone(original);
  afterSource.position[0] += 14; afterSource.position[1] += 5; afterSource.position[2] += 9;
  afterSource.yaw = 28;
  const after = coastalFoliageOwners([afterSource])[0], c = Math.cos(28 * Math.PI / 180), s = Math.sin(28 * Math.PI / 180);
  assert.notEqual(after.geometryKey, before.geometryKey);
  const byId = new Map(after.plants.map(plant => [plant.id, plant]));
  assert.ok(byId.size > before.plants.length * .95);
  for (const plant of before.plants.filter(plant => byId.has(plant.id))) {
    const moved = byId.get(plant.id), x = plant.x - original.position[0], z = plant.z - original.position[2];
    assert.ok(Math.abs(moved.x - (afterSource.position[0] + c * x + s * z)) < 1e-7);
    assert.ok(Math.abs(moved.z - (afterSource.position[2] - s * x + c * z)) < 1e-7);
    assert.ok(Math.abs(moved.y - plant.y - 5) < 1e-7);
  }
});

test("the sealed pilot grows both coves and the marsh only from its verified resident payload records", async () => {
  const { buildCoastalRouteDocument } = await import("../src/worldBuilder/generation/regionalCoastalRouteDocument.ts");
  const { verifyRegionalPayload } = await import("../src/world/regionalPayload.ts");
  const { map, payloads } = await buildCoastalRouteDocument();
  const all = coastalFoliageOwners(map.authored_layout.objects);
  assert.equal(all.length, 14);
  for (const id of ["u4-coastal-dune-west", "u4-coastal-dune-east"])
    assert.ok(all.find(owner => owner.ownerId === id).plants.length >= 160, "dry cove plants survive the owner's submerged seabed");
  assert.ok(all.find(owner => owner.ownerId === "u4-coastal-marsh-field").plants.length >= 500);
  const pavement = landSurvey(map.authored_layout.objects.filter(item => item.terrain?.surface === "firm"));
  for (const plant of plants(all)) {
    const margin = coastalPavementClearance(plant);
    assert.equal(pavement.footprint(plant.x, plant.z, margin * 2, margin * 2, 0), undefined);
  }
  for (const [index, sector] of map.regional_manifest.sectors.entries()) {
    const resident = await verifyRegionalPayload(map, sector, payloads[index].bytes.buffer);
    const ids = new Set(resident.map(item => item.id)), owned = coastalFoliageOwners(resident);
    assert.ok(owned.length > 0 && owned.every(owner => ids.has(owner.ownerId)));
    for (const ownerSector of new Set(owned.map(owner => owner.sectorId))) {
      const local = plants(owned.filter(owner => owner.sectorId === ownerSector));
      const trees = local.filter(plant => isCoastalFoliageTree(plant.species)).length;
      assert.ok(trees <= COASTAL_FOLIAGE_LIMITS.treesPerSector);
      assert.ok(local.length - trees <= COASTAL_FOLIAGE_LIMITS.lowPlantsPerSector);
    }
    assert.deepEqual(coastalFoliageOwners(resident.filter(item => !coastalHabitatForObject(item))), [],
      "retaining roads, water and structures cannot resurrect an unmounted habitat");
  }
});

test("the fallback palette reports real geometry costs and releases every shared resource", () => {
  for (const coarse of [false, true]) {
    const resources = createCoastalFoliageResources(coarse), unique = [...new Set(Object.values(resources.geometries))];
    assert.equal(unique.length, 5);
    assert.equal(resources.geometryCount, unique.length);
    assert.ok(resources.geometryBytes > 0 && resources.geometryBytes < 600_000);
    let disposed = 0;
    for (const resource of [...unique, resources.material, resources.depth]) resource.addEventListener("dispose", () => disposed++);
    for (const [species, geometry] of Object.entries(resources.geometries)) {
      assert.equal(resources.triangles[species], geometry.index.count / 3);
      assert.ok(resources.triangles[species] < 2200);
      assert.equal(geometry.attributes.position.count, geometry.attributes.color.count);
      assert.ok(Array.from(geometry.attributes.position.array).every(Number.isFinite));
    }
    assert.equal(resources.material.transparent, false);
    assert.equal(resources.material.map, null, "fallback requires no asynchronous asset or texture fetch");
    const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>" };
    resources.material.onBeforeCompile(shader, null);
    assert.equal(shader.uniforms.coastalFoliageMotion.value, resources.motion);
    assert.match(shader.vertexShader, /rootHeight/);
    resources.dispose();
    assert.equal(disposed, 7);
  }
});
