import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build, createServer } from "vite";
import { exactRegionalCatalogs } from "../scripts/exact-regional-catalogs.mts";
import { currentRegionalAssetDependencies, regionalAssetCatalogProjection, regionalCanonical } from "../src/world/regionalManifest.ts";

test("measured catalog fingerprints survive Vite dev and both staging and production builds", async t => {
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
  let original = 0;
  for (const mode of ["production", "staging"]) {
    const result = await build({ mode, configFile: false, logLevel: "error", plugins: [exactRegionalCatalogs(), {
      name: "regional-catalog-parity-entry", resolveId: id => id === entry ? "\0" + entry : undefined,
      load: id => id === "\0" + entry ? source : undefined,
    }], build: { write: false, minify: true, rollupOptions: { input: entry, output: { format: "iife" } } } });
    const outputs = Array.isArray(result) ? result.flatMap(value => value.output) : result.output;
    const bundle = outputs.find(value => value.type === "chunk" && value.isEntry);
    assert.ok(bundle);
    if (mode === "staging") {
      assert.match(bundle.code, /atob\(/);
      assert.ok(bundle.code.length < original - 500000, "save at least 500 kB before transport compression");
      t.diagnostic("Staging catalog bundle saved " + (original - bundle.code.length) + " characters");
    } else original = bundle.code.length;
    const context = { crypto: globalThis.crypto, TextEncoder, TextDecoder, atob };
    runInNewContext(bundle.code, context);
    const observed = JSON.parse(JSON.stringify(await context.regionalCatalogParity));
    assert.deepEqual(observed.dependencies, expected);
    assert.deepEqual(observed.canonical, canonical(), "every f32 catalog token matches the source, including halfway values");
  }
});
