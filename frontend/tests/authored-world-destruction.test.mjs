import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { act, createElement as h } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { WebGLAttributes } from "three/src/renderers/webgl/WebGLAttributes.js";

// Match Vite SSR's Three/Fiber instances so instrumentation observes the actual
// production meshes, including constructor writes and R3F disposal events.
const require = createRequire(import.meta.url);
const THREE = require("three");
const { createRoot, extend } = require("@react-three/fiber");

// Run Three's real first-upload/range-merge/update code against a CPU-backed GL
// buffer. This verifies upload size and resulting contents without GPU timing.
function bufferFixture() {
  const calls = [];
  let bound;
  const gl = {
    ARRAY_BUFFER: 34962, FLOAT: 5126,
    createBuffer: () => ({ data: null }),
    bindBuffer(_target, buffer) { bound = buffer; },
    bufferData(_target, array) {
      bound.data = array.slice(); calls.push({ kind: "data", offset: 0, count: array.length });
    },
    bufferSubData(_target, offset, array, start = 0, count = array.length) {
      bound.data.set(array.subarray(start, start + count), offset / array.BYTES_PER_ELEMENT);
      calls.push({ kind: "sub", offset, count });
    },
  };
  const attributes = WebGLAttributes(gl);
  return {
    upload(attribute) { calls.length = 0; attributes.update(attribute, gl.ARRAY_BUFFER); return calls.slice(); },
    contents: () => bound.data.slice(),
  };
}

test("authored destruction updates existing slots without rebuilding the world", async t => {
  const dom = new JSDOM("<canvas></canvas>", { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  const fixtureRelease = { id: "authored-batch-fixture", paths: {} };
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    __authoredBatchAssetRelease: fixtureRelease,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const localPreview = process.env.AVENSKY_LOCAL_HUB_PREVIEW;
  process.env.AVENSKY_LOCAL_HUB_PREVIEW = "1";
  // Private GLBs are independent of the generic authored
  // batches under test. Keep AuthoredWorld, LayoutInstances and real Three/R3F.
  const omitted = { RoadMeshes: ["RoadInstances", "RoadModel"],
    ModelMeshes: ["ModelInstances", "ModelMesh"], VehicleProps: ["VehicleInstances", "VehicleMesh"],
    KitMesh: ["KitInstances", "KitMesh"], WorldAtmosphere: ["WorldAtmosphere"], TireSpray: ["TireSpray"] };
  let vite, renderer;
  const originalSetMatrix = THREE.InstancedMesh.prototype.setMatrixAt;
  const originalSetColor = THREE.InstancedMesh.prototype.setColorAt;
  try {
    vite = await createServer({ mode: "staging", server: { middlewareMode: true, hmr: false, ws: false },
      appType: "custom", logLevel: "error",
      define: { __STAGING_ASSET_RELEASE__: "globalThis.__authoredBatchAssetRelease" },
      plugins: [{ name: "authored-batch-fixture", enforce: "pre",
        resolveId(id) { const name = id.split("/").at(-1); if (omitted[name]) return "\0authored-fixture:" + name; },
        load(id) { if (id.startsWith("\0authored-fixture:")) return omitted[id.slice(18)]
          .map(name => `export const ${name} = () => null;`).join("\n"); },
      }] });
    const { createInstanceVisibility, createVisibleItemsSelector } = await vite.ssrLoadModule("/src/worldBuilder/scene/instanceVisibility.ts");
    await t.test("hiding a compound object preserves resources, bounds, colors and exact restoration", () => {
      const geometry = new THREE.BoxGeometry();
      const material = new THREE.MeshBasicMaterial();
      const mesh = new THREE.InstancedMesh(geometry, material, 4);
      const original = new THREE.Matrix4();
      for (let i = 0; i < mesh.count; i++) {
        original.makeRotationY(i * .2).setPosition(i * 4, 2, 0);
        mesh.setMatrixAt(i, original);
        mesh.setColorAt(i, new THREE.Color(i % 2 ? "red" : "blue"));
      }
      mesh.computeBoundingSphere(); mesh.computeBoundingBox(); mesh.updateMatrixWorld(true);
      const matrixBuffer = mesh.instanceMatrix;
      const matrices = mesh.instanceMatrix.array.slice();
      const colors = mesh.instanceColor.array.slice();
      const sphere = mesh.boundingSphere.clone(), box = mesh.boundingBox.clone();
      const visibility = createInstanceVisibility(mesh, ["rail", "lamp", "rail", "deck"]);
      const hit = index => new THREE.Raycaster(new THREE.Vector3(index * 4, 2, 8), new THREE.Vector3(0, 0, -1))
        .intersectObject(mesh).some(result => result.instanceId === index);
      assert.deepEqual([0, 1, 2, 3].map(hit), [true, true, true, true]);
      assert.equal(visibility.setHidden(new Set(["rail", "not-in-this-batch"])), 2);
      assert.deepEqual([0, 1, 2, 3].map(hit), [false, true, false, true], "collapsed slots cannot intercept selection rays");
      assert.equal(mesh.instanceMatrix, matrixBuffer);
      assert.equal(mesh.geometry, geometry); assert.equal(mesh.material, material);
      assert.deepEqual(mesh.instanceColor.array, colors);
      assert(mesh.boundingSphere.equals(sphere), "keep the original conservative culling bound");
      assert(mesh.boundingBox.equals(box));
      assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 16 }, { start: 32, count: 16 }]);
      const version = mesh.instanceMatrix.version;
      assert.equal(visibility.setHidden(new Set(["rail", "another-unrelated-id"])), 0);
      assert.equal(mesh.instanceMatrix.version, version, "unchanged hidden slots trigger no buffer upload");
      assert.equal(visibility.setHidden(new Set(["rail", "lamp", "deck"])), 2);
      assert.equal(mesh.visible, false, "a fully destroyed batch does not draw");
      assert.equal(visibility.setHidden(), 4);
      assert.equal(mesh.visible, true);
      assert.deepEqual(mesh.instanceMatrix.array, matrices, "repair restores exact Float32 authored transforms");
      assert.deepEqual([0, 1, 2, 3].map(hit), [true, true, true, true]);
      mesh.dispose(); geometry.dispose(); material.dispose();
    });
    await t.test("unrelated destruction keeps subgroup inputs stable and real edits invalidate them", () => {
      const select = createVisibleItemsSelector();
      const first = { id: "lamp" }, second = { id: "water" };
      const objects = [first, second];
      assert.equal(select(objects), objects);
      assert.equal(select(objects, new Set(["rail"])), objects);
      const hidden = select(objects, new Set(["lamp"]));
      assert.deepEqual(hidden, [second]);
      assert.equal(select(objects, new Set(["lamp", "rail"])), hidden);
      const edited = { ...second, position: [2, 0, 0] };
      const changed = select([first, edited], new Set(["lamp"]));
      assert.deepEqual(changed, [edited]); assert.notEqual(changed, hidden);
      assert.equal(select(objects, new Set()), objects, "repair returns the full stable authored input");
    });

    const { AuthoredWorld } = await vite.ssrLoadModule("/src/world/AuthoredWorld.tsx");
    const { LayoutInstances } = await vite.ssrLoadModule("/src/worldBuilder/scene/LayoutMeshes.tsx");
    const { useNetworkStore: network } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    const { useWorldStore: world } = await vite.ssrLoadModule("/src/store/world/worldStore.ts");
    const map = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/harbor_gate_colliders.json", import.meta.url)));
    const layout = map.authored_layout;
    world.setState({ map });
    network.setState({ connected: true, playerId: "driver", room_id: 1,
      snapshot: { tick: 1, entities: [], asset_health: {} } });
    const canvas = document.querySelector("canvas");
    extend(THREE); renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    let store;
    await act(async () => { store = renderer.render(h(AuthoredWorld, { layout, mode: "geometry", cell: map.cell, surface: map.surface.road_y })); });
    const batches = () => { const entries = []; store.getState().scene.traverse(object => { if (object.isInstancedMesh) entries.push(object); }); return entries; };
    let writes = 0, colorWrites = 0, disposed = 0, tick = 1;
    THREE.InstancedMesh.prototype.setMatrixAt = function (...args) { writes++; return originalSetMatrix.apply(this, args); };
    THREE.InstancedMesh.prototype.setColorAt = function (...args) { colorWrites++; return originalSetColor.apply(this, args); };
    const publish = async asset_health => { writes = 0; await act(async () => network.setState({ snapshot: { tick: ++tick, entities: [], asset_health } })); return writes; };
    await t.test("Harbor Gate destruction writes one collider slot and keeps every other batch alive", async () => {
      const before = batches();
      assert.equal(before.length, 2, "fixture exercises the real box and sloped-deck batches");
      const [boxes, decks] = before.sort((a, b) => b.count - a.count);
      assert(boxes.count > 1000, "installed Harbor Gate exercises a large shared batch");
      const matrix = boxes.instanceMatrix, colors = boxes.instanceColor;
      const originalMatrices = matrix.array.slice(), originalColors = colors.array.slice();
      const deckVersion = decks.instanceMatrix.version;
      const sphere = boxes.boundingSphere.clone();
      for (const mesh of before) mesh.addEventListener("dispose", () => disposed++);
      const gpu = bufferFixture();
      assert.deepEqual(gpu.upload(matrix), [{ kind: "data", offset: 0, count: boxes.count * 16 }]);
      assert.deepEqual(matrix.updateRanges, [], "the first bufferData callback acknowledges the full initial range");
      assert.equal(await publish({ "harbor-38": 0 }), 1, "only the guardrail's solid part changes");
      assert.deepEqual(batches(), before, "no InstancedMesh replacement");
      assert.equal(disposed, 0); assert.equal(boxes.instanceMatrix, matrix); assert.equal(boxes.instanceColor, colors);
      assert.deepEqual(colors.array, originalColors);
      assert.equal(decks.instanceMatrix.version, deckVersion, "unchanged deck buffer is not uploaded again");
      assert(boxes.boundingSphere.equals(sphere));
      let changed = 0;
      for (let slot = 0; slot < boxes.count; slot++) {
        if (originalMatrices.slice(slot * 16, slot * 16 + 16).some((v, i) => v !== matrix.array[slot * 16 + i])) changed++;
      }
      assert.equal(changed, 1);
      assert.equal(matrix.updateRanges.length, 1);
      assert.equal(matrix.updateRanges[0].count, 16, "only the changed matrix is queued for upload");
      const offset = matrix.updateRanges[0].start * matrix.array.BYTES_PER_ELEMENT;
      assert.deepEqual(gpu.upload(matrix), [{ kind: "sub", offset, count: 16 }], "the first impact uploads only 16 floats");
      assert.deepEqual(gpu.contents(), matrix.array);
      assert.deepEqual(matrix.updateRanges, []);
      assert.equal(await publish({ "harbor-38": 0, "harbor-39": 12 }), 0, "nonfatal damage does not change visual membership");
      assert.equal(await publish({ "harbor-38": 0, "absent-from-layout": 0 }), 0);
      assert.deepEqual(gpu.upload(matrix), [], "unchanged visual membership produces no GL update");
      assert.equal(await publish({}), 1, "repair restores only the changed slot");
      assert.deepEqual(matrix.array, originalMatrices);
      assert.deepEqual(gpu.upload(matrix), [{ kind: "sub", offset, count: 16 }]);
      assert.deepEqual(gpu.contents(), originalMatrices);
      assert.equal(disposed, 0);
      t.diagnostic(`Harbor Gate: ${layout.objects.length} objects; ${boxes.count} box slots; 1 write, 0 mesh disposals per destroyed/restored guardrail; unchanged ${decks.count}-slot deck batch.`);
    });
    await t.test("editor callers without hidden IDs keep authored edits and exclusion behavior", async () => {
      const rail = layout.objects.find(item => item.id === "harbor-38");
      const first = { ...rail, id: "editor-a", position: [0, 0, 0] };
      const second = { ...rail, id: "editor-b", position: [10, 0, 0] };
      const hiddenIds = new Set([first.id]);
      await act(async () => renderer.render(h(LayoutInstances, { objects: [first, second], hiddenIds, collisionOnly: true })));
      assert.equal(batches()[0].count, 2);
      const initial = batches()[0].instanceMatrix.array.slice();
      const gpu = bufferFixture();
      assert.deepEqual(gpu.upload(batches()[0].instanceMatrix), [{ kind: "data", offset: 0, count: 32 }]);
      assert.deepEqual(batches()[0].instanceMatrix.updateRanges, []);
      const moved = { ...second, position: [20, 0, 0] };
      await act(async () => renderer.render(h(LayoutInstances, { objects: [first, moved], hiddenIds, collisionOnly: true })));
      assert.equal(batches()[0].count, 2);
      assert.notDeepEqual(batches()[0].instanceMatrix.array, initial, "same-size authored edits refresh transforms");
      assert(batches()[0].instanceMatrix.updateRanges.some(range => range.start === 0 && range.count === 32),
        "the full edit upload stays pending alongside the hidden-slot update");
      assert.deepEqual(gpu.upload(batches()[0].instanceMatrix), [{ kind: "sub", offset: 0, count: 32 }],
        "same-size edits upload all transforms, including the moved visible object");
      assert.deepEqual(gpu.contents(), batches()[0].instanceMatrix.array);
      assert.deepEqual(batches()[0].instanceMatrix.updateRanges, []);
      await act(async () => renderer.render(h(LayoutInstances, { objects: [first, moved], collisionOnly: true })));
      assert(batches()[0].instanceMatrix.array[0] !== 0, "editor without hidden IDs restores ordinary authored rendering");
      await act(async () => renderer.render(h(LayoutInstances, { objects: [first, moved], exclude: first.id, collisionOnly: true })));
      assert.equal(batches()[0].count, 1, "selected editor object is excluded normally");
    });
    await t.test("hiding a mooring bank removes its hulls and unrelated damage retains them", async () => {
      const atlas = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/blocks/binational_practice_colliders.json", import.meta.url)));
      const bank = atlas.authored_layout.objects.find(o => o.piece.startsWith("stage-berth-bank-"));
      const { bankBoats } = await vite.ssrLoadModule("/src/worldBuilder/generation/marinaBoatBank.ts");
      const hulls = bankBoats(bank);
      const positions = hulls.map(hull => new THREE.Vector3(...hull.position));
      const ordinary = { ...bank, id: "test-floor", piece: "floor", position: [0,0,0], yaw: 0, size: [4,.25,4],
        parts: [{ shape: "box", position: [0,.5,0], size: [1,1,1] }] };
      const objects = [bank, ordinary];
      const render = hiddenIds => act(async () => {
        renderer.render(h(LayoutInstances, { objects, hiddenIds, live: true }));
      });
      const boats = () => {
        const ids = [];
        store.getState().scene.traverse(node => {
          if (!node.isGroup || !positions.some(position => node.position.equals(position))) return;
          const buffers = [];
          node.traverse(part => {
            if (part.isInstancedMesh) buffers.push([part.uuid, part.instanceMatrix.version]);
          });
          ids.push([node.uuid, buffers]);
        });
        return ids;
      };
      await render();
      const initial = boats();
      assert.equal(initial.length, hulls.length);
      assert(initial.every(([,buffers]) => buffers.length), "every berth has a drawn proxy");
      await render(new Set([ordinary.id]));
      assert.deepEqual(boats(), initial, "unrelated damage retains every hull node and matrix buffer");
      await render(new Set([ordinary.id, bank.id]));
      assert.deepEqual(boats(), [], "all hulls disappear with their owning bank");
      await render(new Set([ordinary.id]));
      assert.equal(boats().length, hulls.length, "repair restores every berth");
    });
    await t.test("fitted Harbor fences keep their batch and upload only the hit or repaired panel", async t => {
      const { useFenceStatus } = await vite.ssrLoadModule("/src/worldBuilder/fences/privateKit.ts");
      const { railObjects } = await vite.ssrLoadModule("/src/worldBuilder/fences/railRuns.ts");
      // Keep the installed panel transforms and live snapshot path. Only the
      // optional local art is stand-in geometry, isolated from other scenery.
      const rails = railObjects(layout.objects).filter(item => item.piece === "highway-guardrail");
      const geometry = new THREE.BoxGeometry(), texture = new THREE.Texture();
      const kit = { shapes: new Map([["highway-guardrail", geometry]]), texture };
      const render = objects => renderer.render(h(AuthoredWorld, { layout: { ...layout, objects },
        mode: "glb", tileX: 0, tileZ: 0, cell: map.cell, surface: map.surface.road_y }));
      const fitted = () => batches().find(mesh => mesh.geometry === geometry);
      try {
        await act(async () => { useFenceStatus.setState({ kit }); render(rails); });
        const mesh = fitted(), matrix = mesh.instanceMatrix, original = matrix.array.slice();
        const bounds = mesh.boundingSphere.clone(), gpu = bufferFixture();
        assert(mesh.count > 1000 && mesh.count === rails.length);
        const slot = rails.findIndex(item => item.id === "harbor-40-4");
        assert(slot > 0, "exercise a nonzero panel offset");
        const hit = { [rails[slot].id]: 0 };
        const patch = [{ kind: "sub", offset: slot * 16 * Float32Array.BYTES_PER_ELEMENT, count: 16 }];
        let disposals = 0;
        mesh.addEventListener("dispose", () => disposals++);
        assert.deepEqual(gpu.upload(matrix), [{ kind: "data", offset: 0, count: original.length }]);
        const changed = await publish(hit);
        t.diagnostic(`Fitted Harbor rails: ${mesh.count} → ${fitted().count} slots, matrix writes = ${changed}, disposals = ${disposals} on impact.`);
        assert.equal(changed, 1);
        assert.equal(fitted().uuid, mesh.uuid);
        assert.equal(fitted().instanceMatrix, matrix);
        assert(mesh.boundingSphere.equals(bounds));
        const collapsed = original.slice();
        collapsed.fill(0, slot * 16, slot * 16 + 12);
        assert.deepEqual(matrix.array, collapsed);
        assert.deepEqual(gpu.upload(matrix), patch);
        assert.deepEqual(gpu.contents(), collapsed);
        assert.equal(await publish({ ...hit, "unknown-asset": 0 }), 0);
        assert.deepEqual(gpu.upload(matrix), []);
        assert.equal(await publish({}), 1);
        assert.deepEqual(gpu.upload(matrix), patch);
        assert.deepEqual(gpu.contents(), original);
        assert.equal(disposals, 0);

        // A same-count layout edit must upload the moved neighbor too, even
        // when the hidden panel gets another queued update in the same commit.
        await publish(hit);
        gpu.upload(matrix);
        const moved = rails.slice();
        moved[0] = { ...rails[0], position: [17, 1, 20] };
        await act(async () => { render(moved); });
        assert.equal(fitted().uuid, mesh.uuid);
        assert.equal(matrix.array[12], 17);
        assert.equal(matrix.array[slot * 16 + 5], 0);
        assert.deepEqual(gpu.upload(matrix), [{ kind: "sub", offset: 0, count: original.length }]);
        assert.deepEqual(gpu.contents(), matrix.array);
        assert.equal(await publish({}), 1);
        assert.deepEqual(gpu.upload(matrix), patch);
        assert.deepEqual(gpu.contents(), matrix.array);
        assert.equal(disposals, 0);
      } finally {
        await act(async () => { renderer.render(null); });
        useFenceStatus.setState({ kit: null });
        texture.dispose(); geometry.dispose();
      }
    });
    await t.test("installed Harbor parking landmarks reach CityScene once in every visible driving mode", async () => {
      const { CityScene } = await vite.ssrLoadModule("/src/world/CityScene.tsx");
      const { fittedLayout } = await vite.ssrLoadModule("/src/world/fittedLayout.ts");
      const { useRenderSettingsStore: graphics } = await vite.ssrLoadModule("/src/store/presentation/renderSettingsStore.ts");
      const { stagingSceneryFor } = await vite.ssrLoadModule("/src/worldBuilder/props/stagingScenery.ts");
      const { assetUrl } = await vite.ssrLoadModule("/src/assets/runtimeAssets.ts");
      const signs = JSON.parse(await readFile(new URL("../../avenlab-server/src/assets/harbor-parking-signs.json", import.meta.url), "utf8"));
      const source = process.env.AVENSKY_TOW_MAP_FIXTURE;
      const district = JSON.parse(await readFile(source || new URL("../../avenlab-server/src/assets/blocks/harbor_loop_colliders.json", import.meta.url), "utf8"));
      if (!source) district.authored_layout.objects.push(...signs);
      const allObjects = fittedLayout(district.authored_layout).objects;
      const objects = allObjects.filter(o => signs.some(sign => sign.id === o.id));
      assert.deepEqual(objects.map(o => o.id).sort(), signs.map(o => o.id).sort());
      // Render this surveyed layer through the normal map store, single-tile city and
      // authored renderer. Other scenery and private model bytes are unrelated to this check.
      const hydrated = { ...district, visuals:[], chunks:[{x:0,z:0,origin:[0,0,0]}], collider_chunks:[],
        authored_layout:{...district.authored_layout,objects} };
      const definition = stagingSceneryFor("stage-prop-152");
      assert.equal(definition.label, "Fire hydrant"); assert.equal(definition.node, 152);
      const url = definition.urls[0];
      fixtureRelease.paths[url] = true;
      // A decoded GLTF with a decoy mesh exercises node selection, geometry
      // cloning and authored transforms without copying private art into tests.
      const { GLTFLoader } = require("three-stdlib");
      const { preload, clear } = require("suspend-react");
      const art = new THREE.Group(), associations = new Map();
      for (const index of [0,152]) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.1), new THREE.MeshBasicMaterial());
        mesh.name = "Parking fixture " + index; mesh.position.fromArray(definition.origin);
        art.add(mesh); associations.set(mesh,{nodes:index});
      }
      // Vite SSR imports the same ESM vectors used by the game component.
      // Pair its Group with them for this render (the outer CPU fixture uses CJS Three).
      extend({ Group: (await import("three")).Group });
      const key = [GLTFLoader, assetUrl(url)];
      preload(async () => [{scene:art, animations:[], parser:{associations}}], key);
      await Promise.resolve();
      try {
        for (const mode of ["collider","geometry","glb","hybrid","hidden"]) {
          await act(async () => {
            world.getState().setMap(hydrated);
            graphics.setState({environmentMode:mode,cityQuality:"original",chunkOverrides:{}});
            renderer.render(h(CityScene));
          });
          const scene = store.getState().scene;
          scene.updateMatrixWorld(true);
          const curbHits = [], hydrantHits = [], boxHydrants = [], decoys = [];
          scene.traverse(node => {
            if (node.name === "Parking fixture 0") decoys.push(node);
            if (node.name === "Parking fixture 152") {
              const p = node.getWorldPosition(new THREE.Vector3());
              hydrantHits.push(objects.find(o => o.piece === "stage-prop-152" && p.distanceTo(new THREE.Vector3(...o.position)) < .01)?.id);
            }
            if (!node.isInstancedMesh) return;
            for (let i = 0; i < node.count; i++) {
              const matrix = new THREE.Matrix4(); node.getMatrixAt(i,matrix);
              const p = new THREE.Vector3().setFromMatrixPosition(matrix.premultiply(node.matrixWorld));
              const item = objects.find(o => Math.hypot(p.x-o.position[0],p.z-o.position[2]) < .01);
              if (!item) continue;
              if (item.piece === "stage-prop-152") boxHydrants.push(item.id);
              else {
                const color = new THREE.Color(); node.getColorAt(i,color);
                assert.equal(color.getHexString(), item.color.slice(1));
                assert.equal(node.material.wireframe, false, "a red curb is visible as solid paint");
                curbHits.push(item.id);
              }
            }
          });
          assert.deepEqual(boxHydrants,[],mode + " duplicate hydrant boxes");
          assert.deepEqual(decoys,[],mode + " wrong private model node");
          for (const [kind,hits] of [["road-marking",curbHits],["stage-prop-152",hydrantHits]]) {
            assert.deepEqual(hits.sort(), mode === "hidden" ? [] : signs.filter(o => o.piece === kind).map(o => o.id).sort(), mode+" "+kind);
          }
        }
      } finally {
        extend({ Group: THREE.Group }); clear(key); delete fixtureRelease.paths[url];
        art.traverse(n => { if (n.isMesh) { n.geometry.dispose(); n.material.dispose(); } });
        await act(async () => world.getState().setMap(null));
      }
    });

    await t.test("fitted tunnels survive unrelated rail destruction and restore portable wall fallbacks when a span breaks", async () => {
      const { readTunnel, fitTunnel } = await vite.ssrLoadModule("/src/worldBuilder/tunnels/tunnelGeometry.ts");
      const { useStatus: tunnelStatus } = await vite.ssrLoadModule("/src/worldBuilder/tunnels/privateTunnel.ts");
      const { excavateRoute } = await vite.ssrLoadModule("/src/worldBuilder/generation/excavation.ts");
      const { emptyLayout } = await vite.ssrLoadModule("/src/worldBuilder/document/layoutDocument.ts");
      // Public synthetic triangles exercise the real loader hook and fitter;
      // no supplier OBJ, texture, private storage, or WebGL context is needed.
      const sample = ["v 0 0 -700", "v 100 80 -700", "v 50 110 -700",
        "g EntranceB", "f 1 2 3", "g StraightB", "f 1 2 3"].join("\n");
      const kit = { ...readTunnel(sample), style: "B", map: null };
      const { doc } = excavateRoute(emptyLayout("test"), {
        points: [[0, 0, 0], [0, 0, 28], [0, 0, 56]], kind: "tunnel",
        width: 9, height: 7, depth: 6, shoulder: 0, resolution: 2, rails: false, waterfall: false,
      });
      const rail = layout.objects.find(item => item.id === "harbor-38");
      doc.objects.push(rail);
      await act(async () => {
        world.setState({ map: null }); tunnelStatus.setState({ kit });
        network.setState({ snapshot: { tick: ++tick, entities: [], asset_health: {} } });
        renderer.render(h(AuthoredWorld, { layout: doc, mode: "glb", cell: [256, 256], surface: 0 }));
      });
      const fitted = () => store.getState().scene.getObjectByName("Fitted road tunnels");
      const originalTunnel = fitted(), originalGeometry = originalTunnel.geometry;
      const originalPositions = originalGeometry.attributes.position.array.slice();
      const sourceFit = fitTunnel(kit, doc.objects);
      assert.equal(sourceFit.ends.length, 2);
      assert.deepEqual(originalPositions, sourceFit.geometry.attributes.position.array,
        "the relevant subgroup retains full-layout neighbor joins and end caps");
      sourceFit.geometry.dispose();
      let tunnelDisposals = 0;
      originalGeometry.addEventListener("dispose", () => tunnelDisposals++);
      const originalBatch = batches()[0];
      assert.equal(originalBatch.count, 6, "two road floors and four rail parts; fitted lining replaces walls and roofs");
      assert.equal(await publish({ [rail.id]: 0 }), 4);
      assert.equal(fitted(), originalTunnel); assert.equal(fitted().geometry, originalGeometry);
      assert.equal(batches()[0], originalBatch);
      assert.equal(tunnelDisposals, 0, "unrelated destruction never refits or disposes tunnel geometry");
      assert.deepEqual(fitted().geometry.attributes.position.array, originalPositions);

      const roof = doc.objects.find(item => item.piece === "excavated-tunnel-roof");
      await publish({ [rail.id]: 0, [roof.id]: 0 });
      assert.equal(fitted(), originalTunnel, "the tunnel renderer keeps its owner when a neighboring span remains");
      assert.notEqual(fitted().geometry, originalGeometry);
      assert.equal(tunnelDisposals, 1, "a real tunnel-part change releases the old fitted geometry");
      const brokenFit = fitTunnel(kit, doc.objects.filter(item => item.id !== rail.id && item.id !== roof.id));
      assert.equal(brokenFit.ends.length, 1);
      assert.deepEqual(fitted().geometry.attributes.position.array, brokenFit.geometry.attributes.position.array);
      brokenFit.geometry.dispose();
      assert.equal(batches()[0].count, 9, "the broken span restores its three portable slots before applying destruction");
      const transform = new THREE.Matrix4();
      let visibleParts = 0;
      for (let i = 0; i < batches()[0].count; i++) {
        batches()[0].getMatrixAt(i, transform);
        if (transform.determinant() !== 0) visibleParts++;
      }
      assert.equal(visibleParts, 4, "both floors and the broken span's surviving walls remain; its destroyed roof stays hidden");
      await publish({ [rail.id]: 0 });
      assert.deepEqual(fitted().geometry.attributes.position.array, originalPositions, "repair restores the same joined tunnel shape");
      assert.equal(batches()[0].count, 6);
      const repairedGeometry = fitted().geometry;
      assert.equal(await publish({}), 4);
      assert.equal(fitted().geometry, repairedGeometry, "repairing a rail also leaves tunnel fitting untouched");
    });
    await t.test("the first recovery-camera LOD crossing changes only the transferred building's proxy slots", async () => {
      const { assetAvailable } = await vite.ssrLoadModule("/src/assets/runtimeAssets.ts");
      const { HARBOR_FACADES } = await vite.ssrLoadModule("/src/world/props/HarborStructures.tsx");
      assert.equal(assetAvailable(HARBOR_FACADES), false, "exercise the installed-release proxy fallback without private model requests");
      const buildings = layout.objects.filter(item => item.piece === "coastal-building");
      const ids = buildings.flatMap(item => item.parts.map(() => item.id));
      const target = buildings.find(item => item.id === "harbor-16");
      const transferred = new Set(ids.flatMap((id, index) => id === target.id ? [index] : []));
      assert.equal(transferred.size, 15);
      // These are the real first-person and first recovery camera positions
      // captured in the cold-death browser audit, not a pre-settled LOD fixture.
      const seated = [-56.839999791, 1.430700652, -270.105361969];
      const recovery = [-54, 2.68, -252.6];
      const selected = [];
      const onSelect = id => selected.push(id);
      await act(async () => {
        world.setState({ map: null });
        store.getState().camera.position.fromArray(seated);
        renderer.render(h(LayoutInstances, { objects: buildings, onSelect }));
      });
      const proxies = batches();
      assert.equal(proxies.length, 2, "both authored proxy tiers are allocated before the first LOD sample");
      assert(proxies.every(mesh => mesh.count === ids.length));
      const matrix = new THREE.Matrix4();
      const visible = mesh => Array.from({ length: mesh.count }, (_, index) => {
        mesh.getMatrixAt(index, matrix); return matrix.determinant() !== 0;
      });
      const count = mesh => visible(mesh).filter(Boolean).length;
      assert.deepEqual(proxies.map(count), [609, 0]);
      let elapsed = 0;
      const sample = async position => act(async () => {
        store.getState().camera.position.fromArray(position);
        store.getState().advance(elapsed += .3, false);
        store.getState().scene.updateMatrixWorld(true);
      });
      await sample(seated);
      assert.deepEqual(proxies.map(count), [509, 100]);
      assert.deepEqual(batches(), proxies, "the first sample reuses the initially empty near tier");
      const resources = proxies.map(mesh => ({ mesh, geometry: mesh.geometry, material: mesh.material,
        matrix: mesh.instanceMatrix, color: mesh.instanceColor, colors: mesh.instanceColor.array.slice(),
        sphere: mesh.boundingSphere.clone(), gpu: bufferFixture() }));
      let resourceDisposals = 0;
      for (const resource of resources) {
        for (const owned of [resource.mesh, resource.geometry, resource.material]) owned.addEventListener("dispose", () => resourceDisposals++);
        resource.gpu.upload(resource.matrix);
      }
      const ray = new THREE.Raycaster(new THREE.Vector3(target.position[0], target.position[1] + target.size[1] + 20, target.position[2]),
        new THREE.Vector3(0, -1, 0));
      const hit = mesh => ray.intersectObject(mesh).find(result => transferred.has(result.instanceId));
      assert(hit(proxies[0])); assert.equal(hit(proxies[1]), undefined);
      const before = proxies.map(mesh => mesh.instanceMatrix.array.slice());
      writes = colorWrites = 0;
      await sample(recovery);
      assert.equal(writes, 30, "hide 15 far slots and restore 15 near slots, without constructor or full-batch writes");
      assert.equal(colorWrites, 0);
      assert.deepEqual(proxies.map(count), [494, 115]);
      assert.deepEqual(batches(), proxies);
      assert.equal(resourceDisposals, 0);
      resources.forEach((resource, tier) => {
        assert.equal(resource.mesh.geometry, resource.geometry); assert.equal(resource.mesh.material, resource.material);
        assert.equal(resource.mesh.instanceMatrix, resource.matrix); assert.equal(resource.mesh.instanceColor, resource.color);
        assert.deepEqual(resource.color.array, resource.colors); assert(resource.mesh.boundingSphere.equals(resource.sphere));
        for (let index = 0; index < resource.mesh.count; index++) {
          const changed = before[tier].slice(index * 16, index * 16 + 16)
            .some((value, element) => value !== resource.matrix.array[index * 16 + element]);
          assert.equal(changed, transferred.has(index), `tier ${tier} slot ${index} preserves every unrelated transform`);
        }
        const uploads = resource.gpu.upload(resource.matrix);
        assert.equal(uploads.reduce((sum, upload) => sum + upload.count, 0), 15 * 16);
        assert.deepEqual(resource.gpu.contents(), resource.matrix.array);
      });
      assert.equal(hit(proxies[0]), undefined, "the far tier leaves no ghost selectable geometry");
      const closeHit = hit(proxies[1]); assert(closeHit);
      let stopped = false;
      proxies[1].__r3f.handlers.onClick({ button: 0, delta: 0, instanceId: closeHit.instanceId,
        stopPropagation() { stopped = true; } });
      assert(stopped); assert.deepEqual(selected, [target.id], "canonical slots still select the authored building ID");
      writes = colorWrites = 0;
      await sample(seated);
      assert.equal(writes, 0, "the 160–180m hysteresis band keeps the transferred building near");
      assert.equal(colorWrites, 0); assert.deepEqual(proxies.map(count), [494, 115]);
      await sample([target.position[0], target.position[1] + target.size[1] / 2, target.position[2] - 181]);
      assert(hit(proxies[0])); assert.equal(hit(proxies[1]), undefined, "crossing 180m returns the building to the far tier");
      await sample([10000, 10000, 10000]);
      assert.deepEqual(proxies.map(count), [609, 0]); assert.equal(proxies[1].visible, false);
      await sample(seated);
      assert.deepEqual(proxies.map(count), [509, 100]);
      assert.deepEqual(batches(), proxies, "leaving every near building and returning preserves both mesh owners");
      assert.equal(resourceDisposals, 0); assert.equal(colorWrites, 0);
      t.diagnostic("Harbor building LOD: 509/100→494/115 visible parts; 30 matrix writes, 0 color writes, 0 mesh/geometry/material disposals; both 609-slot buffers retained.");
    });
    await t.test("available facade assets retain the original empty near-tier behavior", async () => {
      const { HarborBuildings, HARBOR_FACADES } = await vite.ssrLoadModule("/src/world/props/HarborStructures.tsx");
      const { assetAvailable } = await vite.ssrLoadModule("/src/assets/runtimeAssets.ts");
      const fallback = h("mesh", { name: "audit-empty-near-proxy" }, h("boxGeometry"), h("meshBasicMaterial"));
      fixtureRelease.paths[HARBOR_FACADES] = true;
      assert.equal(assetAvailable(HARBOR_FACADES), true);
      await act(async () => renderer.render(h(HarborBuildings, { items: [], fallback, keepEmptyFallback: true })));
      assert.equal(store.getState().scene.getObjectByName("audit-empty-near-proxy"), undefined,
        "an available-model world does not allocate an empty near proxy or request a facade");
      delete fixtureRelease.paths[HARBOR_FACADES];
      await act(async () => renderer.render(h(HarborBuildings, { items: [], fallback, keepEmptyFallback: true })));
      assert(store.getState().scene.getObjectByName("audit-empty-near-proxy"), "only the unavailable-facade LOD path retains its empty fallback");
      await act(async () => renderer.render(h(HarborBuildings, { items: [], fallback })));
      assert.equal(store.getState().scene.getObjectByName("audit-empty-near-proxy"), undefined, "ordinary editor callers retain their empty behavior");
    });
    await t.test("live guide light outage, repair, streaming and tile isolation use one persistent lens batch", async () => {
      const { mountainPass } = await vite.ssrLoadModule("/src/worldBuilder/generation/mountainPass.ts");
      const doc = mountainPass({seed:1,biome:"forest",levels:2,flicker:false});
      const ids = ["feed-garage-strip-0","garage-strip-0","garage-strip-1","garage-strip-2"];
      const objects = ids.map(id=>doc.objects.find(o=>o.id===id));
      const testLayout = {...doc,repeat:true,objects};
      const mount = () => h(AuthoredWorld, { layout:testLayout, tileX:2, tileZ:-1, mode:"art", cell:map.cell, surface:0 });
      const lens = () => store.getState().scene.getObjectByName("fixture-lenses");
      const fallen = () => store.getState().scene.getObjectByName("fallen-fixture");
      const key = "2,-1/"+ids[0];
      const step = async health => {
        await publish(health);
        await act(async()=>store.getState().advance(tick, false));
      };
      await publish({});
      await act(async()=>renderer.render(mount()));
      await step({});
      const mesh = lens();
      assert.equal(mesh.count,4);
      const red = i=>mesh.instanceColor.getX(i);
      const original = mesh.instanceMatrix.array.slice();
      const version = mesh.instanceColor.version;
      await step({["1,0/"+ids[0]]:0});
      assert.equal(mesh.instanceColor.version,version);
      assert.equal(fallen(),undefined);
      await step({[key]:3});
      assert.ok(red(1)<.8 && red(1)>.1 && red(1)===red(2) && red(3)===1);
      assert.deepEqual(mesh.instanceMatrix.array,original);
      await step({[key]:0});
      assert.equal(lens(),mesh);
      assert.ok(fallen());
      assert.equal(mesh.instanceMatrix.array[0],0);
      assert.ok(red(1)<.02 && red(2)<.02 && red(3)===1);
      assert.deepEqual(mesh.instanceMatrix.array.slice(16),original.slice(16),"ceiling strips stay mounted");
      await step({});
      assert.equal(lens(),mesh);
      assert.deepEqual(mesh.instanceMatrix.array,original);
      assert.equal(red(1),1);
      assert.equal(fallen(),undefined);
      await act(async()=>renderer.render(null));
      await publish({[key]:0});
      await act(async()=>renderer.render(mount()));
      await step({[key]:0});
      assert.equal(fallen(),undefined,"existing outage never replays the fall on join");
      assert.ok(lens().instanceColor.getX(1)<.02);
    });
  } finally {
    THREE.InstancedMesh.prototype.setMatrixAt = originalSetMatrix;
    THREE.InstancedMesh.prototype.setColorAt = originalSetColor;
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close(); dom.window.close();
    if (localPreview === undefined) delete process.env.AVENSKY_LOCAL_HUB_PREVIEW;
    else process.env.AVENSKY_LOCAL_HUB_PREVIEW = localPreview;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});
