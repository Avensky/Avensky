import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { act, createElement as h } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { createServer } from "vite";

test("room-only scenery survives cold entry, full detail and collision inspection", async t => {
  const paths = JSON.parse(await readFile(new URL("../scripts/staging-point-loma-room.json", import.meta.url), "utf8"));
  const release = { id: "fixture", paths: Object.fromEntries(Object.keys(paths).filter(p => p.startsWith("/models/world/")).map(p => [p, true])) };
  const vite = await createServer({ configFile: false, json: { stringify: true, namedExports: false }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
    define: { __STAGING_ASSET_RELEASE__: JSON.stringify(release) },
    server: { middlewareMode: true, hmr: false, ws: false } });
  const globals = { window: { matchMedia: () => ({ matches: false }) }, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: () => 1, cancelAnimationFrame() {} };
  const previous = new Map(Object.keys(globals).map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  extend(THREE);
  const renderer = createRoot(new EventTarget());
  try {
    const load = name => vite.ssrLoadModule("/src/worldBuilder/models/" + name);
    const { ModelInstances, ModelMesh } = await load("ModelMeshes.tsx");
    const { GarageGLTFLoader } = await load("garageLoader.ts");
    const { departureHomeUrl } = await load("roomModels.ts");
    const { useRenderSettingsStore } = await vite.ssrLoadModule("/src/store/presentation/renderSettingsStore.ts");
    const { modelAsset } = await load("modelCatalog.ts");
    const { useEditorPreferences } = await vite.ssrLoadModule("/src/worldBuilder/state/editorPreferences.ts");
    useEditorPreferences.setState({ detail: "low" });
    Object.assign(globalThis, globals);
    const calls = [];
    t.mock.method(GarageGLTFLoader.prototype, "load", (url, done) => {
      calls.push(url);
      const scene = new THREE.Group(), mesh = new THREE.Mesh();
      mesh.name = "walls";
      scene.add(mesh);
      done({ scene });
    });
    await renderer.configure({ frameloop: "never", size: { width: 640, height: 360, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    const models = [
      ["silver-strand-park-undercrossing-57-0332l", "/models/world/Silver-Strand-State-Park-Undercrossing.glb"],
      ["i5-sweetwater-river-parapet", "/models/world/I5-Sweetwater-River-Parapet.glb"],
      ["logan-home-05", "/models/world/logan-home-05.glb"],
    ];
    const objects = models.map(([asset, path], i) => ({
      id: "placement-" + i, locked: true, solid: true, position: [0, 0, 0], size: [4, 3, 2], yaw: 0,
      model: { asset, source_sha256: paths[path].sha256, visible: { floor: false, walls: true, roof: true, details: true } },
    }));
    const [bridge, , home] = objects;
    const unknown = { ...bridge, id: "future", model: { ...bridge.model, asset: "lsp-unknown" } };
    const items = [...objects, unknown];
    let root;
    const render = async element => {
      await act(async () => { root = renderer.render(element); });
      return root.getState().scene;
    };
    for (const [id] of models) assert.equal(modelAsset(id), undefined, "room art stays out of the editor catalog");
    await render(h(ModelMesh, { item: unknown }));
    await render(h(ModelMesh, { item: { ...bridge, locked: false } }));
    await render(h(ModelMesh, { item: { ...bridge, model: { ...bridge.model, source_sha256: "0".repeat(64) } } }));
    await render(h(ModelMesh, { item: bridge, collisionOnly: true }));
    await render(h(ModelInstances, { objects: items, exclude: null, collisionOnly: true, wireframe: true }));
    assert.deepEqual(calls, []);
    const scene = await render(h(ModelInstances, { objects: items, exclude: null, collisionOnly: false, wireframe: false }));
    const urls = models.map(([, path]) => "/__staging-assets/fixture" + path);
    const map = { map_id: "binational_practice", layout: { kind: "fixed_grid", origin: [2, 3] }, authored_layout: { objects: items } };
    const initial = useRenderSettingsStore.getState();
    assert.equal(departureHomeUrl(map, "family_garage", initial), urls[2], "first arrival warms the 3D model");
    assert.equal(departureHomeUrl(map, "logan_home", { ...initial, environmentMode: "hybrid" }), urls[2]);
    for (const environmentMode of ["hidden", "collider", "geometry"]) {
      assert.equal(departureHomeUrl(map, "logan_home", { ...initial, explicitEnvironmentMode: true, environmentMode }), undefined);
    }
    assert.equal(departureHomeUrl(map, "family_garage", { ...initial, chunkOverrides: { "2,3": "hidden" } }), undefined);
    assert.equal(departureHomeUrl(map, "family_garage", { ...initial, beforeBenchmark: {} }), undefined);
    assert.equal(departureHomeUrl(map, "imperial_beach", initial), undefined);
    assert.equal(departureHomeUrl(map, "regional_start", initial), undefined);
    assert.equal(departureHomeUrl({ ...map, authored_layout: { objects: [{ ...home, locked: false }] } }, "logan_home", initial), undefined);
    root.getState().camera.position.z = 80;
    await act(async () => { root.getState().advance(1, false); });
    assert.deepEqual(calls, urls.slice(0, 2), "a distant camera still skips the heavy home on low detail");
    const mesh = scene.getObjectByName("prefab-" + bridge.id).getObjectByName("walls");
    assert.deepEqual(mesh.getWorldScale(new THREE.Vector3()).toArray(), [1, 1, 1]);
    root.getState().camera.position.z = 40;
    // Live model visibility is sampled every fifteenth frame.
    await act(async () => { for (let i = 2; i <= 16; i++) root.getState().advance(i, false); });
    assert.deepEqual(calls, urls, "the approach gets the real home before the driveway");
    assert.ok(scene.getObjectByName("prefab-" + home.id).getObjectByName("walls"));
  } finally {
    await act(async () => { renderer.unmount(); });
    await vite.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
