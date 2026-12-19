#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { currentRegionalAssetDependencies } from "../frontend/src/world/regionalManifest.ts";

const check = process.argv.includes("--check");
if (process.argv.slice(2).some(argument => argument !== "--check")) throw Error("Usage: node scripts/build-regional-model-catalog.mjs [--check]");
const path = new URL("../avenlab-server/src/assets/models/regional-model-dependencies.json", import.meta.url);
const expected = JSON.stringify(await currentRegionalAssetDependencies(), null, 2) + "\n";
if (check) {
  if (await readFile(path, "utf8") !== expected) throw Error("Regional model catalog fingerprints are stale");
} else await writeFile(path, expected);
console.log(`${check ? "Verified" : "Generated"} the two selected regional model catalog fingerprints`);
