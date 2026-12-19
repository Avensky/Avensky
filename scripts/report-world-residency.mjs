/**
 * Offline source-budget audit for the single regional world. This measures the
 * existing sector export and proposed reader unions; it never loads/unloads
 * Rapier bodies, changes admission limits, or establishes gameplay acceptance.
 *
 * node scripts/report-world-residency.mjs
 * node scripts/report-world-residency.mjs --viewer driver,1138,828,1
 * --map PATH, --cell METRES and repeated --viewer ID,X,Z,RADIUS_CELLS are optional.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { partitionWorldObjects, verifySectorPackage } from "./prepare-unified-world-sectors.mjs";
import { layoutShapeCount, parseLayout, MAX_LAYOUT_OBJECTS, MAX_LAYOUT_PARTS, MAX_LAYOUT_BYTES }
  from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import { railCountsByOwner } from "../frontend/src/worldBuilder/fences/railRuns.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const installedSource = "avenlab-server/src/assets/blocks/binational_practice_colliders.json";
const sha256 = value => createHash("sha256").update(value).digest("hex");
const cellKey = (x, z) => `s_${x}_${z}`;
const finite = value => typeof value === "number" && Number.isFinite(value);

function defaultViewers(document) {
  const viewers = [], spawn = document.team_spawns?.red?.[0];
  if (spawn && Array.isArray(spawn.chunk) && Array.isArray(spawn.local)
      && Array.isArray(document.cell) && document.cell.length === 2) {
    const x = spawn.chunk[0] * document.cell[0] + spawn.local[0];
    const z = spawn.chunk[1] * document.cell[1] + spawn.local[1];
    if (finite(x) && finite(z)) viewers.push({ id: "installed-red-spawn", x, z, radius: 0 });
  }
  const mall = document.authored_layout.objects.find(o => o.id === "south-bay-plaza-bonita-mall");
  if (mall) viewers.push({ id: "plaza-bonita-anchor", x: mall.position[0], z: mall.position[2], radius: 0 });
  if (!viewers.length && document.authored_layout.objects.length) {
    const object = document.authored_layout.objects[0];
    viewers.push({ id: "first-authored-object", x: object.position[0], z: object.position[2], radius: 0 });
  }
  return viewers;
}

/** Source-only measurements. Per-object validation deliberately does not apply
 * the whole-layout count ceiling, allowing an oversized candidate to be
 * diagnosed without accepting it. Cross-object IDs and export ownership are
 * checked separately. Groups, navigation, native support and admission are not
 * certified by this audit. The existing runtime validators remain unchanged. */
export function auditWorldResidency(sourceText, { cell = 512, viewers } = {}) {
  if (typeof sourceText !== "string") throw Error("Expected exact source JSON text");
  const document = JSON.parse(sourceText), layout = document?.authored_layout;
  if (document?.schema_version !== 2 || !layout || layout.map_id !== document.map_id
      || layout.base !== "replace" || layout.repeat !== false
      || !Array.isArray(layout.objects) || !layout.objects.length) {
    throw Error("Expected a nonempty standalone, non-repeating authored world");
  }
  const objects = layout.objects;
  const header = { format: layout.format, version: layout.version, map_id: layout.map_id,
    title: layout.title, base: "replace", ground: false, repeat: false };
  for (const object of objects) parseLayout({ ...header, objects: [object] });
  const packageData = partitionWorldObjects(objects, { mapId: document.map_id, cell });
  verifySectorPackage(objects, packageData);
  // Attribute generated rail panels using the complete source context. Calling
  // railCount independently on each subset could regenerate legacy panels that
  // are suppressed by an explicitly authored neighboring rail in the full map.
  // Count only: materializing railObjects would apply its current 4,096-panel
  // admission cap before an oversized source could be diagnosed.
  const perObjectUnits = new Map(objects.map(o => [o.id, layoutShapeCount([o], 0)]));
  let fittedRails = 0;
  for (const [owner, count] of railCountsByOwner(objects)) {
    if (!perObjectUnits.has(owner)) throw Error("Generated rail has no source owner");
    perObjectUnits.set(owner, perObjectUnits.get(owner) + count);
    fittedRails += count;
  }
  const budgetUnits = layoutShapeCount(objects);
  if ([...perObjectUnits.values()].reduce((a, b) => a + b, 0) !== budgetUnits)
    throw Error("Authored budget attribution differs from the existing validator");
  if (!Number.isSafeInteger(budgetUnits) || budgetUnits < 0)
    throw Error("Invalid authored budget measurement");

  const owners = new Map(packageData.sectors.map(s => [s.id, s]));
  const coverage = new Map(packageData.coverage.map(c => [c.id, c.load_sectors]));
  const order = new Map(objects.map((o, i) => [o.id, i]));
  function metrics(ownerIds) {
    const uniqueOwners = [...new Set(ownerIds)].sort();
    const selected = uniqueOwners.flatMap(id => {
      const sector = owners.get(id);
      if (!sector) throw Error("Unknown sector owner: " + id);
      return sector.objects;
    }).sort((a, b) => order.get(a.id) - order.get(b.id));
    if (new Set(selected.map(o => o.id)).size !== selected.length)
      throw Error("Duplicate object in active owner union");
    const resourceKeys = new Set();
    let placements = 0;
    for (const object of selected) {
      for (const kind of ["model", "road"]) {
        const reference = object[kind];
        if (!reference) continue;
        placements++;
        resourceKeys.add(`${kind}/${reference.asset}/${reference.source_sha256}`);
      }
    }
    return {
      owner_sectors: uniqueOwners,
      object_ids: selected.map(o => o.id),
      authored_objects: selected.length,
      authored_budget_units: selected.reduce((n, o) => n + perObjectUnits.get(o.id), 0),
      serialized_objects_bytes: Buffer.byteLength(JSON.stringify(selected)),
      model_and_road_placements: placements,
      unique_model_and_road_revision_refs: resourceKeys.size,
    };
  }
  function window(viewer) {
    if (!viewer || typeof viewer.id !== "string" || !/^[\w-]{1,96}$/.test(viewer.id)
        || !finite(viewer.x) || !finite(viewer.z)
        || !Number.isSafeInteger(viewer.radius) || viewer.radius < 0 || viewer.radius > 16)
      throw Error("Invalid viewer; require ID, finite X/Z and radius 0–16 cells");
    const x = Math.floor(viewer.x / cell), z = Math.floor(viewer.z / cell);
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z)
        || !coverage.has(cellKey(x, z))) throw Error("Viewer center has no sector coverage");
    const requested = [], missing = [], required = new Set();
    for (let a = x - viewer.radius; a <= x + viewer.radius; a++) {
      for (let b = z - viewer.radius; b <= z + viewer.radius; b++) {
        const key = cellKey(a, b), references = coverage.get(key);
        requested.push(key);
        if (!references) missing.push(key);
        else for (const id of references) required.add(id);
      }
    }
    return { id: viewer.id, position_xz: [viewer.x, viewer.z], center_cell: [x, z],
      radius_cells: viewer.radius, requested_cells: requested, uncovered_cells: missing,
      ...metrics(required) };
  }
  viewers ??= defaultViewers(document);
  if (!Array.isArray(viewers) || !viewers.length || viewers.length > 64
      || new Set(viewers.map(v => v?.id)).size !== viewers.length)
    throw Error("Require 1–64 distinct viewers");
  const windows = viewers.map(window);
  const union = metrics(windows.flatMap(w => w.owner_sectors));
  const sectorBudgets = packageData.sectors.map(s => {
    const { object_ids, owner_sectors, ...values } = metrics([s.id]);
    return { id: s.id, home_cell: [s.x, s.z], ...values };
  });
  const coverageBudgets = packageData.coverage.map(c => ({ cell: c.id, ...metrics(c.load_sectors) }));
  const peak = key => {
    const found = coverageBudgets.reduce((a, b) => a[key] >= b[key] ? a : b);
    return { cell: found.cell, value: found[key], owner_sectors: found.owner_sectors };
  };
  const terrainFaces = objects.reduce((n, o) => n + (o.terrain
    ? 2 * (o.terrain.columns - 1) * (o.terrain.points.length / o.terrain.columns - 1) : 0), 0);
  const explicitParts = objects.reduce((n, o) => n + o.parts.length, 0);
  const layoutBytes = Buffer.byteLength(JSON.stringify(layout));
  return {
    format: "avensky-world-residency-audit-v1",
    evidence: "offline-budget-analysis",
    runtime_ready: false,
    source: { map_id: document.map_id, sha256: sha256(sourceText),
      source_bytes: Buffer.byteLength(sourceText), serialized_layout_bytes: layoutBytes },
    semantics: {
      authored_budget_units: "Existing layoutShapeCount complexity units; terrain faces, explicit parts, catalog entries and derived fixtures. These are not live Rapier collider counts.",
      selection: "Existing exporter home-sector ownership plus horizontal nominal-size footprint coverage; every selected owner is loaded whole. Radius is an audit input, not a measured performance recommendation.",
      catalog: "Public checkout metadata only; private collision hydration is unmeasured.",
      resource_refs: "Distinct model/road revision references, not measured GPU allocations, mesh instances or resident bytes.",
      limitations: ["Nominal-size export footprints do not certify actual mesh/collider bounds or continuous support.",
        "No vertical/floor activation, actor sweep, hysteresis, durable eviction or live-server changes are implemented here.",
        "The report does not admit a layout, release collision, or prove gameplay, multiplayer, frame time or staging delivery."],
    },
    global: {
      authored_objects: objects.length,
      authored_budget_units: budgetUnits,
      breakdown: { terrain_faces: terrainFaces, explicit_parts: explicitParts,
        fitted_rail_panels: fittedRails, catalog_and_intrinsic_units: budgetUnits - terrainFaces - explicitParts - fittedRails },
      existing_whole_layout_limits: { objects: MAX_LAYOUT_OBJECTS, budget_units: MAX_LAYOUT_PARTS,
        fitted_rail_panels: 4096, bytes: MAX_LAYOUT_BYTES },
      exceeds_existing_whole_layout_limits: { objects: objects.length > MAX_LAYOUT_OBJECTS,
        budget_units: budgetUnits > MAX_LAYOUT_PARTS, fitted_rail_panels: fittedRails > 4096,
        bytes: layoutBytes > MAX_LAYOUT_BYTES },
    },
    partition: { cell_m: cell, owner_sector_count: sectorBudgets.length,
      covered_cell_count: packageData.coverage.length, sectors: sectorBudgets,
      single_cell_peaks: { authored_objects: peak("authored_objects"), authored_budget_units: peak("authored_budget_units") } },
    viewers: windows,
    active_union: { ...union, duplicate_object_references_avoided: windows.reduce((n, w) => n + w.authored_objects, 0) - union.authored_objects },
    native_runtime: { rigid_bodies: null, colliders: null, collision_triangles: null,
      resident_bytes: null, server_tick_ms: null, note: "Not measured; no native engine was run by this audit." },
  };
}

function cli(args) {
  let map = resolve(root, installedSource), cell = 512;
  const viewers = [];
  for (let i = 0; i < args.length; i++) {
    const option = args[i], value = args[++i];
    if (value === undefined) throw Error("Missing value for " + option);
    if (option === "--map") map = resolve(value);
    else if (option === "--cell") cell = Number(value);
    else if (option === "--viewer") {
      const fields = value.split(",");
      if (fields.length !== 4 || fields.some(v => !v.trim())) throw Error("Use --viewer ID,X,Z,RADIUS_CELLS");
      viewers.push({ id: fields[0], x: Number(fields[1]), z: Number(fields[2]), radius: Number(fields[3]) });
    } else throw Error("Unknown option " + option);
  }
  const report = auditWorldResidency(readFileSync(map, "utf8"), { cell, viewers: viewers.length ? viewers : undefined });
  let revision = null, budgetSourcesMatch = null;
  try {
    revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    const changed = execFileSync("git", ["diff", "--name-only", "HEAD", "--", "frontend/src", "avenlab-server/src",
      "scripts/prepare-unified-world-sectors.mjs"], { cwd: root, encoding: "utf8" });
    budgetSourcesMatch = !changed.trim();
  } catch { /* A source archive is auditable without a Git checkout. */ }
  report.audit_binding = { checkout_head: revision, tracked_budget_sources_match_head: budgetSourcesMatch,
    audit_script_sha256: sha256(readFileSync(fileURLToPath(import.meta.url))), source_path: map };
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { cli(process.argv.slice(2)); }
  catch (error) { process.stderr.write(error.message + "\n"); process.exitCode = 1; }
}
