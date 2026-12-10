#!/usr/bin/env node
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { buildRegionalContractDocument, buildRegionalRemoteContractDocument, buildRegionalModelContractDocument } from "../frontend/src/worldBuilder/generation/regionalContractDocument.ts";
import { buildCoastalRouteDocument } from "../frontend/src/worldBuilder/generation/regionalCoastalRouteDocument.ts";
import { currentRegionalAssetDependencies, verifyRegionalManifest } from "../frontend/src/world/regionalManifest.ts";

const check = process.argv.includes("--check");
if (process.argv.slice(2).some(arg => arg !== "--check")) throw Error("Usage: node scripts/build-regional-contract.mjs [--check]");
const map = await buildRegionalContractDocument();
await verifyRegionalManifest(map);
const remote = await buildRegionalRemoteContractDocument();
const models = await buildRegionalModelContractDocument();
const coastal = await buildCoastalRouteDocument();
const json = value => JSON.stringify(value, null, 2) + "\n";
const directory = new URL("../frontend/tests/fixtures/regional-payloads/", import.meta.url);
const payloads = [...remote.payloads, ...models.payloads, ...coastal.payloads];
const catalog = payloads.map(({ url, sha256, size }) => ({ url, sha256, size }));
const outputs = [
  [new URL("../frontend/tests/fixtures/regional-contract.json", import.meta.url), json(map)],
  [new URL("../frontend/tests/fixtures/regional-remote-contract.json", import.meta.url), json(remote.map)],
  [new URL("../frontend/tests/fixtures/regional-model-contract.json", import.meta.url), json(models.map)],
  [new URL("../frontend/tests/fixtures/regional-coastal-route.json", import.meta.url), json(coastal.map)],
  [new URL("../avenlab-server/src/assets/models/regional-model-dependencies.json", import.meta.url), json(await currentRegionalAssetDependencies())],
  [new URL("../frontend/scripts/staging-regional-payloads.json", import.meta.url), json(catalog)],
  ...payloads.map(({ url, bytes }) => [new URL(url.split("/").at(-1), directory), bytes]),
];
if (!check) await mkdir(directory, { recursive: true });
for (const [path, contents] of outputs) {
  if (check) {
    const expected = Buffer.from(contents);
    if (!(await readFile(path)).equals(expected)) throw Error(`Regional contract output is stale: ${path.pathname}`);
  } else await writeFile(path, contents);
}
const expectedFiles = new Set(payloads.map(({ url }) => url.split("/").at(-1)));
for (const name of await readdir(directory)) {
  if (!/^u4-(?:(?:model-)?(?:west|east)|coastal-(?:harbor|bluffs|hillside))\.[a-f0-9]{64}\.bin$/.test(name) || expectedFiles.has(name)) continue;
  if (check) throw Error(`Stale regional payload output: ${name}`);
  await unlink(new URL(name, directory));
}
console.log(`${check ? "Verified" : "Generated"} regional v1/v2/v3 contracts: ${payloads.length} payloads, ${map.authored_layout.objects.length} primitive, ${models.map.authored_layout.objects.length} model-fixture and ${coastal.map.authored_layout.objects.length} coastal-route objects`);
