import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { createServer } from "vite";

test("live roads use measured opaque geometry until the visual LOD arrives", async t => {
  // Exercise LayoutInstances, the real road catalog, Suspense and AssetBoundary.
  // Only the model response is controlled. No private road GLBs are required.
  const pending = Promise.withResolvers();
  const missing = new Error("road fixture unavailable");
  const requests = [];
  let source;
  globalThis.__roadFixture = url => {
    requests.push(url);
    if (!source) throw pending.promise;
    if (source === missing) throw missing;
    return { scene: source };
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const vite = await createServer({ appType: "custom", logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{ name: "road-fixture", enforce: "pre",
      resolveId(id) { if (id.endsWith("/assets/useAssetGLTF")) return "\0road-fixture"; },
      load(id) { if (id === "\0road-fixture") return "export const useAssetGLTF = globalThis.__roadFixture;"; },
    }],
  });
  extend(THREE);
  // Fiber captures its error reporter when the root is created.
  const caught = [];
  const errors = t.mock.method(console, "error", error => caught.push(error));
  const root = createRoot(new EventTarget());
  errors.mock.restore();
  const visual = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
  visual.material.name = "asphalt_01";
  try {
    const { LayoutInstances } = await vite.ssrLoadModule("/src/worldBuilder/scene/LayoutMeshes.tsx");
    const { roadAsset, newRoad } = await vite.ssrLoadModule("/src/worldBuilder/roads/roadCatalog.ts");
    const asset = roadAsset("road_wide"), road = newRoad(asset);
    road.variant.left = false;
    road.collision.paving = false;
    const item = { id: "test-road", piece: "road", size: asset.size, position: [2, 0, 3], yaw: 45,
      solid: true, parts: [], road };
    await root.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store;
    async function render(props, placement = item) {
      await act(async () => { store = root.render(h(LayoutInstances, { objects: [placement], ...props })); });
    }
    function meshes() {
      const result = [];
      store.getState().scene.getObjectByName("road-test-road").traverseVisible(o => { if (o.isMesh) result.push(o); });
      return result;
    }
    function checkFallback() {
      const draws = meshes();
      assert.deepEqual(draws.map(o => o.name).sort(), ["road-fallback-right-curb", "road-fallback-surface"]);
      for (const { material } of draws) {
        assert.equal(material.roughness, 1);
        assert.equal(material.wireframe, false);
        assert.equal(material.transparent, false);
        assert.equal(material.opacity, 1);
        assert.equal(material.depthTest, true);
        assert.equal(material.depthWrite, true);
        assert.equal(material.side, THREE.DoubleSide);
      }
      return draws.find(o => o.name === "road-fallback-surface").geometry;
    }

    await render({ live: true });
    assert.equal(requests.length, 0, "auto LOD has not been selected yet");
    const geometry = checkFallback();
    const asphalt = meshes().find(o => o.name === "road-fallback-surface").material;
    const surface = asset.colliders.find(c => c.role === "surface");
    assert.deepEqual([...geometry.index.array], surface.indices.flat());
    assert.deepEqual(geometry.attributes.position.array, new Float32Array(
      surface.vertices.flatMap(v => v.map((n, i) => n / asset.size[i]))));
    await act(async () => { store.getState().advance(.1, false); });
    assert(requests.length > 0, "the chosen visual LOD suspended");
    assert.equal(checkFallback(), geometry);
    await act(async () => { source = new THREE.Group().add(visual); pending.resolve(); });
    assert.deepEqual(meshes().map(o => o.name), ["road-visual-surface"]);
    assert.equal(meshes()[0].material, visual.material);

    // A different LOD can fail after an earlier one succeeded.
    source = missing;
    const failed = { ...item, road: { ...road, lod: 2 } };
    await render({ live: true }, failed);
    assert(caught.includes(missing), "the real asset boundary caught the failed request");
    assert.equal(requests.at(-1), asset.lods[2].url);
    assert.equal(checkFallback(), geometry);
    await render({ live: true }, { ...failed, solid: false });
    assert.equal(meshes().length, 0, "a non-solid placement has no fallback collider");

    for (const props of [{}, { live: true, collisionOnly: true, wireframe: true }]) {
      await render(props, failed);
      const diagnostic = meshes();
      assert.deepEqual(diagnostic.map(o => o.name).sort(), ["road-collision-right-curb", "road-collision-surface"]);
      assert(diagnostic.every(o => o.material.wireframe && !o.material.depthTest));
      assert.equal(diagnostic.find(o => o.name === "road-collision-surface").geometry, geometry);
    }
    await render({ live: true, collisionOnly: true, wireframe: false });
    assert(meshes().some(o => o.name === "road-collision-surface" && !o.material.wireframe));

    // HarborStreet splits a long authored street into independently streamed
    // modules. Both should reuse the same catalog resources before LOD choice.
    const street = { ...item, piece: "coastal-road", road: undefined, size: [180, .25, 14] };
    for (const live of [true, false, true]) {
      await render({ live }, street);
      const segments = [];
      store.getState().scene.traverseVisible(o => { if (o.isMesh && o.name.startsWith("road-")) segments.push(o); });
      assert.equal(segments.length, 2);
      for (const segment of segments) {
        assert.equal(segment.name, live ? "road-fallback-surface" : "road-collision-surface");
        assert.equal(segment.geometry, geometry);
        if (live) assert.equal(segment.material, asphalt);
        else assert.equal(segment.material.wireframe, true);
      }
    }
    assert(caught.every(error => error === missing), "no unexpected render errors");
  } finally {
    await act(async () => root.unmount());
    await vite.close();
    visual.geometry.dispose();
    visual.material.dispose();
    delete globalThis.__roadFixture;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
