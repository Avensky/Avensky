import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { GARAGE_BAY_DOORS } from "../src/game/preview/garageDoorLayout.ts";
 
test("the menu car and all shutters stay still across repeated entry and cancellation", async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom", logLevel: "error",
    plugins: [{ name: "garage-shutter-fixtures", enforce: "pre",
      resolveId(id) {
        if (id === "virtual:parked-brz" || id.endsWith("/GarageParkedVehicle")) return "\0parked-brz";
        if (id === "./driveIntoOpenWorld") return "\0hold-admission";
      },
      load(id) {
        if (id === "\0parked-brz") return `
          import {createElement as h} from 'react';
          export const GarageParkedVehicle = () => h('group', {name:'garage-parked-vehicle', userData:{model:'brz',tier:'full'}},
            h('group', null, h('group')));`;
        if (id === "\0hold-admission") return "export const driveIntoOpenWorld = (hero, valid, run) => new Promise(resolve => run.signal.addEventListener('abort', resolve));";
      },
    }] });
  const load = name => vite.ssrLoadModule("/src/game/preview/" + name);
  const renderer = createRoot(new EventTarget());
  const oldWindow = globalThis.window;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  t.after(async () => {
    await act(async () => renderer.unmount());
    if (oldWindow) globalThis.window = oldWindow; else delete globalThis.window;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    await vite.close();
  });
  await vite.ssrLoadModule("virtual:parked-brz");
  const { GarageParkingMotion } = await load("GarageParkingMotion.tsx");
  const { GarageTurbineDeck } = await load("GarageTurbineDeck.tsx");
  const { garageParkingPose: pose } = await load("garageParkingCamera.ts");
  const { garageBayOpening } = await load("garageBayMotion.ts");
  const { useGarageParking: parking } = await load("garageParkingStore.ts");
  const { useHeroLoadouts } = await vite.ssrLoadModule("/src/vehicles/cosmetics/heroLoadouts.ts");
  useHeroLoadouts.getState().adopt("account", "brz");
  extend(THREE);
  await renderer.configure({ frameloop: "never", size: { width: 960, height: 540, top: 0, left: 0 },
    gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
  let now = 0, store;
  t.mock.method(performance, "now", () => now);
  globalThis.window = { setTimeout, clearTimeout };
  await act(async () => {
    store = renderer.render(h(Fragment, null,
      h(GarageTurbineDeck, { parked: true }),
      h(GarageParkingMotion, { parkingKey: "account/driver" })));
  });
  // The real material's linked uniforms let the test track the mounted deck
  // without allocating a GPU or replacing the contact and spin controllers.
  const deck = store.getState().scene.getObjectByName("heroes-circular-garage-platform");
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  deck.material.onBeforeCompile(shader);
  const { pressure, launch } = shader.uniforms;
  const lit = () => pressure.value.filter(cell => cell.z > 0);
  const advance = seconds => act(async () => {
    for (let i = 0; i < seconds*20; i++) store.getState().advance((now += 50)/1000, false);
  });
  const openings = () => GARAGE_BAY_DOORS.map((_, i) => garageBayOpening(i));
  const begin = () => act(async () => { void parking.getState().startDeparture("brz", () => true); });
  await advance(.1);
  const activeCells = () => lit().map(cell => [cell.x, cell.y]).sort();
  const parkedTires = activeCells();
  assert.equal(new Set(parkedTires.map(([x,z]) => Math.sign(x) + "/" + Math.sign(z))).size, 4,
    "the waiting car holds pressure at all four corners");
  const scene = store.getState().scene;
  const display = scene.getObjectByName("garage-parked-display");
  const original = { ...pose };
  for (let i = 0; i < 3; i++) {
    await begin();
    await advance(8);
    assert.equal(parking.getState().departurePhase, "arriving");
    assert.deepEqual(openings(), [0, 0, 0]);
    assert.deepEqual(pose, original);
    assert.equal(scene.getObjectByName("garage-parked-display"), display);
    assert.deepEqual(display.position.toArray(), [pose.x, 0, pose.z]);
    assert.equal(scene.getObjectsByProperty("name", "garage-parked-vehicle").length, 1);
    assert.equal(launch.value, 0);
    await act(async () => parking.getState().cancelDeparture());
    assert.equal(parking.getState().departurePhase, null);
  }
});
