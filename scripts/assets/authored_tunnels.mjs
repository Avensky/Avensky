/** Offline review of saved placement masks and the measured summitSpine joints. */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { roadSocket } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { transportAssets, validateModel } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { auditPassThrough, tunnelCoverage } from "./pass_through.mjs";

const blocks = fileURLToPath(new URL("../../avenlab-server/src/assets/blocks/", import.meta.url));
const tunnels = new Map(transportAssets.filter(a => a.category === "tunnels").map(a => ["prefab-" + a.id, a]));
const routes = new Set(["alpine_circuit", "regional_drive", "summit_crossing"]);
// Match the measured socket precision in world-transport.test.mjs.
const toleranceM = .0001;

export function savedLayouts() {
  const maps = [];
  for (const file of readdirSync(blocks).filter(f => f.endsWith("_colliders.json")).sort()) {
    const source = JSON.parse(readFileSync(resolve(blocks, file), "utf8"));
    if (!source.authored_layout) continue;
    if (!source.map_id || !Array.isArray(source.authored_layout.objects)) throw Error("Invalid layout in " + file);
    maps.push(source);
  }
  for (const id of routes) {
    if (maps.filter(m => m.map_id === id).length !== 1) throw Error("Expected one layout for " + id);
  }
  return maps;
}

// The ascent is installed backwards. Orient both transverse edges along the
// drive direction before pairing their corners. Deck zero carries the spine.
function edge(item, exit) {
  const reversed = item.id === "ascent";
  validateModel(item.model);
  if (item.piece !== "prefab-" + item.model.asset) throw Error("Mismatched prefab");
  const { point, yaw, width } = roadSocket(item, exit !== reversed, 0);
  const a = (yaw + (reversed ? 180 : 0)) * Math.PI / 180;
  return [-width / 2, width / 2].map(x =>
    [point[0] + x * Math.cos(a), point[1], point[2] - x * Math.sin(a)]);
}

export function spineJoints(map) {
  const ids = ["viaduct", "descent", "bore", "evacuation", "ascent"];
  if (map.map_id === "summit_crossing") ids.push("city-crossing");
  const items = new Map();
  for (const item of map.authored_layout.objects) {
    if (!ids.includes(item.id)) continue;
    if (items.has(item.id)) throw Error("Duplicate spine member " + item.id);
    items.set(item.id, item);
  }
  return ids.slice(1).map((to, i) => {
    const from = ids[i], joint = { map: map.map_id, from, to };
    try {
      for (const id of [from, to]) if (!items.has(id)) throw Error("Missing " + id);
      const a = edge(items.get(from), true), b = edge(items.get(to), false);
      const gapM = Math.max(...a.map((p, j) => Math.hypot(...p.map((v, k) => v - b[j][k]))));
      if (!Number.isFinite(gapM)) throw Error("Invalid socket coordinates");
      return { ...joint, gapM, ...(gapM > toleranceM ? { error: "Socket edges disagree" } : {}) };
    } catch (error) {
      return { ...joint, error: error.message };
    }
  });
}

export function auditAuthored(maps = savedLayouts()) {
  const placements = [], joints = [], issues = [], validated = [];
  for (const map of maps) {
    // Only compare placements with the matching collision revision. Keep
    // scanning other pieces even if one saved model has an invalid mask.
    const objects = map.authored_layout.objects.filter(item => {
      const asset = tunnels.get(item.piece);
      if (!asset && !tunnels.has("prefab-" + item.model?.asset)) return true;
      const row = { map: map.map_id, id: item.id, piece: item.piece };
      try {
        if (!asset) throw Error("Mismatched tunnel piece");
        validateModel(item.model);
        placements.push({ ...row, paths: asset.paths?.length ?? 0, ...tunnelCoverage(asset, item) });
        return true;
      } catch (error) {
        issues.push({ ...row, error: error.message });
        return false;
      }
    });
    validated.push({ map_id: map.map_id, authored_layout: { objects } });
    if (routes.has(map.map_id)) joints.push(...spineJoints(map));
  }
  const overrides = auditPassThrough(validated);
  issues.push(...overrides.issues, ...joints.filter(j => j.error));
  return { layouts: maps.length, placements, joints, toleranceM, exceptions: overrides.placements, issues };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = auditAuthored();
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 1;
}
