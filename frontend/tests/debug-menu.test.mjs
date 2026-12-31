import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};

test("debug menu separates visualizers, vehicles, environment, rendering and captures", async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  try {
    const { DebugMenu } = await server.ssrLoadModule(
      "/src/components/debugger/DebugMenu.tsx",
    );
    const html = renderToString(createElement(DebugMenu));
    assert.ok(html.includes("angled-tab-header--chamfered"), "the corner treatment belongs to the title");
    assert.ok(!html.includes("menu-panel-frame"), "debugger content stays square");
    const heading = html.match(/<header\b[^>]*>(.*?)<\/header>/)?.[1] ?? "";
    assert.match(heading, /<h1\b[^>]*>Debugger<\/h1>/);
    assert.doesNotMatch(heading, /<small\b/);
    for (const label of [
      "Visualizers",
      "Vehicles &amp; GLBs",
      "Environment",
      "Rendering",
      "Captures",
      "Suspension Rays diagnostics",
      "Slip Vectors diagnostics",
    ]) {
      assert.ok(html.includes(label), `Missing control: ${label}`);
    }
    assert.ok(
      !html.includes("Vehicles default"),
      "models belong in their own tab",
    );
    assert.ok(
      !html.includes("Export captures as CSV"),
      "capture controls belong in their own tab",
    );
  } finally {
    await server.close();
  }
});

test("starting Sandbox clears object overrides while retaining display preferences", async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  try {
    const { useRenderSettingsStore } = await server.ssrLoadModule(
      "/src/store/presentation/renderSettingsStore.ts",
    );
    const { useWorldStore } = await server.ssrLoadModule(
      "/src/store/world/worldStore.ts",
    );
    const { VEHICLE_MODEL_PATHS } = await server.ssrLoadModule(
      "/src/vehicles/tools/vehicleModelPaths.ts",
    );
    useRenderSettingsStore.getState().baseline();
    assert.equal(useWorldStore.getState().mode, "collider");
    useRenderSettingsStore
      .getState()
      .update({
        environmentMode: "glb",
        reflections: true,
        vehicleOverrides: { me: "collider" },
      });
    useRenderSettingsStore.getState().startSandbox();
    const state = useRenderSettingsStore.getState();
    assert.equal(useWorldStore.getState().mode, "glb");
    assert.equal(state.environmentMode, "glb");
    assert.equal("stars" in state, false);
    assert.equal(state.reflections, true);
    assert.equal(state.autoVehicleAlignment, true);
    assert.deepEqual(state.vehicleOverrides, {});
    assert.equal(VEHICLE_MODEL_PATHS.cx30, "/models/vehicles/land/suvs/cx30/model.glb");
  } finally {
    await server.close();
  }
});

test("mobile city preset enables visual chunks and preserves HUD and interpolation preferences", async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  try {
    const { useRenderSettingsStore: rendering } = await server.ssrLoadModule(
      "/src/store/presentation/renderSettingsStore.ts",
    );
    const { useWorldStore: world } = await server.ssrLoadModule(
      "/src/store/world/worldStore.ts",
    );
    const { useDebugViewStore: debug } = await server.ssrLoadModule(
      "/src/store/presentation/debugViewStore.ts",
    );
    rendering
      .getState()
      .update({
        hud: false,
        cityQuality: "original",
        dpr: 2,
        shadows: true,
        reflections: true,
        chunkOverrides: { "0,0": "collider" },
        assetGlbs: { "0,0/blocks": false },
      });
    debug.getState().setInterpolationEnabled(true);
    rendering.getState().cityPerformancePreset();
    const s = rendering.getState();
    assert.equal(s.cityQuality, "fast");
    assert.equal(s.environmentMode, "glb");
    assert.equal(world.getState().mode, "glb");
    assert.equal(s.dpr, 0.75);
    assert.equal(s.cityViewDistance,250);
    assert.equal(s.lowDetail,true);
    assert.equal(s.shadows, false);
    assert.equal(s.reflections, false);
    assert.equal("fog" in s, false);
    assert.deepEqual(s.chunkOverrides, {});
    assert.deepEqual(s.assetGlbs, {});
    assert.equal(s.hud, false);
    assert.equal(debug.getState().interpolationEnabled, true);
  } finally {
    await server.close();
  }
});


test("Three Cities opens with artwork and respects saved debug and benchmark modes", async () => {
  storage.clear();
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  try {
    const { cityEnvironmentMode, useRenderSettingsStore: store } = await server.ssrLoadModule(
      "/src/store/presentation/renderSettingsStore.ts",
    );
    const map = "american_three_cities";
    const mode = () => cityEnvironmentMode(map, store.getState());
    store.getState().startSandbox(map);
    assert.equal(mode(), "glb");
    assert.equal(cityEnvironmentMode("workshop_yard", store.getState()), "collider");
    store.getState().baseline();
    assert.equal(mode(), "collider");
    store.getState().restoreFullDetail();
    assert.equal(mode(), "glb");
    store.getState().update({ environmentMode: "collider" });
    store.getState().startSandbox(map);
    assert.equal(mode(), "collider");
    const saved = JSON.parse(storage.get("avenlab-display-v1")).state;
    assert.equal(saved.explicitEnvironmentMode, true);
    store.setState({ explicitEnvironmentMode: false });
    storage.set("avenlab-display-v1", JSON.stringify({ state: saved, version: 2 }));
    await store.persist.rehydrate();
    assert.equal(mode(), "collider");
  } finally {
    storage.clear();
    await server.close();
  }
});
