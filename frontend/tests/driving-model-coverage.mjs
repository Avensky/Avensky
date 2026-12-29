import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { act, createElement, Suspense } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { normalizedRoad, roadMetadata, stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";

const id = "b".repeat(64);
const ninja = normalizedRoad.find(v => v.id === "review-kawasaki-ninja-cyberpunk");
const source = "/models/staging-evaluation/vehicles/normalized/kawasaki-ninja-cyberpunk.glb";
const driving = "/models/staging-driving/kawasaki-ninja-cyberpunk-2k.glb";
const route = path => "/__staging-assets/" + id + path;

// The real release resolver and React error boundaries stay in place. Replace
// only the cached loader to exercise pending, failed and successful reads.
async function fixture(t, urls) {
  const mock = "\0virtual:driving-loader";
  const release = urls && { id, paths: Object.fromEntries(urls.map(url => [url, true])) };
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)), configFile: false,
    appType: "custom", logLevel: "error", esbuild: { jsx: "automatic" },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, entries: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(release) },
    plugins: [{ name: "driving-loader", enforce: "pre",
      resolveId(path) {
        if (path.endsWith("/assets/useAssetGLTF") || path === "virtual:driving-loader") return mock;
      },
      load(path) {
        if (path === mock) return `
          import { assetUrl } from "/src/assets/runtimeAssets.ts";
          export const requests = [], cleared = [], pending = new Map(), failed = new Set();
          export function useAssetGLTF(path) {
            const name = assetUrl(path);
            requests.push(name);
            if (pending.has(path)) throw pending.get(path);
            if (failed.has(path)) throw Error("Fixture model unavailable");
            return { scene: { name } };
          }
          useAssetGLTF.clear = path => cleared.push(assetUrl(path));
        `;
      },
    }],
  });
  t.after(() => vite.close());
  return {
    ...await vite.ssrLoadModule("/src/vehicles/DrivingModel.tsx"),
    ...await vite.ssrLoadModule("/src/vehicles/drivingModelUrl.ts"),
    loader: await vite.ssrLoadModule("virtual:driving-loader"),
  };
}

test("driving keeps original URLs offline and when either required release entry is missing", async t => {
  for (const urls of [null, [source], [driving]]) {
    const { drivingModelUrl } = await fixture(t, urls);
    assert.equal(drivingModelUrl(ninja), source);
  }
});

test("only the network Ninja opts into 2K and the original loads solely on failure", async t => {
  const { DrivingModel, drivingModelUrl, loader } = await fixture(t, [source, driving]);
  assert.equal(drivingModelUrl(stagingTestVehicle(ninja.id)), driving);
  for (const row of normalizedRoad) assert.equal(drivingModelUrl(row), row === ninja ? driving : row.url);
  assert.equal(drivingModelUrl({ ...ninja, id: "another" }), source);
  assert.equal(drivingModelUrl({ ...ninja, url: "/other.glb" }), "/other.glb");

  const dom = new JSDOM('<div id="app"></div>', { url: "http://localhost/" });
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const prior = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let root;
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
    const { createRoot } = await import("react-dom/client");
    const app = document.getElementById("app");
    root = createRoot(app, { onCaughtError() {} });
    const render = key => act(async () => root.render(createElement(Suspense, { fallback: "loading" },
      createElement(DrivingModel, { key, vehicle: ninja }, scene => scene.name))));
    const waiting = Promise.withResolvers();
    loader.pending.set(driving, waiting.promise);
    await render("driver");
    assert.equal(app.textContent, "loading");
    assert.deepEqual([...new Set(loader.requests)], [route(driving)]);
    await act(async () => { loader.pending.clear(); waiting.resolve(); });
    assert.equal(app.textContent, route(driving));
    assert.ok(!loader.requests.includes(route(source)));
    assert.deepEqual(loader.cleared, []);

    loader.failed.add(driving);
    await render("remote");
    assert.equal(app.textContent, route(source));
    assert.deepEqual(loader.cleared, [route(driving)]);
    loader.failed.clear();
    await render("retry");
    assert.equal(app.textContent, route(driving));
    assert.equal(ninja.url, source);
    assert.equal(roadMetadata.get(ninja.id).url, source);
  } finally {
    if (root) await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (prior[key]) Object.defineProperty(globalThis, key, prior[key]);
      else delete globalThis[key];
    }
  }
});
