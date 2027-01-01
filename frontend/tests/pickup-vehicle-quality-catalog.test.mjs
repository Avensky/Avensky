import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ae86 from "../scripts/staging-ae86-parts.json" with { type: "json" };
import { vehicleModelUrl } from "../src/vehicles/assetCatalog.ts";
import road from "../scripts/pending-fleet.json" with { type: "json" };
import trucks from "../scripts/staging-truck-previews.json" with { type: "json" };
import trophy from "../scripts/staging-baja-detail.json" with { type: "json" };
import { sealRelease } from "../scripts/staging-release.mjs";
import { exportVehicleCatalog } from "../scripts/vehicle-quality-catalog.mjs";

test("quality roster follows visible garage entries including W09 previews and excludes hidden donors", async t => {
  const folder = mkdtempSync(join(tmpdir(), "vehicle-quality-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const source = join(folder, "release.json"), target = join(folder, "catalog.json");
  // A partial release exercises unknown pins without copying any private models.
  const assets = Object.fromEntries([...road, ...trucks, ...trophy, ...ae86].map(({ url, sha256, size }) => [url, { sha256, size }]));
  assets[vehicleModelUrl("ae86")] = { sha256: "a".repeat(64), size: 42 };
  const release = sealRelease({ assets });
  writeFileSync(source, JSON.stringify(release));
  const summary = await exportVehicleCatalog(source, target);
  const saved = readFileSync(target, "utf8");
  const data = JSON.parse(saved);
  assert.equal(data.version, 1);
  assert.equal(data.release, release.id);
  const rows = new Map(data.vehicles.map(r => [r.id, r]));
  assert.equal(rows.size, data.vehicles.length);
  assert.equal(summary.vehicles, rows.size);
  assert.equal(rows.get("mechanic").sha256, null);
  assert.match(rows.get("mechanic").url, /fortuner/);
  assert.ok(summary.unpinned > 0);
  for (const id of ["review-w09-wrecker", "review-w09-trx-recovery"]) {
    const row = rows.get(id);
    assert.equal(row.access, "preview");
    assert.equal(row.sha256, assets[row.url].sha256);
  }
  assert.ok(rows.has("review-wrx-sti-sti"));
  assert.ok(!rows.has("review-wrx-sti-spec-c"));
  assert.equal(rows.get("ae86").sha256, assets[vehicleModelUrl("ae86")].sha256);
  assert.ok(!rows.has("review-trueno-ae86-project-d"));
  if (process.platform !== "win32") assert.equal(statSync(target).mode & 0o077, 0);
  await assert.rejects(exportVehicleCatalog(source, target), { code: "EEXIST" });
  assert.equal(readFileSync(target, "utf8"), saved);
  await assert.rejects(exportVehicleCatalog(source, fileURLToPath(import.meta.url)), /outside the checkout/);
  writeFileSync(source, JSON.stringify({ ...release, assets: {} }));
  await assert.rejects(exportVehicleCatalog(source, join(folder, "bad.json")), /digest/);
});
