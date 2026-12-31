import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot } from "react-dom/client";
import seats from "../../avenlab-server/src/world/palmBenches.json" with { type: "json" };
import { benchAction, benchById } from "../src/game/hub/hubBenches.ts";
import { greetingPeer } from "../src/game/hub/hubGreetings.ts";
import { admittedSurfaces } from "../src/reviews/driveFrame.ts";
import { palmStationInstallations } from "../src/world/regionalSurface.ts";

const seat = seats[0];
const forward = (d, rise = 0) => [seat.feet[0] + Math.sin(seat.yaw) * d, seat.feet[1] + rise,
  seat.feet[2] + Math.cos(seat.yaw) * d];
const walker = { id: "me", feet: forward(.5), yaw: seat.yaw, grounded: true, speed: 0 };
const sitting = { ...walker, feet: seat.feet, bench: seat.id };
const target = "bench:" + seat.id;
const map = { map_id: "binational_practice", combat_world_id: 4 };
const vehicle = { id: "me", kind: "vehicle", reachable: false, label: "BRZ" };

test("only an available slot on the installed station's approach side can be selected", () => {
  assert.deepEqual(benchById(seat.id), seat);
  const view = { world: 4, actors: { me: walker }, nearby: vehicle, selected: null };
  const select = (patch = {}, actor = {}) => benchAction({ ...view, actors: { me: { ...walker, ...actor } }, ...patch }, "me", map);
  assert.equal(select(), undefined);
  const manifest = {};
  admittedSurfaces.set(map, manifest);
  palmStationInstallations.add(manifest);
  assert.equal(select(), target);
  assert.equal(select({}, { feet: forward(1.49, .34), speed: .4 }), target);
  for (const actor of [{ feet: forward(-.31) }, { feet: forward(1.51) }, { feet: forward(.5, .36) },
    { grounded: false }, { speed: .41 }, { dead: true }, { taxi: {} }, { greeting: {} }, { transition: {} }])
    assert.notEqual(select({}, actor), target);
  for (const patch of [{ world: 3 }, { selected: vehicle }, { nearby: { kind: "quest" } },
    { nearby: { ...vehicle, reachable: true } }, { nearby: { ...vehicle, id: "other", rollover: true } }])
    assert.equal(select(patch), undefined);
  assert.equal(select({ selected: { kind: "object", reachable: false } }), target);
  assert.equal(select({ nearby: { ...vehicle, id: "other", reachable: true } }), target);
  const other = { ...sitting, id: "other" };
  assert.equal(select({ actors: { me: walker, other } }), "bench:" + seats[1].id);
  const facing = { ...walker, feet: forward(.8), yaw: seat.yaw + Math.PI };
  assert.equal(greetingPeer({ ...view, actors: { me: facing, other } }, "me"), undefined);
  assert.equal(greetingPeer({ ...view, actors: { me: facing, other } }, "other"), undefined);
  assert.equal(benchAction({ ...view, actors: { me: sitting }, selected: vehicle }, "me", null), "bench:stand");
});

test("F, Y and touch sit or stand via server snapshots without entering the car or sending seated movement", async () => {
  const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/", pretendToBeVisual: true });
  const old = new Map(), frames = new Map(), sent = [];
  let serial = 0, vite, root, transport;
  class Socket {
    static OPEN = 1; static CONNECTING = 0; static CLOSED = 3;
    readyState = 1;
    send(value) { sent.push(JSON.parse(value)); }
    close() { this.readyState = 3; }
  }
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document,
    navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement,
    Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, localStorage: dom.window.localStorage, WebSocket: Socket,
    IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: callback => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: id => frames.delete(id) })) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  document.hasFocus = () => true;
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  HTMLElement.prototype.scrollIntoView = () => {};
  HTMLElement.prototype.setPointerCapture = () => {};
  const pad = { connected: true, index: 0, id: "bench", axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [pad];
  const poll = () => act(async () => {
    const next = frames.entries().next().value; assert(next, "controller has a live input poll");
    frames.delete(next[0]); next[1](performance.now());
  });
  const button = async (index, pressed) => { pad.buttons[index] = { pressed, value: Number(pressed) }; await poll(); };
  const key = (type, code, repeat = false) => act(async () => window.dispatchEvent(new window.KeyboardEvent(type, { code, repeat, bubbles: true, cancelable: true })));
  try {
    vite = await createServer({ configFile: false, mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
      server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true, include: [] } });
    const load = path => vite.ssrLoadModule(`/src/${path}`);
    const { Keyboard } = await load("controls/Keyboard.ts"), { GameController } = await load("controls/GameController.ts");
    const { HubHud } = await load("game/hub/HubHud.tsx");
    const controls = await load("game/hub/hubControls.ts");
    const { useHubStore: hub, receiveHubActors } = await load("game/hub/hubStore.ts");
    const { usePreferencesStore: prefs } = await load("store/preferences/preferencesStore.ts");
    transport = await load("net/rustSocket.ts");
    const socket = transport.connectRustServer(), manifest = {};
    (await load("reviews/driveFrame.ts")).admittedSurfaces.set(map, manifest);
    (await load("world/regionalSurface.ts")).palmStationInstallations.add(manifest);
    (await load("store/world/worldStore.ts")).useWorldStore.setState({ map });
    (await load("store/menus/uiStore.ts")).useUIStore.setState({ screen: "sandbox", overlay: null, isModeLoading: false });
    (await load("store/session/networkStore.ts")).useNetworkStore.setState({ connected: true, playerId: "me", room_id: 4,
      snapshot: { received_at_ms: performance.now(), entities: [{ id: "me", kind: "vehicle", room_id: 4,
        vehicle_id: "brz", position: [0, 1, 0], rotation: [0, 0, 0, 1], speed: 0 }] } });
    const actors = (tick, ...rows) => receiveHubActors({ world_id: 4, tick, actors: rows }, 4);
    actors(1, walker);
    hub.setState({ nearby: vehicle });
    const action = () => document.querySelector(".hub-interact-action");
    const result = () => controls.receiveHubResult({ world_id: 4, request: hub.getState().pending, walking: true });
    root = createRoot(document.getElementById("root"));
    await act(async () => root.render(h(Fragment, null, h(Keyboard), h(GameController), h(HubHud, { walking: true, drivingVehicle: false }))));
    await poll();
    assert.match(action().textContent, /Sit on bench/);
    await key("keydown", "KeyF");
    assert.deepEqual(sent.at(-1), { type: "hub_interact", world_id: 4, request: hub.getState().pending, target });
    assert.equal(hub.getState().actors.me.bench, undefined);
    assert.equal(action().disabled, true);
    await act(async () => {
      result();
      actors(2, { ...sitting, bench: "unknown" });
      actors(2, { ...sitting, speed: .1 });
      actors(2, sitting, { ...sitting, id: "other" });
      assert.equal(hub.getState().tick, 1);
      actors(3, sitting);
      hub.setState({ selected: vehicle });
    });
    assert.equal(hub.getState().actors.me.bench, seat.id);
    assert.match(action().textContent, /Stand up/);
    assert.equal(document.querySelector(".hub-run-action, .hub-jump-action, .hub-move-stick"), null);
    const count = sent.length;
    assert.equal(controls.canSteerHubWalker("me"), false);
    controls.jumpInHub(); controls.setHubMove("gamepad", 0, 1); controls.toggleHubRun(); controls.serviceHood("hood_tie");
    assert.equal(controls.sendHubMotion(socket, 1000, false), true);
    assert.equal(sent.length, count);
    await button(3, true);
    assert.equal(sent.at(-1).target, "bench:stand");
    await button(3, false);
    await act(async () => { result(); actors(4, walker); prefs.getState().update({ inputDevice: "touch" }); });
    assert.ok(document.querySelector(".hub-move-stick"));
    await act(async () => action().click());
    assert.equal(sent.at(-1).target, target);
  } finally {
    if (root) await act(async () => root.unmount());
    transport?.disconnectRustServer(); await vite?.close(); dom.window.close();
    for (const [key, value] of old) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key];
  }
});
