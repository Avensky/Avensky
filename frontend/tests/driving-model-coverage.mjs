import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { act, createElement, Suspense } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { normalizedRoad, roadMetadata, stagingTestVehicle } from "../src/vehicles/stagingTestVehicles.ts";

const id = "b".repeat(64);
const selective = new Set([
  "bmw-m3-e46-m2-motoring",
  "wrx-sti-spec-c",
  "civic-ek9-spoon",
  "wrangler-rubicon-4xe-2024",
  "wrangler-sport-s-1941-2025",
]);
const packed = new Set([
  "miata-mx5-base",
  "miata-mx5-mx5",
  "model-3-realistic-graphics",
  "model-3-standard-source",
  "tacoma-trd-pro-2024",
]);
const fleet = [
  ...packed,
  ...selective,
  "kawasaki-ninja-cyberpunk",
  "sprinter-2006",
  "camry-xv70-hybrid",
  "land-cruiser-lc300-vxr",
  "fortuner-sigma4",
  "kawasaki-ninja-zx-6r",
  "corvette-stingray-harlows",
  "trueno-ae86-project-d",
].map(slug => ({
  vehicle: stagingTestVehicle("review-" + slug),
  source: "/models/staging-evaluation/vehicles/normalized/" + slug + ".glb",
  driving: "/models/staging-driving/" + slug + (packed.has(slug) ? "-packed.glb" : selective.has(slug) ? "-1k.glb" : "-2k.glb"),
}));
const baja = stagingTestVehicle("review-tacoma-baja");
const trophy = "/models/staging-detail/tacoma-baja-27.glb";
const transfers = [
  "miata-mx5-mx5",
  "wrx-sti-sti",
  "wrangler-adventure-rubicon",
  "granvia-hybrid",
  "trueno-ae86-1985",
  "corvette-stingray-c8-2019",
].map(slug => {
  const vehicle = stagingTestVehicle("review-" + slug);
  const base = "/models/staging-driving/" + slug;
  return { vehicle, source: vehicle.url, fallback: packed.has(slug) ? base + "-packed.glb" : vehicle.url,
    driving: base + "-lossless.bin" };
});
const transferUrls = transfers.flatMap(row => [row.source, row.fallback, row.driving]);
const sources = fleet.map(row => row.source);
const derivatives = fleet.map(row => row.driving);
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
        if (path.endsWith("/assets/useAssetGLTF") || path.endsWith("/TransferModel.tsx") || path === "virtual:driving-loader") return mock;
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
          export function TransferModel({ spec, children }) {
            return children(useAssetGLTF(spec.pin.url).scene);
          }
          TransferModel.clear = spec => useAssetGLTF.clear(spec.pin.url);
          useAssetGLTF.clear = path => cleared.push(assetUrl(path));
        `;
      },
    }],
  });
  t.after(() => vite.close());
  return {
    ...await vite.ssrLoadModule("/src/vehicles/DrivingModel.tsx"),
    ...await vite.ssrLoadModule("/src/vehicles/model3Upgrade.ts"),
    ...await vite.ssrLoadModule("/src/vehicles/drivingModelUrl.ts"),
    ...await vite.ssrLoadModule("/src/vehicles/tacomaBaja.ts"),
    trophyPins: (await vite.ssrLoadModule("/scripts/staging-baja-detail.json")).default,
    ...await vite.ssrLoadModule("/src/assets/fleetTransfer.ts"),
    pins: (await vite.ssrLoadModule("/scripts/staging-fleet-transfer.json")).default,
    loader: await vite.ssrLoadModule("virtual:driving-loader"),
    metadata: (await vite.ssrLoadModule("/src/vehicles/stagingTestVehicles.ts")).roadMetadata,
    catalogs: [
      (await vite.ssrLoadModule("/scripts/staging-miata-base.json")).default,
      (await vite.ssrLoadModule("/scripts/staging-fleet-geometry.json")).default,
      (await vite.ssrLoadModule("/scripts/staging-fleet-road.json")).default,
      (await vite.ssrLoadModule("/scripts/staging-fleet-driving.json")).default,
      (await vite.ssrLoadModule("/scripts/staging-fleet-detail.json")).default,
    ],
  };
}

test("driving keeps original URLs offline and when either required release entry is missing", async t => {
  for (const urls of [null, sources, derivatives]) {
    const { drivingModelUrl } = await fixture(t, urls);
    for (const { vehicle, source } of fleet) assert.equal(drivingModelUrl(vehicle), source);
  }
});

test("only exact reviewed pairs opt in even when other matching basenames are released", async t => {
  const urls = normalizedRoad.flatMap(row => [
    row.url,
    "/models/staging-driving/" + row.id.slice("review-".length) + "-2k.glb",
    "/models/staging-driving/" + row.id.slice("review-".length) + "-1k.glb",
    "/models/staging-driving/" + row.id.slice("review-".length) + "-packed.glb",
  ]);
  const { drivingModelUrl, metadata, catalogs } = await fixture(t, urls);
  for (const row of normalizedRoad) {
    const expected = fleet.find(item => item.vehicle.id === row.id);
    assert.equal(drivingModelUrl(row), expected?.driving ?? row.url);
  }
  for (const { vehicle, source, driving } of fleet) {
    assert.equal(drivingModelUrl(vehicle), driving);
    assert.equal(drivingModelUrl({ ...vehicle, id: "another" }), source);
    const otherSource = sources.find(url => url !== source);
    assert.equal(drivingModelUrl({ ...vehicle, url: otherSource }), otherSource);
    if (vehicle.id === "review-kawasaki-ninja-cyberpunk") continue;
    // Mutate only the isolated Vite fixture's catalog copies.
    const row = metadata.get(vehicle.id);
    const approved = catalogs.find(rows => rows.some(pin => pin.url === driving));
    assert.ok(approved, "Missing pin for " + driving);
    const index = approved.findIndex(pin => pin.url === driving);
    const pin = approved[index];
    for (const change of [{ sha256: "0".repeat(64) }, { size: 1 }]) {
      metadata.set(vehicle.id, { ...row, ...change });
      assert.equal(drivingModelUrl(vehicle), source);
      metadata.set(vehicle.id, row);
      approved[index] = { ...pin, ...change };
      assert.equal(drivingModelUrl(vehicle), source);
      approved[index] = pin;
    }
    assert.equal(drivingModelUrl(vehicle), driving);
  }
});

test("No. 27 replaces only the pinned Baja in released garage and driving views", async t => {
  for (const urls of [null, [baja.url], [trophy]]) {
    const { bajaDetail, drivingModelUrl } = await fixture(t, urls);
    assert.equal(bajaDetail(baja), undefined);
    assert.equal(drivingModelUrl(baja), baja.url);
  }
  const { bajaDetail, drivingModelUrl, metadata, trophyPins } = await fixture(t, [baja.url, trophy]);
  const row = metadata.get(baja.id), pin = trophyPins[0];
  assert.equal(bajaDetail(baja).url, trophy);
  assert.equal(drivingModelUrl(baja), trophy);
  assert.equal(bajaDetail({ ...baja, id: "review-tacoma-trd-pro-2024" }), undefined);
  assert.equal(bajaDetail({ ...baja, url: trophy }), undefined);
  for (const diff of [{size: 1}, {sha256: "0".repeat(64)}]) {
    metadata.set(baja.id, { ...row, ...diff });
    assert.equal(bajaDetail(baja), undefined);
    metadata.set(baja.id, row);
    trophyPins[0] = { ...pin, ...diff };
    assert.equal(drivingModelUrl(baja), baja.url);
    trophyPins[0] = pin;
  }
});

test("compressed models require both files, the source and exact release metadata", async t => {
  for (const urls of [null, transfers.flatMap(r => [r.source, r.fallback]), transfers.map(r => r.driving)]) {
    const { drivingTransfer, drivingModelUrl } = await fixture(t, urls);
    for (const { vehicle } of transfers) assert.equal(drivingTransfer(vehicle, drivingModelUrl(vehicle)), undefined);
  }
  const { drivingTransfer, drivingModelUrl, pins, metadata } = await fixture(t, transferUrls);
  assert.equal(pins.length, transfers.length);
  for (const { vehicle, driving, fallback } of transfers) {
    const choose = () => drivingTransfer(vehicle, drivingModelUrl(vehicle));
    assert.equal(choose().model, fallback);
    assert.equal(choose().pin.url, driving);
    assert.equal(drivingTransfer(vehicle, fallback + "?unexpected"), undefined);
    assert.equal(drivingTransfer({ ...vehicle, url: "local.glb" }, fallback), undefined);
    const index = pins.findIndex(row => row.url === driving);
    const pin = pins[index], source = metadata.get(vehicle.id);
    for (const change of [{ size: 1 }, { sha256: "0".repeat(64) }]) {
      pins[index] = { ...pin, ...change };
      assert.equal(choose(), undefined);
      pins[index] = pin;
      metadata.set(vehicle.id, { ...source, ...change });
      assert.equal(choose(), undefined);
      metadata.set(vehicle.id, source);
    }
    assert.equal(choose().pin.url, driving);
  }
});

const base3 = fleet.find(row => row.vehicle.id === "review-model-3-standard-source");
const donor3 = fleet.find(row => row.vehicle.id === "review-model-3-realistic-graphics");
test("the Model 3 upgrade requires the installed and pinned pair", async t => {
  for (const urls of [null, [base3.source], [donor3.source]]) {
    const { model3Upgrade } = await fixture(t, urls);
    assert.equal(model3Upgrade(base3.vehicle), undefined);
  }
  const { model3Upgrade, metadata } = await fixture(t, [base3.source, donor3.source]);
  assert.equal(model3Upgrade(base3.vehicle).url, donor3.source);
  assert.equal(model3Upgrade(donor3.vehicle), undefined);
  assert.equal(model3Upgrade({ ...base3.vehicle, url: donor3.source }), undefined);
  for (const { vehicle } of [base3, donor3]) {
    const original = metadata.get(vehicle.id);
    for (const change of [{ sha256: "0".repeat(64) }, { size: 1 }, { url: "local" }]) {
      metadata.set(vehicle.id, { ...original, ...change });
      assert.equal(model3Upgrade(base3.vehicle), undefined);
      metadata.set(vehicle.id, original);
    }
  }
});

for (const [label, profiles, urls] of [
  ["No. 27", [{ vehicle: baja, source: baja.url, driving: trophy }], [baja.url, trophy]],
  ["normal", fleet.filter(row => row !== base3), [...sources, ...derivatives]],
  ["base Model 3 only", [base3], [base3.source, base3.driving]],
  ["upgraded Model 3", [{ ...base3, driving: donor3.driving, fallback: donor3.source,
    backup: base3.driving }], [...sources, ...derivatives]],
  ["compressed", transfers, transferUrls],
]) test(label + " driving models wait for the selected file, fall back only on failure and retry independently", async t => {
  const { DrivingModel, loader } = await fixture(t, urls);
  const dom = new JSDOM('<div id="app"></div>', { url: "http://localhost/" });
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const prior = Object.fromEntries(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let root;
  try {
    for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
    const { createRoot } = await import("react-dom/client");
    const app = document.getElementById("app");
    root = createRoot(app, { onCaughtError() {} });
    for (const { vehicle, source, driving, fallback = source, backup } of profiles) {
      loader.requests.length = 0;
      loader.cleared.length = 0;
      const render = key => act(async () => root.render(createElement(Suspense, { key: vehicle.id, fallback: "loading" },
        createElement(DrivingModel, { key, vehicle }, scene => scene.name))));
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
      assert.equal(app.textContent, route(fallback));
      assert.deepEqual(loader.cleared, [route(driving)]);
      if (fallback !== source) {
        loader.failed.add(fallback);
        await render("both failed");
        if (backup) {
          assert.equal(app.textContent, route(backup));
          loader.failed.add(backup);
          await render("backup packed failed");
        }
        assert.equal(app.textContent, route(source));
      }
      loader.failed.clear();
      await render("retry");
      assert.equal(app.textContent, route(driving));
      assert.equal(vehicle.url, source);
      assert.equal(roadMetadata.get(vehicle.id).url, source);
    }
  } finally {
    if (root) await act(async () => root.unmount());
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (prior[key]) Object.defineProperty(globalThis, key, prior[key]);
      else delete globalThis[key];
    }
  }
});

