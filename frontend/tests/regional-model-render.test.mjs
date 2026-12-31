import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { act, createElement as h, Fragment, StrictMode } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import * as THREE from "three";
import { syntheticDependency, syntheticRegionalGlb } from "./helpers/regionalModelGlb.mjs";

// Structural R3F evidence uses public synthetic triangles through the actual
// parser and road/building draw components. The separate private-model browser
// gate owns exact-export WebGL pixels; this is not phone performance evidence.
test("prepared regional road and building meshes bypass quality proxies and retain the exact committed resources", { timeout: 30_000 }, async () => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), frames = new Map();
  let frameId = 0, unexpectedFetches = 0, vite, renderer, root, roadLease, cafeLease;
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: () => { unexpectedFetches++; throw Error("The retained renderer must not load a URL."); },
    requestAnimationFrame: callback => { const id = ++frameId; frames.set(id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    vite = await createServer({ appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { createRegionalModelPool, parseRegionalModel } = await load("world/regionalPreparedModels.ts");
    const { RegionalModelContext, regionalModelsCommitted } = await load("world/regionalModelContext.tsx");
    const { ModelInstances } = await load("worldBuilder/models/ModelMeshes.tsx");
    const { RoadInstances } = await load("worldBuilder/roads/RoadMeshes.tsx");
    const { useEditorPreferences } = await load("worldBuilder/state/editorPreferences.ts");
    const { useRenderSettingsStore } = await load("store/presentation/renderSettingsStore.ts");
    const { observeRegionalRenderedFrame } = await load("world/regionalRenderedFrame.ts");
    useEditorPreferences.setState({ detail: "low" }); useRenderSettingsStore.setState({ cityQuality: "fast" });
    const fixture = JSON.parse(await readFile(new URL("./fixtures/regional-model-contract.json", import.meta.url), "utf8"));
    const bytes = syntheticRegionalGlb();
    let loads = 0, parses = 0, roadDisposals = 0, cafeDisposals = 0;
    const pool = createRegionalModelPool({ load: async () => { loads++; return bytes; }, resolveUrl: url => url,
      parse: async (...args) => {
        parses++;
        const parsed = await parseRegionalModel(...args);
        return { ...parsed, dispose: () => {
          if (parsed.kind === "road") roadDisposals++; else cafeDisposals++;
          parsed.dispose();
        } };
      } });
    const getDependency = kind => syntheticDependency(fixture.regional_manifest.asset_dependencies.find(asset => asset.kind === kind), bytes);
    [roadLease, cafeLease] = await Promise.all([
      pool.acquire(getDependency("road"), new AbortController().signal),
      pool.acquire(getDependency("model"), new AbortController().signal),
    ]);
    const objects = fixture.authored_layout.objects.filter(item => item.road || item.model);
    const resources = new Map(objects.map(item => [item.id, item.road ? roadLease.resource : cafeLease.resource]));
    const committed = new Map(), context = { resources, committed };
    assert.equal(regionalModelsCommitted(resources, committed), false);
    const canvas = document.querySelector("canvas");
    extend(THREE); renderer = createRoot(canvas);
    let draw = true, target = null;
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render(scene, camera) { if (draw) scene.onAfterRender(this, scene, camera); },
        getRenderTarget: () => target, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    const render = (items, collisionOnly = false, current = context) => act(async () => {
      root = renderer.render(h(StrictMode, null, h(RegionalModelContext.Provider, { value: current }, h(Fragment, null,
        h(ModelInstances, { objects: items, exclude: null, wireframe: false, collisionOnly }),
        h(RoadInstances, { objects: items, exclude: null, wireframe: false, collisionOnly, live: true })))));
    });
    await render(objects, true);
    assert.equal(regionalModelsCommitted(resources, committed), false, "collision proxies cannot commit a prepared model's visual identity");
    assert.equal(pool.snapshot().owners, 2);
    await render(objects);
    assert.equal(regionalModelsCommitted(resources, committed), true);
    assert.equal(pool.snapshot().owners, 6, "two sector leases plus four committed placements share two parsed resources");
    assert.equal(loads, 2); assert.equal(parses, 2); assert.equal(unexpectedFetches, 0);
    const scene = root.getState().scene;
    const road = scene.getObjectByName("road-u4-model-road-west"), cafe = scene.getObjectByName("prefab-u4-model-cafe-a");
    assert(road && cafe, "city batching must not omit the prepared regional building");
    const meshes = parent => { const found = []; parent.traverse(node => { if (node.isMesh) found.push(node); }); return found; };
    for (const [parent, resource, prefix] of [[road, roadLease.resource, "road-visual-"], [cafe, cafeLease.resource, "prefab-visual-"]]) {
      const drawn = meshes(parent); assert(drawn.length > 0);
      assert(drawn.every(mesh => mesh.name.startsWith(prefix)), "low detail still draws the verified dependency rather than a proxy");
      assert(drawn.every(mesh => resource.draws.some(draw => draw.geometry === mesh.geometry && draw.material === mesh.material)),
        "the renderer uses the exact retained draw resources, without a second parse");
    }
    let presented = 0;
    const state = root.getState();
    const stop = observeRegionalRenderedFrame(scene, state.gl, () => state.camera, () => {
      if (regionalModelsCommitted(resources, committed)) presented++;
    });
    const advance = () => act(async () => { root.getState().advance(performance.now(), false); });
    draw = false; await advance(); assert.equal(presented, 0);
    draw = true; target = {}; await advance(); assert.equal(presented, 0);
    target = null; await advance(); assert.equal(presented, 1);
    roadLease.release(); cafeLease.release();
    assert.equal(pool.snapshot().owners, 4);
    assert.equal(roadDisposals, 0); assert.equal(cafeDisposals, 0);
    await advance(); assert.equal(presented, 2, "a previously committed frame remains safe until React unmounts it");
    await render([], false, { resources: new Map(), committed });
    assert.equal(committed.size, 0);
    assert.equal(regionalModelsCommitted(resources, committed), false, "old identities cannot satisfy a later commit");
    await advance(); assert.equal(presented, 2);
    assert.equal(roadDisposals, 1); assert.equal(cafeDisposals, 1);
    assert.equal(pool.snapshot().entries, 0); assert.equal(unexpectedFetches, 0);
    stop();
  } finally {
    if (renderer) await act(async () => { renderer.unmount(); });
    roadLease?.release(); cafeLease?.release();
    await vite?.close(); dom.window.close();
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
  }
});
