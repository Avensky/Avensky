import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { inflateSync } from "fflate";
import { build, createServer } from "vite";
import { exactRegionalCatalogs, EXACT_REGIONAL_PACK_THRESHOLD, packExactRegionalCatalog } from "../scripts/exact-regional-catalogs.mts";
import { currentRegionalAssetDependencies, regionalAssetCatalogProjection, regionalCanonical } from "../src/world/regionalManifest.ts";

test("measured catalog fingerprints survive Vite dev and minified production JSON transforms", async () => {
  const expected = await currentRegionalAssetDependencies();
  const canonical = () => expected.map(row => regionalCanonical(regionalAssetCatalogProjection(row.kind, row.asset)));
  const server = await createServer({ configFile: false, appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [exactRegionalCatalogs()], server: { middlewareMode: true, hmr: false, ws: false } });
  try {
    const module = await server.ssrLoadModule("/src/world/regionalManifest.ts");
    assert.deepEqual(await module.currentRegionalAssetDependencies(), expected);
    assert.deepEqual(expected.map(row => module.regionalCanonical(module.regionalAssetCatalogProjection(row.kind, row.asset))), canonical());
  } finally { await server.close(); }

  const entry = "virtual:regional-catalog-parity";
  const source = `import { currentRegionalAssetDependencies, regionalAssetCatalogProjection, regionalCanonical } from "/src/world/regionalManifest.ts";
    globalThis.regionalCatalogParity = currentRegionalAssetDependencies().then(dependencies => ({
      dependencies, canonical: dependencies.map(row => regionalCanonical(regionalAssetCatalogProjection(row.kind, row.asset)))
    }));`;
  const result = await build({ configFile: false, logLevel: "error", plugins: [exactRegionalCatalogs(), {
    name: "regional-catalog-parity-entry", resolveId: id => id === entry ? "\0" + entry : undefined,
    load: id => id === "\0" + entry ? source : undefined,
  }], build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } } });
  const outputs = Array.isArray(result) ? result.flatMap(value => value.output) : result.output;
  const bundle = outputs.find(value => value.type === "chunk" && value.isEntry);
  assert.ok(bundle);
  const context = { crypto: globalThis.crypto, TextEncoder, TextDecoder, atob };
  runInNewContext(bundle.code, context);
  const observed = JSON.parse(JSON.stringify(await context.regionalCatalogParity));
  assert.deepEqual(observed.dependencies, expected);
  assert.deepEqual(observed.canonical, canonical(), "every f32 catalog token matches the source, including halfway values");
});

test("large exact regional payload preserves every UTF-8 byte with receiver headroom", () => {
  const source = readFileSync(new URL("../../avenlab-server/src/assets/models/commercial-buildings.json", import.meta.url), "utf8");
  assert.ok(Buffer.byteLength(source) >= EXACT_REGIONAL_PACK_THRESHOLD);
  const packed = packExactRegionalCatalog(source);
  const decoded = inflateSync(Buffer.from(packed, "base64"));
  assert.deepEqual(Buffer.from(decoded), Buffer.from(source, "utf8"));
  const saving = Buffer.byteLength(source, "utf8") - Buffer.byteLength(packed, "ascii");
  assert.ok(saving >= 1024 * 1024, `expected at least 1 MiB of receiver headroom, got ${saving} bytes`);

  // JSON.parse semantics must survive negative zero, exponent syntax, spaces,
  // escaped quotes, and non-ASCII rather than reserializing decimal values.
  const fixture = ' { "minusZero": -0, "number": 1.000000059604644775390625e0, "label": "San Diego – Baja", "space": "a b", "escaped": "\\"quote\\"" }\n';
  const exact = new TextDecoder("utf-8", { fatal: true }).decode(inflateSync(Buffer.from(packExactRegionalCatalog(fixture), "base64")));
  assert.equal(exact, fixture);
  assert.ok(Object.is(JSON.parse(exact).minusZero, -0));
  assert.deepEqual(JSON.parse(exact), JSON.parse(fixture));
});
