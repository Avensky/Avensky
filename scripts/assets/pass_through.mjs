import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { modelSolid, transportAssets } from "../../frontend/src/worldBuilder/models/modelCatalog.ts";
import { measuredPiece } from "../../frontend/src/worldBuilder/generation/transport.ts";
import { stagingSceneryPieces } from "../../frontend/src/worldBuilder/props/stagingScenery.ts";
import scenery from "../../frontend/src/worldBuilder/props/stagingScenery.json" with { type: "json" };
import lake from "../../avenlab-server/src/assets/blocks/lake_aster_colliders.json" with { type: "json" };
import city from "../../avenlab-server/src/assets/blocks/american_three_cities_colliders.json" with { type: "json" };

// Count enabled primitives only. Support at specific lane points is checked by tunnelCost.
export function tunnelCoverage(asset, object) {
  if (object.model?.asset !== asset.id) throw Error("Mismatched tunnel model " + object.id);
  const disabled = new Set(), roles = new Set();
  let triangles = 0, floor = 0;
  for (const { role, indices } of asset.colliders) {
    if (!indices.length) continue;
    if (!object.solid) disabled.add("object-disabled");
    else if (!modelSolid(role, object.model)) {
      disabled.add(role + (object.model.visible[role] ? "-disabled" : "-hidden"));
    } else {
      roles.add(role);
      triangles += indices.length;
      if (role === "floor") floor += indices.length;
    }
  }
  if (!triangles && !disabled.size) disabled.add("no-triangles");
  return { triangles, floor, roles: [...roles], disabled: [...disabled], missingFloor: !!asset.paths?.length && !floor };
}

export function propCoverage(object) {
  const parts = object.parts.filter(part => part.solid !== false).length;
  const disabled = [];
  if (!object.solid) disabled.push("object-disabled");
  if (!object.parts.length) disabled.push("no-parts");
  else if (!parts) disabled.push("parts-disabled");
  return { parts: object.solid ? parts : 0, disabled };
}

export function auditPassThrough(maps = [lake, city]) {
  const defaults = new Map(), catalog = [], placements = [], issues = [];
  for (const asset of transportAssets.filter(a => a.category === "tunnels")) {
    const object = measuredPiece(asset.id, asset.id, [0, 0, 0]);
    const coverage = tunnelCoverage(asset, object);
    defaults.set(object.piece, { asset, coverage });
    if (!coverage.triangles) catalog.push({ piece: object.piece, label: asset.label,
      explicitlyDisabled: asset.solid === false, ...coverage });
    if (coverage.missingFloor || (!coverage.triangles && asset.solid !== false))
      issues.push({ piece: object.piece, ...coverage });
  }
  const pieces = new Map(stagingSceneryPieces.map(p => [p.id, p]));
  for (const source of scenery.filter(s => s.kind === "prop")) {
    const piece = pieces.get(source.id);
    const coverage = propCoverage(piece);
    defaults.set(piece.id, { coverage });
    if (!coverage.parts) catalog.push({ piece: piece.id, label: piece.label,
      sourceParts: source.parts.length, ...coverage });
  }
  for (const map of maps) {
    for (const object of map.authored_layout.objects) {
      const entry = defaults.get(object.piece);
      if (!entry) continue;
      const { asset, coverage } = entry;
      const actual = asset ? tunnelCoverage(asset, object) : propCoverage(object);
      const solid = !!(actual.triangles ?? actual.parts);
      const changed = solid !== !!(coverage.triangles ?? coverage.parts);
      const row = { map: map.map_id, id: object.id, piece: object.piece, changed, ...actual };
      if (asset) row.lostRoles = coverage.roles.filter(role => !actual.roles.includes(role));
      if (!solid || changed || actual.disabled.length || actual.missingFloor) placements.push(row);
      if (changed || actual.missingFloor || row.lostRoles?.length) issues.push(row);
    }
  }
  return { catalog, placements, issues };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = auditPassThrough();
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 1;
}
