import assert from "node:assert/strict";
import test from "node:test";
import { act, createElement as h, StrictMode } from "react";
import { createRoot, extend } from "@react-three/fiber";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import * as THREE from "three";
import { deferred, regionalPayloadGateway } from "./helpers/regionalPayloadGateway.mjs";

const WEST = "u4-west", EAST = "u4-east";

// Real HTTP -> production payload verification -> AuthoredWorld -> terrain
// resources. Canvas submission is controlled here; the separate WebGL smoke
// remains the GPU callback evidence. This is not physical-device evidence.
test("remote AuthoredWorld mounts fetched records, holds failed support, and fences a late room transfer", { timeout: 30_000 }, async () => {
  const initial = deferred(), oldRoom = deferred();
  let westDelay = initial.promise, eastBroken = true;
  const gateway = await regionalPayloadGateway(({ sector, bytes, send }) => {
    if (sector.id === WEST && westDelay) return send(bytes, westDelay);
    if (sector.id === EAST && eastBroken) {
      const corrupt = Buffer.from(bytes); corrupt[corrupt.length - 2] ^= 1;
      return send(corrupt);
    }
  });
  const dom = new JSDOM("<canvas></canvas>", { url: gateway.base, pretendToBeVisual: true });
  const previous = new Map(), frames = new Map(), nativeFetch = globalThis.fetch;
  const oldNow = Object.getOwnPropertyDescriptor(performance, "now");
  let now = 0, frameId = 0, vite, renderer, root, client, draw = false, target = null;
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document,
    localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true,
    fetch: (url, init) => nativeFetch(new URL(url, gateway.base), init),
    requestAnimationFrame: callback => { const id = ++frameId; frames.set(id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    vite = await createServer({ mode: "staging", appType: "custom", logLevel: "error",
      define: { __STAGING_ASSET_RELEASE__: JSON.stringify({ id: gateway.release.id, paths: gateway.release.assets }) },
      optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { AuthoredWorld } = await load("world/AuthoredWorld.tsx");
    const { useWorldStore: world } = await load("store/world/worldStore.ts");
    const { useNetworkStore: network } = await load("store/session/networkStore.ts");
    const { useRegionalStreamStore: regional } = await load("store/world/regionalStreamStore.ts");
    client = await load("net/regionalStreamClient.ts");
    const fixture = gateway.document;
    let map = { ...fixture, map_revision: "remote-render-test", combat_world_id: 17,
      chunks: [{ x: 0, z: 0, origin: [0, 0, 0] }], collider_chunks: [] };
    let scope = { world_id: 17, map_revision: map.map_revision,
      source_hash: map.regional_manifest.source_hash,
      collision_index_digest: "c".repeat(64), epoch: "remote-epoch-1" };
    const sent = [];
    client.setRegionalConnection({ readyState: 1, send: data => sent.push(JSON.parse(data)) });
    let tick = 1;
    const position = (x, seconds = tick / 10) => network.setState({ connected: true, playerId: "driver", room_id: scope.world_id,
      snapshot: { tick: tick++, simulation_time_s: seconds, entities: [{ id: "driver", vehicle_id: "brz", kind: "car",
        position: [x, 6, 0], rotation: [0, 0, 0, 1], room_id: scope.world_id, speed: 0 }] } });
    position(-96);
    world.getState().setMap(map);
    client.receiveRegionalState({ ...scope, accepted_seq: 0, ready: [], required: [WEST], held: true });
    Object.defineProperty(performance, "now", { value: () => now, configurable: true });
    const canvas = document.querySelector("canvas");
    extend(THREE);
    renderer = createRoot(canvas);
    await renderer.configure({ frameloop: "never", size: { width: 844, height: 390, top: 0, left: 0 },
      gl: { domElement: canvas, render(scene, camera) { if (draw) scene.onAfterRender(this, scene, camera); },
        getRenderTarget: () => target, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
    // Poison only the render prop, keeping the admitted source and its hashes
    // intact. Filtering this full layout would put every object 500 m away;
    // the correct scene instead uses the separately fetched payload records.
    const render = () => act(async () => {
      const layout = { ...map.authored_layout, objects: map.authored_layout.objects.map(item =>
        ({ ...item, position: [item.position[0] + 500, ...item.position.slice(1)] })) };
      root = renderer.render(h(StrictMode, null, h(AuthoredWorld, { layout, regionalMap: map,
        tileX: 0, tileZ: 0, mode: "collider", cell: map.cell, surface: map.surface.road_y })));
    });
    const advance = (ms = 16) => act(async () => {
      now += ms;
      const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(now));
      root.getState().advance(now / 1000, false);
      await new Promise(resolve => setTimeout(resolve, 3));
    });
    const state = () => regional.getState();
    const until = async predicate => {
      for (let i = 0; i < 160 && !predicate(); i++) await advance();
      assert(predicate(), "Expected bounded HTTP/render progress: " + JSON.stringify({
        local: state().local, server: state().server, requests: gateway.requests, sent,
      }));
    };
    const acknowledge = packet => act(async () => client.receiveRegionalReceipt({ ...scope,
      request_epoch: scope.epoch, seq: packet.seq, accepted_seq: packet.seq,
      ready: packet.ready.map(item => item.id), required: state().server.required, held: false, ok: true }));
    const terrainMesh = id => {
      const item = map.authored_layout.objects.find(item => item.id === id), matches = [];
      root.getState().scene.traverse(object => {
        if (object.isMesh && object.parent?.position.toArray().every((value, axis) => value === item.position[axis]) &&
            object.parent?.scale.toArray().every((value, axis) => value === item.size[axis])) matches.push(object);
      });
      assert(matches.length <= 1, `${id} must have one renderer across shared sector references`);
      return matches[0];
    };

    await render();
    await until(() => gateway.requests.some(request => request.sectorId === WEST && request.bytes > 0));
    assert.deepEqual(state().local.resident, [], "A partial remote response cannot fall back to the full source snapshot");
    assert.equal(sent.length, 0);
    assert.equal(world.getState().map.authored_layout.objects.length, 8);
    westDelay = null; initial.resolve();
    await until(() => state().local?.resident.length === 5);
    assert(terrainMesh("u4-road-west"), "Fetched records, not the poisoned full render layout, produce the road");
    const westGeometry = terrainMesh("u4-road-west").geometry;
    const bridgeGeometry = terrainMesh("u4-bridge-deck").geometry;
    let westDisposals = 0, bridgeDisposals = 0;
    westGeometry.addEventListener("dispose", () => westDisposals++);
    bridgeGeometry.addEventListener("dispose", () => bridgeDisposals++);
    assert.deepEqual(state().local.ready, []);
    assert.equal(sent.length, 0, "Completed fetch, verification and mount still need a canvas draw");
    draw = true; target = {};
    await advance(); await advance();
    assert.equal(sent.length, 0, "Offscreen draws cannot advertise fetched support");
    target = null;
    await until(() => sent.length === 1);
    assert.deepEqual(sent[0].ready.map(item => item.id), [WEST]);
    await acknowledge(sent[0]);

    await act(async () => position(-12, 1));
    await until(() => state().local?.failed.includes(EAST) && state().local.pending === 0);
    assert.equal(gateway.requests.filter(request => request.sectorId === EAST).length, 3);
    assert.equal(state().local.resident.length, 5);
    assert.equal(terrainMesh("u4-road-west").geometry, westGeometry);
    assert.equal(terrainMesh("u4-bridge-deck").geometry, bridgeGeometry);
    assert.equal(terrainMesh("u4-road-east"), undefined);
    assert.equal(sent.length, 1, "Corrupt remote bytes cannot announce the adjoining sector");
    eastBroken = false; draw = false;
    await act(async () => state().local.retry());
    await until(() => state().local?.resident.length === 8);
    assert.equal(sent.length, 1, "The successful HTTP retry still waits for a new committed draw");
    assert.equal(terrainMesh("u4-bridge-deck").geometry, bridgeGeometry);
    draw = true;
    await until(() => sent.length === 2);
    assert.deepEqual(new Set(sent[1].ready.map(item => item.id)), new Set([WEST, EAST]));
    await acknowledge(sent[1]);
    await act(async () => {
      client.receiveRegionalState({ ...state().server, required: [EAST] });
      position(96, 2);
    });
    await until(() => sent.length === 3);
    assert.deepEqual(sent[2].ready.map(item => item.id), [EAST]);
    await advance(1500);
    assert.equal(terrainMesh("u4-road-west").geometry, westGeometry);
    assert.equal(westDisposals, 0, "Readiness still advertised to the server pins the old payload geometry");
    await acknowledge(sent[2]);
    await until(() => state().local?.resident.length === 4);
    assert.equal(terrainMesh("u4-road-west"), undefined);
    assert.equal(westDisposals, 1);
    assert.equal(terrainMesh("u4-bridge-deck").geometry, bridgeGeometry);
    assert.equal(bridgeDisposals, 0, "The shared bridge survives west payload eviction");

    const westRequests = gateway.requests.filter(request => request.sectorId === WEST).length;
    westDelay = oldRoom.promise;
    await act(async () => {
      client.receiveRegionalState({ ...state().server, required: [WEST] });
      position(-96, 4);
    });
    await until(() => gateway.requests.filter(request => request.sectorId === WEST).length > westRequests);
    const retired = { ...scope }, beforeSwitch = sent.length;
    draw = false;
    map = { ...map, combat_world_id: 23, map_revision: "remote-render-next-room" };
    scope = { ...scope, world_id: 23, map_revision: map.map_revision, epoch: "remote-epoch-2" };
    await act(async () => {
      position(96, 5);
      world.getState().setMap(map);
      client.receiveRegionalState({ ...scope, accepted_seq: 0, ready: [], required: [EAST], held: true });
    });
    await render();
    await until(() => state().local?.scope.epoch === scope.epoch && state().local.resident.length === 4);
    oldRoom.resolve(); westDelay = null;
    for (let i = 0; i < 10; i++) await advance();
    assert.equal(state().server.world_id, 23);
    assert.equal(state().local.scope.epoch, scope.epoch);
    assert.deepEqual(state().local.ready, []);
    assert.equal(terrainMesh("u4-road-west"), undefined);
    assert(sent.slice(beforeSwitch).every(packet => packet.world_id !== retired.world_id),
      "A retired room's delayed HTTP completion cannot publish readiness");
    assert(gateway.requests.some(request => request.sectorId === WEST && request.aborted),
      "Leaving the room cancels its unfinished transfer");
    await act(async () => client.receiveRegionalState({ ...retired, accepted_seq: 999,
      ready: [WEST, EAST], required: [WEST], held: false }));
    assert.equal(state().server.epoch, scope.epoch);
    assert.deepEqual(state().server.ready, []);
    draw = true;
    await until(() => sent.some(packet => packet.world_id === 23 && packet.ready.some(item => item.id === EAST)));
    await acknowledge(sent.at(-1));
    assert.deepEqual(state().server.ready, [EAST]);
    assert.equal(world.getState().map.authored_layout.objects.length, 8, "The complete admitted source remains available to navigation");
  } finally {
    initial.resolve(); oldRoom.resolve();
    if (client) await act(async () => client.setRegionalConnection(null));
    if (renderer) await act(async () => renderer.unmount());
    await vite?.close();
    if (oldNow) Object.defineProperty(performance, "now", oldNow); else delete performance.now;
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
    dom.window.close();
    await gateway.close();
  }
});
