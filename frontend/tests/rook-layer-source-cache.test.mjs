import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import { Group } from "three";

async function withModule(run) {
  const server = await createServer({
    configFile: false,
    appType: "custom",
    logLevel: "error",
    esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    await run(() => server.ssrLoadModule("/src/game/characters/rookWardrobeLayers.ts"));
  } finally {
    await server.close();
  }
}

test("Rook wardrobe source resolution deduplicates shared donor URLs", async () => {
  await withModule(async load => {
    const { resolveRookAssetSources } = await load();
    const shared = new Group();
    const unique = new Group();
    const calls = [];
    const sources = resolveRookAssetSources([
      { id: "coat", url: "/shared/dorian-original-03.v1.glb" },
      { id: "shirt", url: "/shared/dorian-original-03.v1.glb" },
      { id: "pants", url: "/shared/dorian-original-03.v1.glb" },
      { id: "hood", url: "/unique/tucked-hair.v1.glb" },
      { id: "missing" },
    ], url => {
      calls.push(url);
      return url.includes("shared") ? shared : unique;
    });
    assert.deepEqual(calls, [
      "/shared/dorian-original-03.v1.glb",
      "/unique/tucked-hair.v1.glb",
    ]);
    assert.equal(sources[0].scene, shared);
    assert.equal(sources[1].scene, shared);
    assert.equal(sources[2].scene, shared);
    assert.equal(sources[3].scene, unique);
    assert.equal(sources[4].scene, null);
    assert.deepEqual(sources.map(row => row.id), ["coat", "shirt", "pants", "hood", "missing"]);
  });
});

test("Rook source cache keeps pending and unavailable results distinct", async () => {
  await withModule(async load => {
    const { resolveRookAssetSources } = await load();
    const pending = resolveRookAssetSources([
      { id: "coat", url: "/pending/coat.glb" },
      { id: "coat-copy", url: "/pending/coat.glb" },
    ], () => undefined);
    assert.equal(pending[0].scene, undefined);
    assert.equal(pending[1].scene, undefined);
    const unavailable = resolveRookAssetSources([
      { id: "coat", url: "/unavailable/coat.glb" },
    ], () => null);
    assert.equal(unavailable[0].scene, null);
  });
});
