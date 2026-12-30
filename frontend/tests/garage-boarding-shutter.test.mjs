import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createServer } from "vite";
import { act, createElement as h, Fragment } from "react";
import { createRoot, extend } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GARAGE_BAY_DOORS } from "../src/game/preview/garageDoorLayout.ts";
import { initialGaragePose, rearClearOfBays } from "../src/game/preview/garageParkingPhysics.ts";

test("the walk opens the planned shutter, cancellation closes it, and the car follows through the same opening", async t => {
  // Exercise the actual frame controllers, clock, gait, door motion, path and
  // parking store. Use a loaded BRZ shell and hold admission outside the bay.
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
  const { GarageBoardingPerformance } = await load("GarageBoardingPerformance.tsx");
  const { garageParkingPose: pose } = await load("garageParkingCamera.ts");
  const { garageBayOpening } = await load("garageBayMotion.ts");
  const { boardingCar, boardingCamera } = await load("garageBoarding.ts");
  const { useGarageParking: parking } = await load("garageParkingStore.ts");
  const { useHeroLoadouts } = await vite.ssrLoadModule("/src/vehicles/cosmetics/heroLoadouts.ts");
  useHeroLoadouts.getState().adopt("account", "brz");
  extend(THREE);
  await renderer.configure({ frameloop: "never", size: { width: 960, height: 540, top: 0, left: 0 },
    gl: { render() {}, setSize() {}, setPixelRatio() {}, getPixelRatio: () => 1 } });
  const { scene: driver } = await new GLTFLoader().parseAsync(await readFile("tests/fixtures/villager-male-rig.json", "utf8"), "");
  const actor = new THREE.Group(), rig = new THREE.Group();
  const { roomWalker } = await load("garageWalkInput.ts");
  const walker = roomWalker("account/driver");
  const start = new THREE.Vector3(walker.x, 0, walker.z);
  actor.position.copy(start);
  actor.name = "roster-character-pivot"; rig.name = "garage-driver"; actor.add(rig); rig.add(driver);
  actor.userData.actorAsset = { rigId: "driver", available: true };
  let now = 0, store;
  t.mock.method(performance, "now", () => now);
  globalThis.window = { setTimeout, clearTimeout };
  function Scene() {
    const departure = parking(s => s.departurePhase);
    return h(Fragment, null, h(GarageTurbineDeck, { parked: true }), h(GarageParkingMotion, { parkingKey: "account/driver" }),
      departure && h(GarageBoardingPerformance, { model: "brz", characterId: "driver" }));
  }
  await act(async () => { store = renderer.render(h(Scene)); });
  store.getState().scene.add(actor);
  // The real material's linked uniforms let the test track the mounted deck
  // without allocating a GPU or replacing the contact and spin controllers.
  const deck = store.getState().scene.getObjectByName("heroes-circular-garage-platform");
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  deck.material.onBeforeCompile(shader);
  const { pressure, charge, bladeAngle, launch } = shader.uniforms;
  const lit = () => pressure.value.filter(cell => cell.z > 0);
  const deckOrigin = deck.getWorldPosition(new THREE.Vector3());
  const advance = seconds => act(async () => {
    for (let i = 0; i < seconds*20; i++) store.getState().advance((now += 50)/1000, false);
  });
  const openings = () => GARAGE_BAY_DOORS.map((_, i) => garageBayOpening(i));
  const begin = () => act(async () => { void parking.getState().startDeparture("brz", () => true); });
  await t.test("the deck, driver and open bay share the rear view on a phone and a wide screen", () => {
    const door = GARAGE_BAY_DOORS[1];
    for (const [width, height] of [[1920,1080], [390,844], [600,600]]) {
      for (const model of ["brz", "ae86"]) {
        const camera = new THREE.PerspectiveCamera(55, width/height, .05, 150);
        boardingCamera(model).frame(camera, width, height);
        camera.updateMatrixWorld();
        assert(camera.position.z < pose.z);
        const visible = (x, y, z) => {
          const point = new THREE.Vector3(x, y, z).project(camera);
          assert(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) < 1, `${model} ${width}px at ${x},${y},${z}`);
        };
        for (const side of [-1,1]) {
          visible(start.x + side * .25, 1.85, start.z);
          visible(start.x + side * .25, 0, start.z);
          visible(pose.x + side * 1.3, 0, pose.z - .44);
          visible(door.position[0] + side * door.width/2, door.height, door.position[2]);
        }
        visible(pose.x, 0, pose.z - 3);
      }
    }
  });
  await advance(.1);
  const activeCells = () => lit().map(cell => [cell.x, cell.y]).sort();
  const parkedTires = activeCells();
  assert.equal(new Set(parkedTires.map(([x,z]) => Math.sign(x) + "/" + Math.sign(z))).size, 4,
    "the waiting car holds pressure at all four corners");
  await begin(); await advance(.8);
  assert(actor.position.distanceTo(start) > .7 && actor.position.distanceTo(deckOrigin) < start.distanceTo(deckOrigin), "the standing character is walking toward the deck");
  assert(lit().length > parkedTires.length, "the walking rig lights a cell in addition to the tires");
  assert.equal(launch.value, 0, "footsteps cannot trigger launch");
  assert.equal(charge.value, 0, "walking alone does not start the turbine");
  assert.equal(bladeAngle.value, 0);
  assert(garageBayOpening(1) > .15 && garageBayOpening(1) < 1);
  assert.deepEqual(openings().filter((_, i) => i !== 1), [0, 0]);
  assert.deepEqual(pose, initialGaragePose());
  await advance(2);
  assert(charge.value > 0 && charge.value < 1 && bladeAngle.value > 0);
  await act(async () => parking.getState().cancelDeparture()); await advance(2);
  assert.deepEqual(openings(), [0, 0, 0]);
  assert.deepEqual(activeCells(), parkedTires, "only the parked tires stay lit after cancellation");
  assert.equal(charge.value, 0, "canceling boarding winds back down");
  assert.ok(actor.position.equals(start));
  await begin(); await advance(3);
  assert.equal(parking.getState().departurePhase, "boarding");
  assert.deepEqual(openings(), [0, 1, 0]);
  assert.deepEqual(pose, initialGaragePose());
  assert.equal(launch.value, 0, "opening the door cannot trigger launch");
  const spin = bladeAngle.value;
  await advance(4);
  assert.equal(parking.getState().departurePhase, "rolling");
  assert(pose.speed > 0 && launch.value > 0, "rolling wheels trigger launch");
  assert(lit().length > 0, "the rear tires light the deck as the car moves");
  assert.notDeepEqual(activeCells(), parkedTires, "the pressure follows the moving car");
  assert.equal(charge.value, 1);
  assert.notEqual(bladeAngle.value, spin);
  assert.deepEqual(openings(), [0, 1, 0]);
  await advance(6);
  assert.equal(parking.getState().departurePhase, "outside");
  assert(rearClearOfBays(pose, boardingCar));
  assert.equal(lit().length, 0, "tire tracks fade after departure");
  assert.equal(launch.value, 0);
  assert.equal(charge.value, 0, "the turbine stops after the vehicle leaves");
  assert.deepEqual(deck.getWorldPosition(new THREE.Vector3()), deckOrigin);
  await act(async () => parking.getState().cancelDeparture()); await advance(2);
  assert.deepEqual(openings(), [0, 0, 0]);
  assert.deepEqual(pose, initialGaragePose());
  await act(async () => parking.getState().start()); await advance(1);
  assert(charge.value > 0, "manual Drive powers up at the parked car");
  assert.deepEqual(openings(), [0, 0, 0], "manual Drive waits for the driver's choice of bay");
  await act(async () => parking.getState().park()); await advance(2);
  assert.equal(charge.value, 0);
});
