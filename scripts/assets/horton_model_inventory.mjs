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
  function include(point) {
    const [x, y, z] = point.map((v, i) => v * scale[i]);
    const world = [c*x+s*z, y, -s*x+c*z].map((v, i) => v + o.position[i]);
    assert.ok(world.every(Number.isFinite), "invalid catalog bounds or transform");
    world.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
  }
  const {min, max} = asset.bounds;
  for (const x of [min[0],max[0]]) for (const y of [min[1],max[1]])
    for (const z of [min[2],max[2]]) include([x,y,z]);
  if (o.solid) for (const mesh of asset.colliders)
    if (o.model.visible[mesh.role] && o.model.collision[mesh.role]) mesh.vertices.forEach(include);
  return {min:lo, max:hi};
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
    const bounds = placementBounds(o, a);
    const cell = p => [Math.floor(p[0]/512), Math.floor(p[2]/512)];
    return { id:o.id, asset:a.id, visible:o.model.visible, collision:o.model.collision, solid:o.solid,
      bounds, minCell:cell(bounds.min), maxCell:cell(bounds.max) };
  });
  return {placements, resources:[...resources.values()],
    uniqueVisualDigests:new Set([...resources.values()].map(r => r.visualSha256)).size};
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
if (import.meta.main) console.log(JSON.stringify(hortonInventory(process.argv[2]), null, 2));
