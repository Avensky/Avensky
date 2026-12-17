import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { act, createElement as h, StrictMode } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { createRoot as createDOMRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import * as THREE from "three";

// Real AuthoredWorld -> LayoutInstances -> TerrainSurface geometry and cleanup.
// The renderer submit callback is simulated; this is not GPU/device evidence.
test("regional production rendering waits for a drawn frame and acknowledged resource removal", async () => {
  const dom = new JSDOM('<canvas></canvas><div id="status"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const previous = new Map(), frames = new Map();
  const oldNow = Object.getOwnPropertyDescriptor(performance, "now");
  let now = 0, frameId = 0, vite, renderer, statusRoot, draw = false, root, client, target = null;
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: callback => { const id = ++frameId; frames.set(id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    vite = await createServer({ mode: "staging", appType: "custom", logLevel: "error",
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { AuthoredWorld } = await load("world/AuthoredWorld.tsx");
    const { RegionalStreamStatus } = await load("world/RegionalStreamStatus.tsx");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useRegionalStreamStore: regional, regionalPresentationState } = await load("store/world/regionalStreamStore.ts");
    client = await load("net/regionalStreamClient.ts");
    const fixture = JSON.parse(await readFile(new URL("./fixtures/regional-contract.json", import.meta.url), "utf8"));
    const map = { ...fixture, map_revision: "regional-render-test", combat_world_id: 17,
      chunks: [{ x: 0, z: 0, origin: [0, 0, 0] }], collider_chunks: [] };
    const scope = { world_id: 17, map_revision: map.map_revision,
      source_hash: map.regional_manifest.source_hash,
      collision_index_digest: "c".repeat(64), epoch: "render-epoch-1" };
    const sent = [];
    client.setRegionalConnection({ readyState: 1, send: data => sent.push(JSON.parse(data)) });
    let tick = 1;
    const position = (x, seconds = tick / 10) => network.setState({ connected: true, playerId: "driver", room_id: 17,
      snapshot: { tick: tick++, simulation_time_s: seconds, entities: [{ id: "driver", vehicle_id: "brz", kind: "car",
        position: [x, 6, 0], rotation: [0, 0, 0, 1], room_id: 17, speed: 0 }] } });
    position(-96);
    world.getState().setMap(map);
    client.receiveRegionalState({ ...scope, accepted_seq: 0, ready: [], required: ["u4-west"], held: true });
    Object.defineProperty(performance, "now", { value: () => now, configurable: true });
    const canvas = document.querySelector("canvas");
    extend(THREE);
    renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render(scene, camera) { if (draw) scene.onAfterRender(this, scene, camera); },
        getRenderTarget: () => target, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    statusRoot = createDOMRoot(document.getElementById("status"));
    let rendererKey = "first";
    const render = (mode, installed = map) => act(async () => {
      root = renderer.render(h(StrictMode, null, h(AuthoredWorld, { key: rendererKey, layout: installed.authored_layout,
        regionalMap: installed.regional_manifest ? installed : undefined,
        tileX: 0, tileZ: 0, mode, cell: installed.cell, surface: installed.surface.road_y })));
      statusRoot.render(h(RegionalStreamStatus));
    });
    const advance = async (ms = 16) => act(async () => {
      now += ms;
      const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(now));
      root.getState().advance(now / 1000, false);
      await new Promise(resolve => setTimeout(resolve, 2));
    });
    const until = async predicate => {
      for (let i = 0; i < 80 && !predicate(); i++) await advance();
      assert(predicate(), `expected bounded regional work to complete: ${JSON.stringify({ local: state().local,
        server: state().server, reporting: state().reporting, error: state().error, sent })}`);
    };
    const state = () => regional.getState();
    const acknowledge = async (packet, required, held = false) => act(async () => client.receiveRegionalReceipt({ ...scope,
      request_epoch: scope.epoch, seq: packet.seq, accepted_seq: packet.seq, ready: packet.ready.map(item => item.id),
      required, held, ok: true }));
    const terrainMesh = id => {
      const item = map.authored_layout.objects.find(item => item.id === id), matches = [];
      root.getState().scene.traverse(object => {
        if (object.isMesh && object.parent?.position.toArray().every((value, index) => value === item.position[index]) &&
            object.parent?.scale.toArray().every((value, index) => value === item.size[index])) matches.push(object);
      });
      assert(matches.length <= 1, `${id} must have one shared renderer`);
      return matches[0];
    };

    await render("collider");
    await until(() => state().local?.resident.length === 5);
    assert.equal(state().local.ready.length, 0, "preparation and mount alone do not prove a drawn frame");
    assert.equal(sent.length, 0, "covered/no-draw frames cannot advertise readiness");
    assert.equal(regionalPresentationState(), "loading");
    const westGeometry = terrainMesh("u4-road-west").geometry;
    const bridgeGeometry = terrainMesh("u4-bridge-deck").geometry;
    let westDisposals = 0, bridgeDisposals = 0;
    westGeometry.addEventListener("dispose", () => westDisposals++);
    bridgeGeometry.addEventListener("dispose", () => bridgeDisposals++);

    draw = true;
    target = {};
    await advance(); await advance();
    assert.equal(sent.length, 0, "offscreen reflection/upload draws do not acknowledge the gameplay canvas");
    target = null;
    await until(() => sent.length === 1);
    assert.deepEqual(sent[0].ready.map(item => item.id), ["u4-west"]);
    assert.equal(regionalPresentationState(), "loading", "server acknowledgment is still required");
    await acknowledge(sent[0], ["u4-west"]);
    await advance();
    assert.equal(regionalPresentationState(), "ready");

    await act(async () => position(-28, .6));
    await until(() => state().local?.resident.length === 8 && sent.length >= 2);
    assert.equal(terrainMesh("u4-bridge-deck").geometry, bridgeGeometry, "preloading must retain the shared bridge allocation");
    await acknowledge(sent[1], ["u4-west"]);
    await act(async () => {
      client.receiveRegionalState({ ...state().server, required: ["u4-east"] });
      position(96, 2);
    });
    await until(() => sent.length >= 3);
    assert.deepEqual(sent[2].ready.map(item => item.id), ["u4-east"]);
    await advance(1500);
    assert(terrainMesh("u4-road-west"), "server-advertised support remains mounted while release is unacknowledged");
    assert.equal(westDisposals, 0);
    await acknowledge(sent[2], ["u4-east"]);
    await until(() => state().local?.resident.length === 4);
    assert.equal(terrainMesh("u4-road-west"), undefined);
    assert.equal(westDisposals, 1, "the production TerrainSurface releases its BufferGeometry on sector eviction");
    assert.equal(terrainMesh("u4-bridge-deck").geometry, bridgeGeometry);
    assert.equal(bridgeDisposals, 0);
    assert.equal(world.getState().map.authored_layout.objects.length, 8, "GPS and source verification retain the complete admitted snapshot");

    // A visible-to-visible React replacement has fresh geometry ownership.
    // The previous scene's accepted readiness cannot authorize that new scene.
    const beforeReplacement = sent.length;
    rendererKey = "replacement";
    draw = false;
    await render("collider");
    await until(() => sent.length > beforeReplacement);
    const replaceSuspension = sent.at(-1);
    assert.equal(replaceSuspension.suspended, true);
    await acknowledge(replaceSuspension, ["u4-east"], true);
    await until(() => state().local?.resident.length === 4);
    assert.equal(state().local.ready.length, 0);
    assert.deepEqual(state().server.ready, []);
    assert.equal(regionalPresentationState(), "loading");
    assert.equal(sent.length, beforeReplacement + 1, "StrictMode cannot duplicate a pending suspension or advertise undrawn replacements");
    draw = true;
    await until(() => sent.length > beforeReplacement + 1);
    await acknowledge(sent.at(-1), ["u4-east"]);
    assert.equal(bridgeDisposals, 1);
    const replacementBridge = terrainMesh("u4-bridge-deck").geometry;
    let replacementBridgeDisposals = 0;
    replacementBridge.addEventListener("dispose", () => replacementBridgeDisposals++);

    const beforeHide = sent.length;
    await render("hidden");
    await until(() => sent.length > beforeHide);
    const suspension = sent.at(-1);
    assert(suspension.suspended);
    assert.deepEqual(suspension.ready, []);
    assert.equal(regionalPresentationState(), "loading");
    assert.equal(replacementBridgeDisposals, 1, "hiding the regional renderer releases its geometry and suspends readiness");
    await acknowledge(suspension, ["u4-east"]);
    const beforeRemount = sent.length;
    await render("collider");
    await until(() => sent.length > beforeRemount && state().local?.resident.length === 4);
    const remounted = sent.at(-1);
    assert(remounted.seq > suspension.seq, "same-epoch remounts keep monotonic wire sequencing");
    assert.notEqual(terrainMesh("u4-bridge-deck").geometry, replacementBridge);
    await acknowledge(remounted, ["u4-east"]);
    await act(async () => client.receiveRegionalState({ ...state().server, held: true }));
    assert(document.getElementById("status").textContent.includes("edge of the current area"),
      "complete support held at a finite boundary is not an endless loading message");
    const retainedBody = network.getState().getMe();
    await act(async () => regional.setState({ error: "Simulated bounded preparation failure" }));
    const retryButton = document.querySelector("#status button");
    assert.equal(retryButton?.textContent, "Retry");
    await act(async () => retryButton.click());
    assert.equal(state().error, null);
    assert.equal(network.getState().getMe(), retainedBody, "retry retains the admitted body in the same world");

    // A source/epoch change disposes the previous lifetime; a late packet can
    // neither restore old readiness nor overwrite the new required support.
    await act(async () => client.receiveRegionalState({ ...scope, epoch: "render-epoch-2", accepted_seq: 0,
      ready: [], required: ["u4-east"], held: true }));
    client.receiveRegionalState({ ...scope, accepted_seq: 999, ready: ["u4-west"], required: ["u4-west"], held: false });
    assert.equal(state().server.epoch, "render-epoch-2");
    assert.deepEqual(state().server.ready, []);
    const legacy = { ...map, regional_manifest: undefined };
    await act(async () => world.getState().setMap(legacy));
    await render("collider", legacy);
    assert.equal(regionalPresentationState(), "ready", "legacy worlds do not acquire a regional admission gate");
    assert.equal(root.getState().scene.getObjectByName("regional-world-residency"), undefined);
    assert(terrainMesh("u4-road-west") && terrainMesh("u4-road-east"), "legacy AuthoredWorld still mounts its full source");
  } finally {
    if (client) await act(async () => client.setRegionalConnection(null));
    if (renderer) await act(async () => renderer.unmount());
    if (statusRoot) await act(async () => statusRoot.unmount());
    await vite?.close();
    if (oldNow) Object.defineProperty(performance, "now", oldNow); else delete performance.now;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
    dom.window.close();
  }
});
