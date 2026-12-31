import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { approachBay, bodySpan, fitsGarage, initialGaragePose, moveGarageCar, rearClearOfBays } from "../src/game/preview/garageParkingPhysics.ts";
import { readFile } from "node:fs/promises";
import { deliveryModels } from "../src/game/hub/longbed.ts";
import { HARBOR_WORKSHOP_LAYOUT, HARBOR_WORKSHOP_LIFTS_LAYOUT } from "../src/game/preview/harborWorkshopLayout.ts";
import { GARAGE_BAY_DOORS, GARAGE_ENTRY_BAY } from "../src/game/preview/garageDoorLayout.ts";
import { advanceGarageWalk, garageWalkObstacles, newGarageWalker, nearbyGarageAction, garageSightline } from "../src/game/preview/garageWalk.ts";
import { garageWalkLandmarks } from "../src/game/preview/garageMenuLandmarks.ts";
import { bindWalker, roomWalker, setWalkInput } from "../src/game/preview/garageWalkInput.ts";
import { GARAGE_PARKING, GARAGE_BAY_LIMIT, clearSavedBay, validateGarageRoomLayout, GARAGE_FLOOR_BOUNDS, garageParkingObstacles, DEFAULT_GARAGE_LAYOUT as GARAGE_WORKSHOP } from "../src/game/preview/garageServiceLayout.ts";

const coupe = { width: 2.03, length: 4.34, height: 1.24 };
const pickup = { width: 2.41, length: 5.81, height: 1.95 };
const gas = { throttle: 1, steer: 0, brake: 0 }, reverse = { ...gas, throttle: -1 };
const open = () => 1, closed = () => 0;
function advance(pose, car, control, seconds, door = open, hz = 60) {
  for (let i = 0; i < Math.round(seconds * hz); ++i) moveGarageCar(pose, car, control, 1 / hz, door);
}

test("one fixed platform clears every furnished room and the centre door at full size", () => {
  const spawn = initialGaragePose();
  assert.deepEqual([spawn.x, 0, spawn.z], GARAGE_PARKING.position);
  assert.equal(spawn.x, GARAGE_ENTRY_BAY.position[0]);
  for (const layout of [GARAGE_WORKSHOP, HARBOR_WORKSHOP_LAYOUT, HARBOR_WORKSHOP_LIFTS_LAYOUT]) {
    assert.ok(validateGarageRoomLayout(layout));
    const obstacles = garageParkingObstacles(layout);
    const wall = GARAGE_ENTRY_BAY.position[2];
    assert.equal(fitsGarage(spawn.x, wall, 0, { ...GARAGE_BAY_LIMIT, height: GARAGE_BAY_LIMIT.height + .001 }, open, obstacles), false);
    assert.equal(fitsGarage(spawn.x, wall, 0, GARAGE_BAY_LIMIT, () => .999, obstacles), false);
    for (let z = spawn.z; z <= 13; z += .05)
      assert.ok(fitsGarage(spawn.x, z, 0, GARAGE_BAY_LIMIT, i => Number(GARAGE_BAY_DOORS[i] === GARAGE_ENTRY_BAY), obstacles));
  }
  const saved = { ...GARAGE_WORKSHOP, jack: {x: 1, z: 3, yaw: .2} };
  assert.equal(validateGarageRoomLayout(saved), false);
  const clear = clearSavedBay(saved);
  assert.ok(validateGarageRoomLayout(clear));
  assert.deepEqual(saved.jack, {x: 1, z: 3, yaw: .2});
  assert.equal(clear.toolbox, saved.toolbox);
  assert.equal(clear.jack.yaw, saved.jack.yaw);
});

test("longbed support agrees with the server's solo delivery list", async () => {
  const rust = await readFile(new URL("../../avenlab-server/src/hub/travel.rs", import.meta.url), "utf8");
  const block = rust.match(/const VEHICLES:[^=]*=\s*\[([^\]]+)\]/)[1];
  assert.deepEqual([...deliveryModels.keys()].sort(), [...block.matchAll(/"([^"]+)"/g)].map(m => m[1]).sort());
});

test("the car and largest pickup leave their stall only under input and only through a clear shutter", () => {
  for (const car of [coupe, pickup]) {
    const pose = initialGaragePose(), spawn = { ...pose };
    assert.ok(fitsGarage(pose.x, pose.z, pose.yaw, car, closed));
    advance(pose, car, { ...gas, throttle: 0 }, 5);
    assert.deepEqual(pose, spawn);
    advance(pose, car, gas, 8, closed);
    const wall = GARAGE_BAY_DOORS[0].position[2];
    assert.equal(approachBay(pose, car), 1);
    assert.equal(pose.speed, 0);
    assert.ok(pose.z + car.length / 2 < wall);
    assert.ok(wall - pose.z - car.length / 2 < .25);
    const waiting = { ...pose };
    advance(pose, car, gas, 2, () => (car.height - .04) / GARAGE_BAY_DOORS[0].height);
    assert.ok(Math.abs(waiting.z - pose.z) < .01);
    advance(pose, car, gas, 3);
    assert.ok(rearClearOfBays(pose, car));
    advance(pose, car, { ...gas, throttle: 0, brake: 1 }, 1);
    assert.equal(pose.speed, 0);
    advance(pose, car, reverse, 6);
    assert.ok(pose.z < wall - car.length / 2);
  }
});

test("each bay accepts an aligned car, and the door jambs, walk-outs, crane and desk block it", () => {
  for (const [i,bay] of GARAGE_BAY_DOORS.entries()) {
    const [x,,z] = bay.position;
    assert.equal(approachBay({ x,z,yaw:0,speed:0 }, coupe),i);
    assert.ok(fitsGarage(x,z,0,coupe,index => Number(index === i)));
    assert.equal(fitsGarage(x + bay.width / 2,z,0,coupe,open),false);
  }
  assert.equal(fitsGarage(-5.98,8.75,0,coupe,open),false);
  for (const prop of [GARAGE_WORKSHOP.desk, GARAGE_WORKSHOP.crane, GARAGE_WORKSHOP.toolbox, GARAGE_WORKSHOP.lockers])
    assert.equal(fitsGarage(prop.x,prop.z,prop.yaw,coupe,open),false);
  assert.equal(fitsGarage(9,2,0,coupe,open),false);
});

test("steering follows the direction of travel and movement is stable across frame rates", () => {
  const poses = [30,60,120].map(hz => {
    const p = { x:2, z:0, yaw:0, speed:0 };
    advance(p,coupe,{ ...gas, steer:.4 },1,open,hz);
    return p;
  });
  for (const p of poses) {
    assert.ok(p.x < 2 && p.yaw < 0 && p.z > 0);
    assert.ok(Math.abs(p.x-poses[0].x) < .005 && Math.abs(p.z-poses[0].z) < .005);
  }
  const p = { x:2,z:0,yaw:0,speed:0 };
  advance(p,coupe,{ ...reverse, steer:.4 },1);
  assert.ok(p.yaw > 0 && p.z < 0);
  assert.equal(bodySpan(coupe,0).z,coupe.length/2);
});

// Keep cold Vite initialization outside the timed admission assertions. On a
// loaded worker it can consume the entire 10-second behavior budget.
test("holding the exit sends one deployment, and canceled and failed admissions release the driver", { timeout: 60000 }, async t => {
  const fixture = "virtual:garage-admission-fixture";
  const fixtureModule = "\0" + fixture;
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    appType: "custom",
    logLevel: "error",
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [{
      name: "garage-admission-fixture",
      enforce: "pre",
      resolveId(id) {
        if (id.endsWith("/driveIntoOpenWorld") || id === fixture) return fixtureModule;
      },
      load(id) {
        if (id !== fixtureModule) return;
        return `
          let notify;
          export let count = 0;
          export const nextAttempt = () => new Promise(resolve => { notify = resolve; });
          export const driveIntoOpenWorld = (hero, valid) => new Promise((resolve, reject) => {
            ++count;
            notify({ hero, valid, resolve, reject });
          });
        `;
      },
    }],
  });
  try {
    const { useGarageParking: store, setParkingInput, readParkingInput } =
      await server.ssrLoadModule("/src/game/preview/garageParkingStore.ts");
    const net = await server.ssrLoadModule(fixture);
    const { resolveGarageVehicle } = await server.ssrLoadModule("/src/game/preview/garageProjection.ts");
    const { useHeroLoadouts } = await server.ssrLoadModule("/src/vehicles/cosmetics/heroLoadouts.ts");
    await t.test("timed admission behavior after fixture setup", { timeout: 10000 }, async () => {
      const craft = {id: "review-tacoma-baja", label: "Baja No. 27"};
      const selection = {id: craft.id, craft, main: "brz", owner: "garage"};
      const truck = resolveGarageVehicle("brz", selection, null, false);
      assert.equal(truck.model, undefined, "no borrowed BRZ camera or renderer");
      assert.equal(truck.key, craft.id);
      assert.equal(truck.heroId, craft.id);
      assert.equal(resolveGarageVehicle("brz", selection, "sierra", false).key, "sierra");
      assert.equal(resolveGarageVehicle("sierra", selection, null, true).heroId, "brz");
      assert.equal(resolveGarageVehicle("sierra", null, null, false).heroId, "sierra");
      store.getState().start();
      const assetAttempt = store.getState().vehicleLoadAttempt;
      setParkingInput("touch", 1, -1);
      store.getState().failVehicleLoad("The detailed car could not load.");
      assert.deepEqual(readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
      assert.equal(store.getState().vehicleLoadFailed, true);
      store.getState().retryDeparture("brz");
      assert.equal(store.getState().vehicleLoadAttempt, assetAttempt + 1);
      assert.equal(store.getState().error, "");
      assert.equal(net.count, 0, "retrying a failed parked model cannot spawn a car still inside the garage");
      const receive = net.nextAttempt();
      setParkingInput("touch", 1, -1);
      assert.deepEqual(readParkingInput(), { throttle: 1, steer: -1, brake: 0 });
      const pending = store.getState().depart("brz");
      await store.getState().depart("brz");
      const first = await receive;
      assert.equal(net.count, 1);
      assert.equal(first.hero, "brz");
      assert.deepEqual(readParkingInput(), { throttle: 0, steer: 0, brake: 0 });
      assert.ok(first.valid());
      store.getState().park();
      assert.ok(first.valid(), "Park does not abandon an already submitted deployment");
      store.getState().leave();
      store.getState().start();
      assert.equal(first.valid(), false);
      first.reject(Error("Stale response"));
      await pending;
      assert.equal(store.getState().error, "");

      await store.getState().depart("skyline");
      assert.equal(net.count, 1, "a retry cannot spawn a different vehicle from the boarded car");
      assert.match(store.getState().error, /vehicle changed/);
      const receiveRetry = net.nextAttempt();
      const retry = store.getState().depart("brz");
      const second = await receiveRetry;
      second.reject(Error("The Harbor is full"));
      await retry;
      assert.ok(store.getState().driving);
      assert.equal(store.getState().joining, false);
      assert.equal(store.getState().error, "The Harbor is full");
      store.getState().clearError();
      assert.equal(store.getState().error, "");

      const disconnected = net.nextAttempt();
      const lost = store.getState().depart("brz");
      (await disconnected).resolve(false);
      await lost;
      assert.equal(store.getState().joining, false);
      assert.match(store.getState().error, /connection changed/);

      const stale = net.nextAttempt();
      const joining = store.getState().depart("brz");
      const ticket = await stale;
      useHeroLoadouts.setState({ defaultHero: "sierra" });
      assert.equal(ticket.valid(), false);
      ticket.resolve();
      await joining;
      assert.equal(store.getState().joining, false);
      assert.equal(store.getState().driving, false, "a changed driver cannot inherit the previous attempt");
      assert.equal(store.getState().error, "");
    });
  } finally {
    await server.close();
  }
});

test("walking slides along walls without phantom steps", () => {
  const p = { x: 0, z: 0, yaw: 1 };
  advanceGarageWalk(p, 20, 0, []);
  assert.ok(Math.abs(p.x - GARAGE_FLOOR_BOUNDS.maxX + .28) < 1e-5);
  assert.equal(advanceGarageWalk(p, 1, 0, []), 0);
  assert.ok(Math.abs(advanceGarageWalk(p, 1, 2, []) - 2) < 1e-5);
  assert.equal(p.yaw, 1);
  advanceGarageWalk(p, 0, 15, []);
  assert.ok(p.z < GARAGE_FLOOR_BOUNDS.maxZ - .28);
});

test("walking respects the current layout and the live parking footprint", () => {
  const car = initialGaragePose(), size = { width: 2, length: 4 };
  const walls = garageWalkObstacles(GARAGE_WORKSHOP, car, size);
  assert.deepEqual(walls.slice(0, -1), garageParkingObstacles(GARAGE_WORKSHOP));
  const p = { x: car.x + 2.5, z: car.z, yaw: 0 };
  advanceGarageWalk(p, -8, 0, walls);
  assert.ok(Math.abs(p.x - car.x - 1.28) < 1e-5);
  size.width = 2.4;
  assert.equal(advanceGarageWalk(p, 0, 0, walls), 0);
  assert.ok(Math.abs(p.x - car.x - 1.48) < 1e-5);
  car.x += 3.5;
  assert.ok(advanceGarageWalk(p, -.5, 0, walls) > .49);
});

test("third person persists across workshops, runs on command and dismounts beside the parked truck", () => {
  const actor = roomWalker("driver-A"), car = initialGaragePose();
  const walls = garageWalkObstacles(GARAGE_WORKSHOP, car, pickup);
  actor.enterRoom(walls, car, pickup.width);
  assert.equal(actor.yaw, Math.PI + .22);
  assert.equal(nearbyGarageAction(actor, garageWalkLandmarks(GARAGE_WORKSHOP), car, pickup), null);
  let available = false;
  const unbind = bindWalker(() => {}, actor, () => available);
  assert.equal(setWalkInput("stick", 1, 0), false, "unavailable rigs leave menu navigation active");
  available = true;
  assert.equal(setWalkInput("stick", 1, 0), true);
  for (let i = 0; i < 60; i++) actor.step(0, -1, 1/60, walls, true);
  assert.ok(actor.running && Math.abs(actor.distance - 3.55) < 1e-6);
  unbind();
  actor.leaveRoom(false);
  const before = actor.z;
  assert.equal(roomWalker("driver-A"), actor);
  assert.notEqual(roomWalker("driver-B"), actor);
  actor.enterRoom(walls, car, pickup.width);
  assert.equal(actor.running, false);
  assert.equal(actor.z, before);
  actor.leaveRoom(true);
  Object.assign(car, { x: 0, z: 2, yaw: Math.PI / 2 });
  actor.enterRoom(walls, car, pickup.width);
  assert.ok(Math.abs(actor.z - (car.z - pickup.width/2 - .65)) < 1e-6);
  assert.equal(nearbyGarageAction(actor, garageWalkLandmarks(GARAGE_WORKSHOP), car, pickup), "drive");
});

test("the projector follows the tool chest and the rotated car remains accessible from every side", () => {
  const car = { x: 0, z: 1, yaw: Math.PI / 2 };
  const moved = { ...GARAGE_WORKSHOP, toolbox: { x: 6, z: 3, yaw: Math.PI / 2 } };
  const points = garageWalkLandmarks(moved);
  assert.ok(Math.abs(points.vehicle[0] - 5.94) < 1e-6);
  assert.equal(points.vehicle[2], 3);
  const action = (x, z) => nearbyGarageAction({ x, z, yaw: 0 }, points, car, pickup);
  assert.equal(action(5, 3), "vehicle");
  assert.equal(action(7.5, -.35), null, "old projector is inactive");
  for (const side of [1, -1]) {
    assert.equal(action(side * 3.8, 1), "drive");
    assert.equal(action(0, 1 + side * 2.1), "drive");
  }
  const bounds = garageWalkObstacles(moved, car, pickup);
  assert.equal(garageSightline({x: 0, z: -1.1}, 0, -1, 3.5, bounds), 3.5);
  const toward = garageSightline({x: 0, z: -1.1}, 0, 1, 3.5, bounds);
  assert.ok(toward > .7 && toward < .9, "the camera stops in front of the truck");
});

test("angled panels allow tangential travel and thin props cannot be crossed", () => {
  const h = Math.SQRT1_2;
  const p = { x: 2 * h, z: -2 * h, yaw: 0 };
  const box = { x: 0, z: 0, yaw: Math.PI / 4, halfWidth: 1, halfLength: 2 };
  advanceGarageWalk(p, -h, 3 * h, [box]);
  assert.ok(Math.abs((p.x - p.z) * h - 1.28) < 1e-5);
  assert.ok(Math.abs((p.x + p.z) * h - 1) < 1e-5);
  Object.assign(p, { x: 0, z: -3 });
  advanceGarageWalk(p, 0, 7, [{ ...box, yaw: 0, halfLength: .02 }]);
  assert.ok(Math.abs(p.z + .30) < 1e-5);
  assert.equal(advanceGarageWalk(p, NaN, 0, []), 0);
});

test("forward follows the actor, respects the walls and only highlights each station on approach", async () => {
  const { garageMenuCamera } = await import("../src/game/preview/garageMenuCamera.ts");
  const { PerspectiveCamera, Vector3 } = await import("three");
  const walker = newGarageWalker(0, "local");
  const shot = garageMenuCamera("vehicle", undefined, walker);
  assert.equal(shot.framingRevision, 1);
  walker.turn(Math.PI / 2);
  for (let i = 0; i < 60; ++i) walker.step(0, -1, 1 / 60, []);
  assert.ok(Math.abs(walker.x - 1.53) < .0001 && Math.abs(walker.z) < 1e-8);
  assert.equal(shot.framingRevision, 1);
  for (const [width, height] of [[390, 844], [1280, 720]]) {
    const lens = new PerspectiveCamera();
    shot.frame(lens, width, height);
    shot.orbit(lens, .2, 0);
    const bearing = lens.getWorldDirection(new Vector3()).setY(0).normalize();
    assert.ok(bearing.x > .9999);
    assert.ok(lens.position.x >= GARAGE_FLOOR_BOUNDS.minX);
  }
  assert.equal(walker.approach(1), true);
  assert.equal(walker.approach(1), false);
  assert.equal(walker.approach(-1), false);
  assert.equal(walker.approach(1), true);
  for (let i = 0; i < 500; ++i) walker.step(0, -1, .05, []);
  assert.equal(walker.moving, false);
  assert.ok(walker.x < GARAGE_FLOOR_BOUNDS.maxX);
  const distance = walker.distance;
  walker.stop();
  assert.equal(walker.distance, distance);
});

test("reopening the garage preserves the chosen camera angle even beside a wall", async () => {
  const { garageMenuCamera } = await import("../src/game/preview/garageMenuCamera.ts");
  const { PerspectiveCamera, Vector3 } = await import("three");
  const actor = roomWalker("orbit-test"), lens = new PerspectiveCamera();
  actor.x = GARAGE_FLOOR_BOUNDS.maxX - .28;
  const shot = garageMenuCamera("enter_world", undefined, actor);
  shot.frame(lens, 1380, 780);
  actor.turn(.51, .27);
  shot.orbit(lens, 0, 0);
  const forward = lens.getWorldDirection(new Vector3()).setY(0).normalize();
  assert.ok(Math.abs(forward.x + Math.sin(.73)) < 1e-6);
  const position = lens.position.clone();
  garageMenuCamera("enter_world", undefined, actor).frame(lens, 1380, 780);
  assert.ok(lens.position.distanceTo(position) < 1e-6);
});

test("third person faces the same way standing, backing up, sidestepping and steering through the yaw seam", async () => {
  const { garageMenuCamera } = await import("../src/game/preview/garageMenuCamera.ts");
  const { PerspectiveCamera, Vector3 } = await import("three");
  const actor = newGarageWalker(0, "third-person");
  const shot = garageMenuCamera("enter_world", undefined, actor);
  const eye = new PerspectiveCamera(), look = new Vector3();
  shot.frame(eye, 1365, 768);
  for (const angle of [0, -Math.PI/2, -1.58, .12, 2.5, -3.1]) {
    actor.turn(angle);
    const yaw = actor.yaw;
    for (const [x,y] of [[0,0],[0,-1],[1,0],[-1,0],[0,1],[1,-1]]) {
      const before = new Vector3(actor.x, 0, actor.z);
      actor.step(x, y, 1/60, []);
      // Residual menu orbit and pitch must never become a second steering input.
      shot.orbit(eye, .62, .3);
      eye.getWorldDirection(look).setY(0).normalize();
      assert.ok(look.dot(new Vector3(Math.sin(yaw),0,Math.cos(yaw))) > .99999);
      assert.equal(actor.yaw,yaw);
      if (x || y) {
        const motion = new Vector3(actor.x,0,actor.z).sub(before).normalize();
        assert.ok(Math.abs(motion.dot(look) + y / Math.hypot(x,y)) < 1e-7);
        assert.ok(Math.abs(actor.forward + y / Math.hypot(x,y)) < 1e-7);
        assert.ok(Math.abs(actor.right - x / Math.hypot(x,y)) < 1e-7);
      } else assert.equal(actor.moving,false);
    }
  }
});

test("both walking rigs follow ground distance and return to idle without advancing at a wall", async () => {
  const { readFile } = await import("node:fs/promises");
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { AnimationMixer, Vector3 } = await import("three");
  const server = await createServer({ root: fileURLToPath(new URL("../", import.meta.url)),
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { garageWalkingCycle } = await server.ssrLoadModule("/src/game/characters/garageWalkingCycle.ts");
    const { RosterEmotePlayback } = await server.ssrLoadModule("/src/game/characters/rosterEmotePlayback.ts");
    const { buildEmoteClips, garageBreathing } = await server.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    for (const [gender, name] of [["female", "Vesper"], ["male", "Dorian"]]) {
      const { scene } = await new GLTFLoader().parseAsync(await readFile(
        new URL("./fixtures/villager-" + gender + "-rig.json", import.meta.url), "utf8"), "");
      scene.userData.animationRigName = name;
      const cycle = garageWalkingCycle(scene);
      assert.ok(cycle.stride > .3 && cycle.stride < 2.5);
      const run = garageWalkingCycle(scene, true);
      assert.ok(run.stride > cycle.stride && run.emote.id !== cycle.emote.id);
      const mixer = new AnimationMixer(scene);
      const rest = garageBreathing();
      const bake = emote => buildEmoteClips(scene, [emote])[0];
      const idle = mixer.clipAction(bake(rest)).play();
      const player = new RosterEmotePlayback(mixer, idle, bake);
      player.select(cycle.emote);
      const foot = scene.getObjectByName("foot_l");
      const at = () => foot.getWorldPosition(new Vector3());
      for (let i = 0; i < 12; i++) player.update(1/60, .2);
      const first = at();
      player.update(1/60, .7);
      const second = at();
      assert.ok(first.distanceTo(second) > .04, name);
      player.update(1/60, .7);
      assert.ok(at().distanceTo(second) < 1e-5);
      player.select(run.emote);
      for (let i = 0; i < 12; i++) player.update(1/60, .2);
      const running = at();
      player.update(1/60, .7);
      assert.ok(at().distanceTo(running) > .04, name);
      player.select(rest);
      player.update(1/60);
      assert.ok(Number.isFinite(at().length()));
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    }
  } finally { await server.close(); }
});
