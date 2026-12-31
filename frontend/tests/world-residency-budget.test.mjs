import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { auditWorldResidency } from "../../scripts/report-world-residency.mjs";
import { modelAsset, newModel } from "../src/worldBuilder/models/modelCatalog.ts";
import { layoutShapeCount } from "../src/worldBuilder/document/layoutDocument.ts";
import { railCount } from "../src/worldBuilder/fences/railRuns.ts";

const object = (id, x, z, width = 4, depth = 4) => ({ id, name: id, piece: "building",
  position: [x, 0, z], size: [width, 1, depth], yaw: 0, color: "#888888", solid: true, locked: false,
  parts: [{ shape: "box", position: [0, .5, 0], size: [1, 1, 1] }] });
const source = objects => JSON.stringify({ schema_version: 2, map_id: "binational_practice",
  authored_layout: { format: "avenlab-world-layout", version: 1, map_id: "binational_practice",
    title: "Residency audit fixture", base: "replace", repeat: false, ground: false, objects } });
const viewer = (id, x, z, radius = 0) => ({ id, x, z, radius });
const run = (objects, viewers) => auditWorldResidency(source(objects), { viewers });

test("rotated shared geometry loads its real owner across a negative-coordinate seam", () => {
  const deck = { ...object("shared-deck", -20, 80, 4, 100), yaw: 90 };
  const left = object("left-only", -100, 80), right = object("right-only", 100, 80);
  const report = run([deck, left, right], [viewer("west", -50, 80), viewer("east", 50, 80)]);
  assert.deepEqual(report.viewers[0].center_cell, [-1, 0]);
  assert.ok(report.viewers[1].owner_sectors.includes("s_-1_0"), "overlap requests the deck's home sector");
  assert.deepEqual(report.active_union.object_ids, ["shared-deck", "left-only", "right-only"]);
  assert.equal(report.active_union.authored_budget_units, 3);
  assert.equal(report.active_union.duplicate_object_references_avoided, 2);
});

test("players in one owner share its source records while separate players keep both regions", () => {
  const objects = [object("west", 100, 100), object("east", 1500, 100)];
  const shared = run(objects, [viewer("a", 100, 100), viewer("b", 120, 110)]);
  assert.equal(shared.active_union.authored_objects, 1);
  assert.equal(shared.active_union.duplicate_object_references_avoided, 1);
  const separate = run(objects, [viewer("a", 100, 100), viewer("b", 1500, 100)]);
  assert.equal(separate.active_union.authored_objects, 2);
  assert.equal(separate.active_union.duplicate_object_references_avoided, 0);
});

test("distant authored growth can exceed the global object guard without growing this offline active set", () => {
  const near = [object("near", 100, 100)], viewers = [viewer("a", 100, 100)];
  const baseline = run(near, viewers);
  const distant = Array.from({ length: 3600 }, (_, i) => object(`far-${i}`, 20000 + i % 60 * 100, 20000 + Math.floor(i / 60) * 100));
  const expanded = run([...near, ...distant], viewers);
  assert.deepEqual(expanded.active_union, baseline.active_union);
  assert.equal(expanded.global.authored_objects, 3601);
  assert.equal(expanded.global.exceeds_existing_whole_layout_limits.objects, true);
  assert.equal(expanded.runtime_ready, false, "measuring an oversized source is not admission");
});

test("terrain face budget remains distinct from unmeasured native colliders", () => {
  const terrain = { ...object("terrain", 100, 100), piece: "terrain-grid", parts: [],
    terrain: { columns: 3, points: [
      [-.5, 0, -.5], [0, 0, -.5], [.5, 0, -.5],
      [-.5, 0, .5], [0, 0, .5], [.5, 0, .5],
    ] } };
  const decorative = { ...object("decorative", 110, 100), solid: false };
  const report = run([terrain, decorative], [viewer("a", 100, 100)]);
  assert.equal(report.global.breakdown.terrain_faces, 4);
  assert.equal(report.global.breakdown.explicit_parts, 1);
  assert.equal(report.global.authored_budget_units, 5, "existing validator includes visual-only explicit parts");
  assert.equal(report.native_runtime.colliders, null);
  assert.equal(report.native_runtime.rigid_bodies, null);
  assert.equal(report.native_runtime.server_tick_ms, null);
  assert.equal(report.evidence, "offline-budget-analysis");
});

test("derived guardrail panels stay attributed once to the shared source owner", () => {
  const rail = { ...object("rail", 510, 100, 18, .3), piece: "highway-guardrail" };
  const report = run([rail], [viewer("a", 500, 100), viewer("b", 520, 100)]);
  assert.equal(report.global.breakdown.fitted_rail_panels, 5);
  assert.equal(report.global.authored_budget_units, 6);
  assert.equal(report.active_union.authored_budget_units, 6);
  assert.equal(report.viewers[0].authored_budget_units, report.viewers[1].authored_budget_units);
  assert.equal(report.active_union.duplicate_object_references_avoided, 1);
});

test("oversized fitted-rail sources are measured without materializing or accepting them", () => {
  const objects = Array.from({ length: 1100 }, (_, i) => ({
    ...object(`rail-${i}`, 100 + i * 12, 100, 12, .2), piece: "highway-guardrail",
  }));
  const report = run(objects, [viewer("a", 100, 100)]);
  assert.equal(report.global.breakdown.fitted_rail_panels, 4400);
  assert.equal(report.global.authored_budget_units, 5500);
  assert.equal(report.global.exceeds_existing_whole_layout_limits.objects, false);
  assert.equal(report.global.exceeds_existing_whole_layout_limits.fitted_rail_panels, true);
  assert.equal(report.partition.sectors.reduce((n, s) => n + s.authored_budget_units, 0), 5500);
  assert.ok(report.active_union.authored_objects < 1100);
  assert.equal(report.runtime_ready, false);
});

test("per-owner rail attribution preserves legacy explicit-neighbor suppression", () => {
  const asset = modelAsset("wb-bridgeset-bridge03");
  assert.ok(asset);
  const bridge = { ...object("pilot-viaduct", 200, 200), piece: `prefab-${asset.id}`,
    size: asset.size, parts: [], model: newModel(asset) };
  const rail = { ...object("pilot-river-rail-0", 220, 200, 12, .2), piece: "highway-guardrail" };
  const objects = [bridge, rail], separate = railCount([bridge]) + railCount([rail]);
  assert.ok(railCount(objects) < separate, "the full source suppresses redundant bridge-side rails");
  const report = run(objects, [viewer("a", 200, 200)]);
  assert.equal(report.global.breakdown.fitted_rail_panels, railCount(objects));
  assert.equal(report.global.authored_budget_units, layoutShapeCount(objects));
  assert.equal(report.active_union.authored_budget_units, report.global.authored_budget_units);
});

test("invalid sources or viewers fail without returning an acceptance report", () => {
  const objects = [object("near", 100, 100)], viewers = [viewer("a", 100, 100)];
  assert.throws(() => run([...objects, ...objects], viewers), /Duplicate/);
  assert.throws(() => run([{ ...objects[0], yaw: Infinity }], viewers), /range/);
  assert.throws(() => run([{ ...objects[0], parts: [] }], viewers), /shapes/);
  assert.throws(() => run(objects, [viewer("a", 10000, 10000)]), /no sector coverage/);
  assert.throws(() => run(objects, [viewer("a", 100, 100, 17)]), /Invalid viewer/);
  assert.throws(() => run(objects, [viewer("a", 100, 100), viewer("a", 120, 110)]), /distinct viewers/);
  assert.throws(() => auditWorldResidency(source(objects), { cell: 0, viewers }), /sector definition/);
  assert.throws(() => auditWorldResidency(source(objects).replace('"repeat":false', '"repeat":true')), /non-repeating/);
});

test("halo coverage reports missing cells explicitly rather than certifying support", () => {
  const report = run([object("near", 100, 100)], [viewer("a", 100, 100, 1)]);
  assert.equal(report.viewers[0].requested_cells.length, 9);
  assert.equal(report.viewers[0].uncovered_cells.length, 8);
  assert.equal(report.active_union.authored_objects, 1);
  assert.equal(report.runtime_ready, false);
});

test("installed-world audit binds exact source bytes and reports whole-owner rather than summed-reader budgets", () => {
  const text = readFileSync(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url), "utf8");
  const report = auditWorldResidency(text), doc = JSON.parse(text);
  assert.equal(report.source.sha256, createHash("sha256").update(text).digest("hex"));
  assert.equal(report.source.source_bytes, Buffer.byteLength(text));
  assert.equal(report.global.authored_objects, doc.authored_layout.objects.length);
  assert.equal(report.partition.sectors.reduce((n, s) => n + s.authored_budget_units, 0), report.global.authored_budget_units);
  assert.equal(new Set(report.active_union.object_ids).size, report.active_union.authored_objects);
  assert.ok(report.partition.owner_sector_count > 1);
  assert.ok(report.viewers.some(v => v.id === "plaza-bonita-anchor"));
  assert.equal(report.native_runtime.collision_triangles, null);
});

test("CLI prints a source-bound offline receipt and rejects unknown or incomplete options", () => {
  const script = fileURLToPath(new URL("../../scripts/report-world-residency.mjs", import.meta.url));
  const report = JSON.parse(execFileSync(process.execPath, [script], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 }));
  assert.match(report.audit_binding.audit_script_sha256, /^[a-f0-9]{64}$/);
  assert.equal(report.runtime_ready, false);
  for (const args of [["--wat", "2"], ["--cell"], ["--viewer", "me,100,,0"]]) {
    const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.ok(result.stderr.length > 0);
  }
});
