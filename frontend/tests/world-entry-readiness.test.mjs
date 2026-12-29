import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, Fragment, Suspense, useLayoutEffect } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { createRoot as createDOMRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import * as THREE from "three";

// Keep the production camera owners, interpolation, entry gate and loading UI.
// Substitute geometry/asset resolution only; the gate must observe actual
// camera updates, not a test-written readiness receipt.
test("world entry waits for the complete local presentation and recovers boundedly", async t => {
  const dom = new JSDOM('<canvas></canvas><div id="loading"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map();
  const localPreview = process.env.AVENSKY_LOCAL_HUB_PREVIEW;
  process.env.AVENSKY_LOCAL_HUB_PREVIEW = "1";
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const nativeTimeout = globalThis.setTimeout, nativeClear = globalThis.clearTimeout;
  const paints = new Map(), deadlines = new Map();
  const loadingReleases = [];
  const windowTimeout = dom.window.setTimeout.bind(dom.window);
  dom.window.setTimeout = (callback, ms, ...args) => {
    if (ms === 900) loadingReleases.push(callback);
    return windowTimeout(callback, ms, ...args);
  };
  let sequence = 0, elapsed = 0, generation = 0, vite, renderer, store, loadingRoot;
  for (const name of ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"])
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  globalThis.requestAnimationFrame = callback => { const id = ++sequence; paints.set(id, callback); return id; };
  globalThis.cancelAnimationFrame = id => paints.delete(id);
  globalThis.setTimeout = (callback, ms, ...args) => {
    if (ms !== 45000) return nativeTimeout(callback, ms, ...args);
    const id = ++sequence; deadlines.set(id, callback); return id;
  };
  globalThis.clearTimeout = id => { if (!deadlines.delete(id)) nativeClear(id); };
  try {
    vite = await createServer({ mode: "staging", appType: "custom", logLevel: "error",
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { default: Cameras } = await load("effects/Cameras.tsx");
    const { FirstFrameReady, WorldEntryReadinessDeadline } = await load("game/modes/tools/FirstFrameReady.ts");
    const { captureWorldEntryTarget, bindPrivateSurfaceEntry } = await load("game/modes/tools/worldEntryReadiness.ts");
    const { VehiclePresentation } = await load("vehicles/VehicleReadiness.tsx");
    const { publishDriverEye } = await load("vehicles/drivers/driverEye.ts");
    const { ModeLoadingScreen } = await load("game/ModeLoadingScreen.tsx");
    const { useUIStore: ui } = await load("store/menus/uiStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useSocialStore: social } = await load("store/social/socialStore.ts");
    const { useGameStore: game } = await load("store/presentation/gameStore.ts");
    const { useDebugViewStore: debug } = await load("store/presentation/debugViewStore.ts");
    const { useVisualAlignmentStore: alignment } = await load("store/presentation/visualAlignmentStore.ts");
    const { useVehicleEditorStore: editor } = await load("worldBuilder/vehicleEditor/vehicleEditorStore.ts");
    const { useHubStore: hub } = await load("game/hub/hubStore.ts");
    const { useCombatStore: combat } = await load("combat/combatStore.ts");
    const profile = { id: "account", active_character_id: "career" };
    const body = { id: "driver", vehicle_id: "brz", position: [-57.2, .43, -270], rotation: [0, 0, 0, 1],
      driver: { female: true }, combat: { x: 0, y: 1, z: .5, yaw: 0, pitch: 0 } };
    const eye = [.36, 1.25, -.08];
    let entity, target;
    const canvas = document.querySelector("canvas");
    extend(THREE); renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    loadingRoot = createDOMRoot(document.getElementById("loading"));
    await act(async () => loadingRoot.render(h(ModeLoadingScreen)));
    const begin = async ({ mode = "sandbox", camera = "FIRST_PERSON", occupied = true, hasBody = true, walkable = false, inspection = false, editorView = "chase", scoped = false, regional = false } = {}) => {
      generation++;
      const mapId = regional ? "binational_practice" : "harbor_gate";
      entity = { ...body, driver: occupied ? body.driver : undefined };
      await act(async () => {
        social.setState({ view: { profile, worlds: [{ id: 7, map: mapId, walkable }],
          ...(regional ? { main_world_id: 7, regional_world_id: 7 } : {}),
          alpha: { active: { world_id: 7, mode, hero: "brz" } } } });
        network.setState({ connected: true, playerId: "driver", room_id: 7, worldMap: mapId, snapshot: hasBody ? { tick: generation, entities: [entity] } : null });
        world.setState({ map: { map_id: mapId, cell: [100, 100],
          ...(regional ? { combat_world_id: 7, map_revision: "a".repeat(64) } : {}),
          layout: { kind: "fixed_grid", origin: [0, 0] }, surface: { road_y: 0 }, collider_chunks: [] } });
        game.setState({ camera, editor: inspection });
        debug.setState({ interpolationEnabled: false });
        alignment.setState({ reports: { driver: { model: "brz", offset: [0, -.8, 0] } } });
        editor.setState({ cameras: {}, view: editorView, replay: 0 });
        hub.setState({ world: null, tick: -1, actors: {}, selected: null, nearby: null });
        combat.setState({ enabled: scoped, scope: scoped });
        ui.getState().startModeLoading("sandbox", "Restoring your world…");
        target = captureWorldEntryTarget();
      });
      assert(target, "the verified identity is pinned before waiting for presentation");
    };
    function Hero({ calibrated = false, failed = false }) {
      useLayoutEffect(() => calibrated ? publishDriverEye("driver", "brz", eye) : undefined, [calibrated]);
      return failed ? h("group", { name: "hub-character-unavailable-driver" }) : h("group", { name: "hub-avatar-driver" },
        h("group", { userData: { hubActorId: "driver" } }, h("mesh", null, h("boxGeometry"), h("meshBasicMaterial"))));
    }
    function Pending({ blocker }) { if (blocker?.pending) throw blocker.promise; return null; }
    const blocked = () => {
      let release;
      const gate = { pending: true, promise: new Promise(resolve => { release = resolve; }), release() { gate.pending = false; release(); } };
      return gate;
    };
    const render = async ({ full = true, calibrated = false, failed = false, hero = true, heroFailed = false, blocker, camera = true } = {}) => act(async () => {
      store = renderer.render(h(Fragment, null,
        h(WorldEntryReadinessDeadline, { key: `deadline-${generation}`, target }),
        h(Suspense, { key: generation, fallback: null }, h(Pending, { blocker }),
          camera && h(Cameras), h(FirstFrameReady, { target }),
          full && h(VehiclePresentation, { entityId: "driver", vehicleId: "brz", state: failed ? "failed" : "ready" },
            h("mesh", null, h("boxGeometry"), h("meshBasicMaterial"))),
          hero && h(Hero, { calibrated, failed: heroFailed }))));
    });
    const frames = async (count = 1) => act(async () => {
      for (let i = 0; i < count; i++) store.getState().advance(elapsed += .1, false);
    });
    const paint = () => act(async () => { const callbacks = [...paints.values()]; paints.clear(); callbacks.forEach(callback => callback()); });
    const assertCovered = () => assert.equal(ui.getState().isModeLoading, true);

    await t.test("a detailed car and selected first-person mode wait for the actual calibrated eye", async () => {
      await begin(); await render(); await frames(12); await paint();
      assertCovered();
      assert.equal(loadingReleases.length, 0, "an idle global asset loader cannot schedule an automatic gameplay reveal");
      assert.equal(game.getState().camera, "FIRST_PERSON");
      assert(store.getState().camera.position.distanceTo(new THREE.Vector3(...body.position)) < 4, "the real camera already follows the body, but its fallback eye is not enough");
      await render({ calibrated: true }); await frames(); assertCovered();
      const expected = new THREE.Vector3(body.position[0] + eye[0], body.position[1] + eye[1] - .8, body.position[2] + eye[2]);
      assert(store.getState().camera.position.distanceTo(expected) < 1e-6, "the first revealed camera must use the calibrated seat");
      await paint(); assert.equal(ui.getState().isModeLoading, false);
    });

    await t.test("private 3D entry checks the current car sector again before uncovering the cockpit", async () => {
      await begin({ regional: true }); await render({ calibrated: true });
      const scene = store.getState().scene, map = world.getState().map;
      const stale = bindPrivateSurfaceEntry(scene, { ...map }, () => true);
      await frames(); await paint(); assertCovered();
      let loaded = false, checked;
      const release = bindPrivateSurfaceEntry(scene, map, (x, z) => {
        checked = [x, z];
        return loaded;
      });
      stale();
      try {
        await frames(); await paint(); assertCovered();
        assert.deepEqual(checked, [body.position[0], body.position[2]]);
        loaded = true; await frames();
        loaded = false; await paint(); assertCovered();
        loaded = true; await frames(); assertCovered();
        await paint(); assert.equal(ui.getState().isModeLoading, false);
      } finally { release(); }
    });

    await t.test("private walking recovery checks the actor's feet instead of the parked car", async () => {
      await begin({ regional: true, occupied: false, walkable: true });
      const feet = [-55, .43, -268];
      await act(async () => hub.setState({ world: 7, tick: 1, actors: {
        driver: { id: "driver", feet, yaw: .3, speed: 0, grounded: true },
      } }));
      await render({ full: false });
      const release = bindPrivateSurfaceEntry(store.getState().scene, world.getState().map,
        (x, z) => x === feet[0] && z === feet[2]);
      try {
        await frames(); await paint();
        assert.equal(ui.getState().isModeLoading, false);
      } finally { release(); }
    });

    await t.test("a stalled road returns to retry and an unmounted stream cannot hold the next entry", async () => {
      await begin({ regional: true }); await render({ calibrated: true });
      const release = bindPrivateSurfaceEntry(store.getState().scene, world.getState().map, () => false);
      try {
        await frames(); await paint(); assertCovered();
        await act(async () => [...deadlines.values()].at(-1)());
        assert.equal(ui.getState().screen, "main");
        assert.match(ui.getState().mainWorldError, /world.*could not finish loading/);
      } finally { release(); }
      await begin({ regional: true }); await render({ calibrated: true }); await frames(); await paint();
      assert.equal(ui.getState().isModeLoading, false);
    });

    await t.test("a mounted car cannot release a default camera at the origin", async () => {
      await begin(); await render({ calibrated: true, camera: false }); await frames(); await paint(); assertCovered();
      await render({ calibrated: true }); await frames(); await paint(); assert.equal(ui.getState().isModeLoading, false);
    });

    await t.test("a retained eye cannot reveal a missing full hero", async () => {
      await begin(); await render({ hero: false });
      const release = publishDriverEye("driver", "brz", eye);
      try {
        await frames(); await paint(); assertCovered();
        await render({ calibrated: true }); await frames(); await paint();
        assert.equal(ui.getState().isModeLoading, false);
      } finally { release(); }
    });

    await t.test("a fresh match waits for its authoritative body and full model without requiring a driver eye", async () => {
      await begin({ mode: "quickplay", camera: "DEFAULT", hasBody: false }); await render(); await frames(); await paint(); assertCovered();
      await act(async () => network.setState({ snapshot: { tick: generation + 1, entities: [entity] } }));
      await render({ full: false }); await frames(); await paint(); assertCovered();
      await render(); await frames(); await paint(); assert.equal(ui.getState().isModeLoading, false);
      assert.equal(game.getState().camera, "DEFAULT");
    });

    await t.test("a late authoritative walking actor reveals its hero and walking camera, not its parked car", async () => {
      await begin({ occupied: false, walkable: true }); await render(); await frames(); await paint(); assertCovered();
      await act(async () => hub.setState({ world: 7, tick: 1, actors: { driver: { id: "driver", feet: [-55, .43, -268], yaw: .3, speed: 0, grounded: true } } }));
      await render({ full: false, hero: false }); await frames(); await paint(); assertCovered();
      await render({ full: false }); await frames(); await paint();
      assert.equal(ui.getState().isModeLoading, false);
      assert(store.getState().camera.position.distanceTo(new THREE.Vector3(-55, .43, -268)) < 7);
    });

    for (const [name, options] of [
      ["inspection", { mode: "editor", inspection: true }],
      ["editor camera", { mode: "editor", editorView: "driver" }],
      ["battle scope", { mode: "quickplay", camera: "DEFAULT", scoped: true }],
    ]) await t.test(`${name} uses its own applied camera and does not wait for seated eyes`, async () => {
      await begin(options); await render(); await frames(); await paint();
      assert.equal(ui.getState().isModeLoading, false);
      assert.equal(game.getState().camera, options.camera ?? "FIRST_PERSON");
    });

    for (const [name, presentation] of [["car", { failed: true }], ["hero", { heroFailed: true }]])
      await t.test(`a failed full ${name} returns to retry without revealing a fallback`, async () => {
        await begin(); await render(presentation); await frames();
        assert.equal(ui.getState().screen, "main");
        assert.equal(ui.getState().isModeLoading, false);
        assert.match(ui.getState().mainWorldError, /could not finish loading/);
      });

    await t.test("a stalled world times out outside Suspense and a late completion cannot reveal it", async () => {
      const blocker = blocked(); await begin(); await render({ blocker });
      assertCovered();
      await act(async () => [...deadlines.values()].at(-1)());
      assert.equal(ui.getState().screen, "main");
      await act(async () => blocker.release()); await frames(); await paint();
      assert.equal(ui.getState().screen, "main");
      await begin(); await render({ calibrated: true }); await frames(); await paint();
      assert.equal(ui.getState().screen, "sandbox"); assert.equal(ui.getState().isModeLoading, false);
    });

    await t.test("a room change cancels the pending reveal and cannot attach another world", async () => {
      await begin(); await render({ calibrated: true }); await frames(); assertCovered();
      await act(async () => network.setState({ room_id: 8 })); await paint();
      assert.equal(ui.getState().screen, "main"); assert.match(ui.getState().mainWorldError, /session changed/);
    });

    await t.test("leaving before paint cancels the reveal callback", async () => {
      await begin(); await render({ calibrated: true }); await frames(); assert(paints.size > 0);
      await act(async () => { renderer.render(null); ui.getState().setScreen("main"); });
      assert.equal(paints.size, 0);
    });
  } finally {
    if (renderer) await act(async () => renderer.unmount());
    if (loadingRoot) await act(async () => loadingRoot.unmount());
    await vite?.close(); dom.window.close();
    if (localPreview === undefined) delete process.env.AVENSKY_LOCAL_HUB_PREVIEW;
    else process.env.AVENSKY_LOCAL_HUB_PREVIEW = localPreview;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
  }
});
