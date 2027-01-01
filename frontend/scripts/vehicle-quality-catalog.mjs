#!/usr/bin/env node
// Run at the matching staging checkout. This is a roster, never an alpha approval.
// node frontend/scripts/vehicle-quality-catalog.mjs --release ../asset-release.json --output ../garage.json
import { realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { packAssetPaths } from "../src/assets/assetPaths.ts";
import { readRelease } from "./staging-release.mjs";

const frontend = fileURLToPath(new URL("../", import.meta.url));
const checkout = realpathSync(new URL("../../", import.meta.url));

function privateFile(output) {
  const path = resolve(output);
  const parent = realpathSync(dirname(path));
  const delta = relative(checkout, parent);
  if (!isAbsolute(delta) && delta !== ".." && !delta.startsWith(".." + sep)) {
    throw Error("Write the private catalog outside the checkout");
  }
  return join(parent, basename(path));
}

async function workshopRows(release) {
  // Run the actual player-facing directory and visibility filters with the same
  // asset index as the staged bundle. No listener, profile or model downloads.
  const vite = await createServer({
    root: frontend, mode: "staging", envDir: false, configFile: false,
    appType: "custom", logLevel: "silent",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(packAssetPaths(release.id, Object.keys(release.assets))) },
  });
  try {
    const { entries } = await vite.ssrLoadModule("/src/game/heroes/workshopCatalog.ts");
    const { vehicleModelUrl } = await vite.ssrLoadModule("/src/vehicles/assetCatalog.ts");
    if (!entries.length) throw Error("Empty workshop catalog");
    const ids = new Set();
    const vehicles = entries.map(({ id, name, type, category, group, access, hero, craft }) => {
      // Keep the selectable ID even when the hero and the mesh have different IDs.
      // Pin the catalog model. Optional parts and drive/detail tiers require separate checks.
      const url = hero ? vehicleModelUrl(hero.vehicle) : craft?.url;
      if (![id, name, type, category, group, access, url].every(s => typeof s === "string" && s.trim()) || ids.has(id)) {
        throw Error("Incomplete or duplicate workshop entry");
      }
      ids.add(id);
      return { id, name, type, category, group, access, url, sha256: release.assets[url]?.sha256 ?? null };
    });
    return { version: 1, release: release.id, vehicles };
  } finally {
    await vite.close();
  }
}

export async function exportVehicleCatalog(releasePath, output) {
  const target = privateFile(output);
  const data = await workshopRows(readRelease(releasePath));
  writeFileSync(target, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return { vehicles: data.vehicles.length, unpinned: data.vehicles.filter(v => !v.sha256).length };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({ options: { release: { type: "string" }, output: { type: "string" } } });
  if (!values.release || !values.output) throw Error("Expected --release asset-release.json --output private-catalog.json");
  console.log(JSON.stringify(await exportVehicleCatalog(values.release, values.output)));
}
