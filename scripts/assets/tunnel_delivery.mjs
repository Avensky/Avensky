// Offline metadata only. Local structure blobs are installed separately.
// Account for a route's complete set of potential near-detail requests,
// independent of camera range, culling and the per-frame promotion limit.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import models from "../../frontend/scripts/staging-world-models.json" with {type:"json"};
import { modelAsset } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { linedTunnel, tunnelProxyColliders } from "../../frontend/src/worldBuilder/models/tunnelProxy.ts";
import { auditAuthored, savedLayouts } from "./authored_tunnels.mjs";
import { indexInventory } from "./environment_cost.mjs";

export function summarizeTunnels(rows) {
  const members = new Map(), unique = new Map();
  let proxyTriangles = 0, collisionTriangles = 0;
  for (const row of rows) {
    const { asset, sha256, size } = row;
    if (!members.has(asset)) members.set(asset, []);
    members.get(asset).push(row);
    unique.set(sha256, size);
    proxyTriangles += row.proxyTriangles;
    collisionTriangles += row.collisionTriangles;
  }
  const missingSizes = [...members].filter(([, uses]) => uses[0].size == null).map(([id]) => id);
  const declaredBytes = missingSizes.length ? null : [...unique.values()].reduce((n, size) => n + size, 0);
  if (declaredBytes !== null && !Number.isSafeInteger(declaredBytes)) throw Error("Tunnel byte total out of range");
  // A failed member affects every consumer of that local Blob. Identical
  // content under a different key need not share its delivery failure.
  const failures = [...members].map(([asset, requests]) => {
    // TransportVisual requests the blob but keeps the structural proxy
    // whenever a layer is hidden. Losing the blob cannot affect those draws.
    const uses = requests.filter(r => !r.proxyOnly);
    return {
      asset, affected: uses.map(r => [r.map, r.id]),
      proxyTriangles: uses.reduce((n, r) => n + r.proxyTriangles, 0),
      collisionTriangles: uses.reduce((n, r) => n + r.collisionTriangles, 0),
    };
  });
  return { placements: rows.length, proxyOnly: rows.filter(r => r.proxyOnly).length, members: members.size, distinctFiles: unique.size,
    declaredBytes, missingSizes, proxyTriangles, collisionTriangles, failures };
}

export function tunnelDelivery(maps = savedLayouts(), inventory = models) {
  const { placements, issues } = auditAuthored(maps);
  if (issues.length) throw Error("Resolve authored tunnel and collision issues before budgeting");
  const { byURL } = indexInventory(inventory);
  const routes = new Map(), rows = [], seen = new Set();
  for (const map of maps) {
    if (seen.has(map.map_id)) throw Error("Duplicate layout " + map.map_id);
    seen.add(map.map_id);
    const objects = new Map(map.authored_layout.objects.map(o => [o.id, o]));
    if (objects.size !== map.authored_layout.objects.length) throw Error("Duplicate placement in " + map.map_id);
    for (const p of placements.filter(p => p.map === map.map_id)) {
      const { model } = objects.get(p.id);
      const asset = modelAsset(model.asset);
      const lod = asset.lods[0];
      if (p.piece !== "prefab-" + asset.id || lod.lod !== 0 || lod.url !== "local:" + asset.id)
        throw Error("Unexpected tunnel binding for " + p.piece);
      const entry = byURL.get(lod.url);
      if (entry && entry.sha256 !== lod.sha256) throw Error("Stale inventory for " + asset.id);
      const surfaces = linedTunnel(asset.id) ? tunnelProxyColliders(asset) : asset.colliders;
      const proxyTriangles = surfaces.reduce((n, s) => n + (model.visible[s.role] ? s.indices.length : 0), 0);
      if (p.paths && !proxyTriangles) throw Error("Empty structural fallback for " + asset.id);
      const row = { map: p.map, id: p.id, asset: asset.id, sha256: lod.sha256,
        size: entry?.size, proxyOnly: !Object.values(model.visible).every(Boolean),
        proxyTriangles, collisionTriangles: p.triangles };
      rows.push(row);
      if (!routes.has(p.map)) routes.set(p.map, []);
      routes.get(p.map).push(row);
    }
  }
  return { combined: summarizeTunnels(rows),
    routes: Object.fromEntries([...routes].map(([id, uses]) => [id, summarizeTunnels(uses)])) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--inventory" || !args[1].endsWith(".json")))
    throw Error("Usage: node scripts/assets/tunnel_delivery.mjs [--inventory metadata.json]");
  const inventory = args.length ? JSON.parse(readFileSync(args[1], "utf8")) : models;
  if (!Array.isArray(inventory)) throw Error("Expected an array of inventory records");
  const report = tunnelDelivery(savedLayouts(), inventory);
  console.log(JSON.stringify(report, null, 2));
  if (args.length && report.combined.missingSizes.length) process.exitCode = 1;
}
