// Source-only preparation for the Horton shop block. Reads committed JSON only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const hash = data => createHash("sha256").update(data).digest("hex");
const root = fileURLToPath(new URL("../../", import.meta.url));
const mapPath = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const catalogPath = "avenlab-server/src/assets/models/tricity-buildings.json";
const registryPath = "avenlab-server/src/assets/models/regional-model-dependencies.json";

// Catalog bounds are relative to the placement anchor. Include the enabled
// collision vertices because a measured proxy can extend beyond visible art.
function placementBounds(o, asset) {
  const lo = [Infinity, Infinity, Infinity], hi = lo.map(() => -Infinity);
  const scale = o.size.map((v, i) => v / asset.size[i]);
  assert.ok(scale.every(v => Number.isFinite(v) && v > 0), "invalid placement scale");
  const angle = o.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  let enabledColliderTriangles = 0;
  function include(point) {
    const [x, y, z] = point.map((v, i) => v * scale[i]);
    const world = [c*x+s*z, y, -s*x+c*z].map((v, i) => v + o.position[i]);
    assert.ok(world.every(Number.isFinite), "invalid catalog bounds or transform");
    world.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
  }
  const {min, max} = asset.bounds;
  for (const x of [min[0],max[0]]) for (const y of [min[1],max[1]])
    for (const z of [min[2],max[2]]) include([x,y,z]);
  if (o.solid) for (const mesh of asset.colliders) {
    if (o.model.visible[mesh.role] && o.model.collision[mesh.role]) {
      mesh.vertices.forEach(include);
      enabledColliderTriangles += mesh.indices.length;
    }
  }
  return {bounds:{min:lo, max:hi}, enabledColliderTriangles};
}

export function inventory(shops, assets, registry) {
  const resources = new Map(), ids = new Set();
  const placements = shops.map(o => {
    assert.ok(!ids.has(o.id), "duplicate placement: " + o.id);
    ids.add(o.id);
    assert.equal(o.parts.length, 0, "review additional authored parts: " + o.id);
    const a = assets.find(row => row.id === o.model.asset);
    const lod = a?.lods.find(row => row.lod === 0);
    assert.ok(lod && /^[0-9a-f]{64}$/.test(lod.sha256) && lod.sha256 === o.model.source_sha256,
      "placement and catalog LOD0 revision differ: " + o.id);
    if (!resources.has(a.id)) {
      const collisionDefinitionSha256 = hash(JSON.stringify(a.colliders));
      resources.set(a.id, {
        asset:a.id, lod:0, visualSha256:lod.sha256, collisionDefinitionSha256,
        revisionPairSha256:hash(JSON.stringify(["avensky-model-collision-pair-v1", a.id, 0, lod.sha256, collisionDefinitionSha256])),
        // Presence in this finite registry is only a prerequisite for U4 admission.
        listedInU4Registry:registry.some(r => r.kind === "model" && r.asset === a.id && r.lod === 0 &&
          r.url === lod.url && r.sha256 === lod.sha256), placements:0, placementIds:[],
      });
    }
    resources.get(a.id).placements++;
    resources.get(a.id).placementIds.push(o.id);
    const {bounds, enabledColliderTriangles} = placementBounds(o, a);
    const cell = p => [Math.floor(p[0]/512), Math.floor(p[2]/512)];
    return { id:o.id, asset:a.id, visible:o.model.visible, collision:o.model.collision, solid:o.solid,
      bounds, enabledColliderTriangles, minCell:cell(bounds.min), maxCell:cell(bounds.max) };
  });
  return {placements, resources:[...resources.values()],
    uniqueVisualDigests:new Set([...resources.values()].map(r => r.visualSha256)).size};
}

// Project the union of requested sectors without expanding a placement's whole
// envelope. Two readers can reference the same storefront or model definition.
export function selectHortonCells(report, cells) {
  const distinct = new Map();
  for (const cell of cells) {
    assert.ok(Array.isArray(cell) && cell.length === 2 && cell.every(Number.isSafeInteger),
      "invalid Horton sector cell");
    distinct.set(cell.join(","), cell);
  }
  const selectedIds = new Set();
  const readerCells = [...distinct.values()].sort((a,b) => a[0]-b[0] || a[1]-b[1]).map(cell => {
    const placementIds = report.placements.filter(({minCell, maxCell}) =>
      cell.every((coordinate, axis) => coordinate >= minCell[axis] && coordinate <= maxCell[axis])
    ).map(placement => placement.id);
    for (const id of placementIds) selectedIds.add(id);
    return {cell, placementIds};
  });
  const placements = report.placements.filter(placement => selectedIds.has(placement.id));
  const resources = report.resources.flatMap(resource => {
    const placementIds = resource.placementIds.filter(id => selectedIds.has(id));
    return placementIds.length ? [{...resource, placementIds, placements:placementIds.length}] : [];
  });
  return {...report, cellSizeM:512, readerCells, placements, resources,
    enabledColliderTriangles:placements.reduce((total, p) => total + p.enabledColliderTriangles, 0),
    uniqueVisualDigests:new Set(resources.map(resource => resource.visualSha256)).size};
}

export function hortonInventory(revision) {
  assert.match(revision, /^[0-9a-f]{40}$/);
  const read = path => execFileSync("git", ["show", revision+":"+path], {cwd:root, maxBuffer:32*1024*1024});
  const map = read(mapPath), catalog = read(catalogPath), registry = read(registryPath);
  const world = JSON.parse(map);
  assert.equal(world.map_id, "binational_practice");
  const shops = world.authored_layout.objects.filter(o => /^bin-horton-shop-\d+$/.test(o.id));
  assert.ok(shops.length, "Horton shop fixture missing");
  return {evidence:"offline authored model metadata", revision, world:world.map_id, worldSha256:hash(map),
    catalogSha256:hash(catalog), registrySha256:hash(registry),
    ...inventory(shops, JSON.parse(catalog).assets, JSON.parse(registry))};
}
if (import.meta.main) {
  const [revision, option, ...coordinates] = process.argv.slice(2);
  assert.ok(option === undefined || option === "--cells",
    "Usage: horton_model_inventory.mjs <commit> [--cells [x,z ...]]");
  const report = hortonInventory(revision);
  const cells = coordinates.map(coordinate => {
    assert.match(coordinate, /^-?\d+,-?\d+$/, "invalid Horton sector cell");
    return coordinate.split(",").map(Number);
  });
  console.log(JSON.stringify(option ? selectHortonCells(report, cells) : report, null, 2));
}
