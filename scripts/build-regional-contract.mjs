#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { buildRegionalContractDocument } from "../frontend/src/worldBuilder/generation/regionalContractDocument.ts";
import { verifyRegionalManifest } from "../frontend/src/world/regionalManifest.ts";

const check = process.argv.includes("--check");
if (process.argv.slice(2).some(arg => arg !== "--check")) throw Error("Usage: node scripts/build-regional-contract.mjs [--check]");
const path = new URL("../frontend/tests/fixtures/regional-contract.json", import.meta.url);
const map = await buildRegionalContractDocument();
await verifyRegionalManifest(map);
const text = JSON.stringify(map, null, 2) + "\n";
if (check) {
  if (await readFile(path, "utf8") !== text) throw Error("Regional contract fixture is stale; regenerate it with this script");
} else {
  await writeFile(path, text);
}
console.log(`${check ? "Verified" : "Generated"} regional contract: ${map.regional_manifest.world_id}, ${map.regional_manifest.sectors.length} sectors, ${map.authored_layout.objects.length} objects`);
