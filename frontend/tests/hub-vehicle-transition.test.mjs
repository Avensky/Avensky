import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { Group, Quaternion, Vector3 } from "three";
import { carSource } from "./fixtures/hubTransitionCar.mjs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const descriptor = (kind = "exit") => ({ id: 1, kind, vehicle: "brz", side: 1, start_tick: 10, duration_ticks: kind === "exit" ? 348 : 342,
  position: [0, 0, 0], rotation: [0, 0, 0, 1], stance: [1.44, .025, -.65], yaw: -.59 });

test("world transitions validate bounded actor metadata, retain authority locks, and cancel local preparation", async t => {
  const dom = new JSDOM("", { url: "http://localhost/", pretendToBeVisual: true });
  const prior = new Map();
  const sent = [];
  class Socket { static OPEN = 1; static CONNECTING = 0; static CLOSED = 3; readyState = 1;
    send(body) { if (typeof body === "string") sent.push(JSON.parse(body)); } close() { this.readyState = 3; } }
  for (const [name, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
    navigator: dom.window.navigator, Event: dom.window.Event, CustomEvent: dom.window.CustomEvent, WebSocket: Socket,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window) })) {
    prior.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  const vite = await createServer({ mode: "staging", define: { "import.meta.env.VITE_RUST_WS_URL": JSON.stringify("ws://localhost:9999") },
    server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  let transport;
  try {
    const { useHubStore: hub, receiveHubActors, resetHub } = await vite.ssrLoadModule("/src/game/hub/hubStore.ts");
    const transition = await vite.ssrLoadModule("/src/game/hub/hubTransitionStore.ts");
    const { useNetworkStore: network } = await vite.ssrLoadModule("/src/store/session/networkStore.ts");
    network.setState({ playerId: "owner", room_id: 7, connected: true });
    const frame = (tick, value = descriptor()) => ({ type: "hub_actors", world_id: 7, tick, actors: [{ id: "owner", feet: [1.44, .025, -.65], yaw: -.59,
      speed: 0, grounded: true, ...(value ? { transition: value } : {}) }] });
    await t.test("only an accepted room frame unlocks, even after the local timer expires", () => {
      receiveHubActors(frame(10), 7);
      assert(transition.hubTransitionLocked());
      const saved = transition.useHubTransitionStore.getState().transitions.owner;
      receiveHubActors(frame(20), 7);
      assert.equal(transition.useHubTransitionStore.getState().transitions.owner, saved, "motion ticks reuse the descriptor resource");
      assert.equal(transition.hubTransitionSeconds(saved, performance.now() + 60_000), 5.8);
      assert(transition.hubTransitionLocked(), "client time cannot grant control");
      receiveHubActors({ ...frame(21, null), world_id: 8 }, 7);
      receiveHubActors(frame(9, null), 7);
      assert(transition.hubTransitionLocked(), "wrong-room and stale frames cannot end the sequence");
      for (const patch of [{ side: 0 }, { vehicle: "supra" }, { duration_ticks: 10000 }, { rotation: [0, 0, 0, 0] },
        { stance: [NaN, 0, 0] }, { start_tick: 400 }, { id: -1 }]) {
        receiveHubActors(frame(22, { ...descriptor(), ...patch }), 7);
        assert.equal(transition.useHubTransitionStore.getState().transitions.owner, saved);
      }
      receiveHubActors(frame(358, null), 7);
      assert.equal(transition.hubTransitionLocked(), false);
      assert(hub.getState().actors.owner, "exit leaves the real walker in the room");
    });
    await t.test("hero and car readiness are both required; cancellation prevents a late request", () => {
      const result = [];
      transition.prepareHubTransition({ actorId: "owner", vehicle: "brz", kind: "exit" }, (...value) => result.push(value));
      assert(transition.hubTransitionLocked());
      transition.hubTransitionAssetReady("other", "hero");
      transition.hubTransitionAssetReady("owner", "hero");
      assert.equal(result.length, 0);
      transition.cancelHubTransitionPreparation();
      transition.hubTransitionAssetReady("owner", "vehicle");
      assert.deepEqual(result, [[false, "cancelled"]]);
      assert.equal(transition.hubTransitionLocked(), false);
      transition.prepareHubTransition({ actorId: "owner", vehicle: "brz", kind: "exit" }, (...value) => result.push(value));
      transition.hubTransitionAssetReady("owner", "hero"); transition.hubTransitionAssetReady("owner", "vehicle");
      assert.deepEqual(result.at(-1), [true]);
      assert.equal(transition.useHubTransitionStore.getState().preparing, null, "a sent request is no longer a cancellable loading operation");
      assert.equal(transition.useHubTransitionStore.getState().awaiting.actorId, "owner");
      assert(transition.hubTransitionLocked());
      receiveHubActors(frame(400, { ...descriptor(), id: 2, start_tick: 400 }), 7);
      assert.equal(transition.useHubTransitionStore.getState().awaiting, null);
      assert(transition.hubTransitionLocked());
      resetHub();
      assert.equal(transition.hubTransitionLocked(), false);
      assert.deepEqual(transition.useHubTransitionStore.getState().transitions, {});
    });
    await t.test("a bounded loading timeout releases control and ignores late asset completion", () => {
      const schedule = globalThis.setTimeout;
      let expire, result;
      try {
        globalThis.setTimeout = (callback, delay) => { assert(delay > 0 && delay <= 15000); expire = callback; return 0; };
        transition.prepareHubTransition({ actorId: "owner", vehicle: "brz", kind: "exit" }, (...value) => { result = value; });
      } finally { globalThis.setTimeout = schedule; }
      expire();
      assert.deepEqual(result, [false, "timeout"]); assert.equal(transition.hubTransitionLocked(), false);
      transition.hubTransitionAssetReady("owner", "hero"); transition.hubTransitionAssetReady("owner", "vehicle");
      assert.deepEqual(result, [false, "timeout"]);
    });
    await t.test("the real request route ignores an older timeout after rejection and a fresh retry", async () => {
      const controls = await vite.ssrLoadModule("/src/game/hub/hubControls.ts");
      const { useUIStore: ui } = await vite.ssrLoadModule("/src/store/menus/uiStore.ts");
      const { useGameStore: game } = await vite.ssrLoadModule("/src/store/presentation/gameStore.ts");
      transport = await vite.ssrLoadModule("/src/net/rustSocket.ts");
      const socket = transport.connectRustServer();
      network.setState({ playerId: "owner", connected: true, room_id: 7, snapshot: { tick: 1, entities: [{ id: "owner", kind: "vehicle", room_id: 7,
        vehicle_id: "brz", position: [0, 0, 0], rotation: [0, 0, 0, 1], speed: 0, gear: 1, rpm: 0 }] } });
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false }); game.setState({ editor: false });
      resetHub(); hub.setState({ world: 7, actors: {} });
      const originalTimer = window.setTimeout, deadlines = [];
      window.setTimeout = (callback, delay) => { if (delay === 3000) { deadlines.push(callback); return 0; } return originalTimer(callback, delay); };
      try {
        const attempt = () => {
          controls.interactInHub(); transition.hubTransitionAssetReady("owner", "hero"); transition.hubTransitionAssetReady("owner", "vehicle");
          return sent.filter(message => message.type === "hub_interact").at(-1);
        };
        const first = attempt(); assert(first);
        socket.onmessage({ data: JSON.stringify({ type: "hub_result", world_id: 7, request: first.request, message: "Stop your car." }) });
        assert.equal(hub.getState().pending, null); assert.equal(transition.hubTransitionLocked(), false);
        const second = attempt(); assert(second.request > first.request);
        assert.equal(deadlines.length, 2);
        deadlines[0]();
        assert.equal(hub.getState().pending, second.request);
        assert.equal(transition.useHubTransitionStore.getState().awaiting.actorId, "owner");
        socket.onmessage({ data: JSON.stringify(frame(401, { ...descriptor(), id: 2, start_tick: 400 })) });
        socket.onmessage({ data: JSON.stringify({ type: "hub_result", world_id: 7, request: second.request, walking: true }) });
        assert.equal(hub.getState().pending, null); assert(transition.hubTransitionLocked());
        deadlines[1](); assert(transition.hubTransitionLocked(), "request recovery cannot clear an accepted authority transition");
        resetHub();
      } finally { window.setTimeout = originalTimer; }
    });
  } finally {
    transport?.disconnectRustServer();
    await vite.close();
    for (const [name, previous] of prior) previous ? Object.defineProperty(globalThis, name, previous) : delete globalThis[name];
    dom.window.close();
  }
});

test("both real-panel bindings move windows/mirrors and full hero poses finish outside before the door closes", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { createHubVehicleRig } = await vite.ssrLoadModule("/src/game/hub/hubVehicleRig.ts");
    const { createHubVehiclePerformance, HUB_EXIT_SECONDS, HUB_ENTER_SECONDS } = await vite.ssrLoadModule("/src/game/hub/hubVehiclePerformance.ts");
    const { createHubCharacterMotion } = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    assert.equal(HUB_EXIT_SECONDS * 60, 348); assert.equal(HUB_ENTER_SECONDS * 60, 342);
    for (const model of ["brz", "camaro"]) for (const side of [-1, 1]) for (const gender of ["female", "male"]) {
      const source = carSource(model), original = source.children.map(node => node.position.clone());
      const rig = createHubVehicleRig(source, model), door = rig.door(side), opposite = rig.door(-side);
      assert(door?.handle); assert(opposite);
      if (model === "camaro") {
        for (const name of side > 0 ? ["LEFT_WINDOW", "MIRROR_LEFT"] : ["RIGHT_WINDOWS", "MIRROR_RIGHT"])
          assert.equal(rig.root.getObjectByName(name).parent, door.pivot, `${name} follows its actual panel`);
      }
      const world = new Group(), car = new Group(), avatar = new Group();
      const { scene: hero } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${gender}-rig.json`, "utf8"), "");
      world.add(car, avatar); car.position.set(8, 0, -4); car.rotation.y = .5; car.add(rig.root);
      const stance = new Vector3(side * (model === "brz" ? 1.44 : 1.60), .025, -.65).applyAxisAngle(new Vector3(0, 1, 0), .5).add(car.position);
      avatar.position.copy(stance); avatar.rotation.y = .5 - side * .59; avatar.add(hero); world.updateMatrixWorld(true);
      const motion = createHubCharacterMotion(hero); motion.reset();
      const feet = ["foot_l", "foot_r"].map(name => hero.getObjectByName(name));
      const planted = feet.map(foot => foot.getWorldPosition(new Vector3()));
      const standingHead = hero.getObjectByName("head").getWorldPosition(new Vector3()).y;
      const actor = { id: "owner", feet: stance.toArray(), yaw: avatar.rotation.y, speed: 0, grounded: true };
      const event = { ...descriptor(), vehicle: model, side, position: car.position.toArray(), rotation: car.quaternion.toArray(), stance: stance.toArray(), yaw: avatar.rotation.y };
      const outer = avatar.matrixWorld.clone(), carMatrix = car.matrixWorld.clone();
      const playback = createHubVehiclePerformance(hero, rig, event, actor, motion);
      assert(playback);
      playback.sample(.3, 1 / 60); assert.equal(door.angle, 0, "the seated release happens before opening");
      playback.sample(1.5, 1 / 60); assert(Math.abs(door.angle - door.open) < .001);
      playback.sample(2.55, 1 / 60);
      assert(feet.some(foot => rig.root.worldToLocal(foot.getWorldPosition(new Vector3())).x * side > 1.0), "near foot plants outside the sill");
      playback.sample(3.75, 1 / 60);
      assert(feet.every(foot => rig.root.worldToLocal(foot.getWorldPosition(new Vector3())).x * side > 1.0), "both shoes are outside before closing");
      playback.sample(4.38, 1 / 60);
      assert(standingHead - hero.getObjectByName("head").getWorldPosition(new Vector3()).y < .15, "the world close has a modest lean, not the garage's deep panel crouch");
      const grip = rig.closingGrip(side).getWorldPosition(new Vector3());
      const handGap = Math.min(...["l", "r"].map(hand => hero.getObjectByName(`middle_01_${hand}`).getWorldPosition(new Vector3()).distanceTo(grip)));
      assert(handGap < .20, `${model}/${side}/${gender} hand follows the actual upper door surface (${handGap})`);
      for (let frame = 226; frame <= 348; frame++) playback.sample(frame / 60, 1 / 60);
      assert(Math.abs(door.angle - door.closed) < .0001);
      assert.equal(opposite.angle, opposite.closed);
      for (let index = 0; index < feet.length; index++) assert(feet[index].getWorldPosition(new Vector3()).distanceTo(planted[index]) < .04, "closing preserves planted shoes");
      assert(avatar.matrixWorld.equals(outer)); assert(car.matrixWorld.equals(carMatrix));
      playback.stop(); assert(hero.position.length() < .0001, "cancellation/completion restores local standing root");
      motion.dispose(); rig.dispose();
      source.children.forEach((node, index) => assert(node.position.equals(original[index]), "the shared source is never articulated"));
    }
  } finally { await vite.close(); }
});

test("world entry keeps the opening grip when sampled late and releases cleanly on cancellation", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { createHubVehicleRig } = await vite.ssrLoadModule("/src/game/hub/hubVehicleRig.ts");
    const { createHubVehiclePerformance, HUB_ENTRY_APPROACH_SECONDS } = await vite.ssrLoadModule("/src/game/hub/hubVehiclePerformance.ts");
    const { createHubCharacterMotion } = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const prepare = async (model, gender, side = 1) => {
      const rig = createHubVehicleRig(carSource(model), model), door = rig.door(side);
      const world = new Group(), car = new Group(), avatar = new Group();
      const { scene: hero } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${gender}-rig.json`, "utf8"), "");
      world.add(car, avatar); car.position.set(8, 0, -4); car.rotation.y = .5; car.add(rig.root);
      const stance = new Vector3(side * (model === "brz" ? 1.44 : 1.60), .025, -.65)
        .applyAxisAngle(new Vector3(0, 1, 0), .5).add(car.position);
      avatar.position.copy(stance); avatar.rotation.y = .5 - side * .59; avatar.add(hero); world.updateMatrixWorld(true);
      const motion = createHubCharacterMotion(hero);
      const actor = { id: "owner", feet: stance.toArray(), yaw: avatar.rotation.y, speed: 0, grounded: true };
      const event = { ...descriptor("enter"), side, vehicle: model, position: car.position.toArray(), rotation: car.quaternion.toArray(),
        stance: stance.toArray(), yaw: avatar.rotation.y };
      const rest = { position: hero.position.clone(), rotation: hero.quaternion.clone(), scale: hero.scale.clone() };
      const playback = createHubVehiclePerformance(hero, rig, event, actor, motion);
      assert(playback && door?.handle);
      const position = name => hero.getObjectByName(name).getWorldPosition(new Vector3());
      const palm = position("middle_01_l").distanceTo(position("hand_l"));
      const pose = () => ["head", "upperarm_l", "lowerarm_l", "middle_01_l", "middle_01_r", "foot_l", "foot_r"].map(position);
      return { hero, rig, door, playback, pose, position, palm, rest, dispose() { playback.stop(); motion.dispose(); rig.dispose(); } };
    };
    // Include exact endpoints, even when neither lands on a render frame.
    for (const gender of ["female", "male"]) for (const side of [1, -1]) for (const hz of [30, 60, 120]) {
      const entry = await prepare("brz", gender, side);
      const hand = side === 1 ? "l" : "r";
      const { position, playback, door, hero } = entry;
      const upper = hero.getObjectByName("upperarm_" + hand);
      const feet = [position("foot_l"), position("foot_r")];
      const times = new Set([.47, .635, .78]);
      for (let frame = 0; frame <= 1.48 * hz; frame++) times.add(frame / hz);
      let previous;
      try {
        for (const t of [...times].sort((a, b) => a - b)) {
          const elapsed = HUB_ENTRY_APPROACH_SECONDS + t;
          const dt = previous ? t - previous.t : 0;
          playback.sample(elapsed, dt);
          const wrist = position("hand_" + hand), head = position("head");
          const label = `BRZ/${gender}/${hand} at ${hz} Hz, ${t}s`;
          if (previous) {
            assert(wrist.distanceTo(previous.wrist) < 4.5 * dt, `${label} wrist speed`);
            assert(head.distanceTo(previous.head) < 3.2 * dt, `${label} body turn`);
            assert(upper.quaternion.angleTo(previous.rotation) < 30 * dt, `${label} shoulder turn`);
          }
          previous = { t, wrist, head, rotation: upper.quaternion.clone() };
          if (t < .47 || t > .78) continue;
          const target = door.handle.getWorldPosition(new Vector3());
          assert(position("middle_01_" + hand).distanceTo(target) < .001, `${label} grip`);
          assert(position("foot_l").distanceTo(feet[0]) < .001 && position("foot_r").distanceTo(feet[1]) < .001, `${label} planted feet`);
          if (t !== .635) continue;
          const late = await prepare("brz", gender, side);
          try {
            late.playback.sample(elapsed, 0);
            const visible = entry.pose();
            late.pose().forEach((point, i) => assert(point.distanceTo(visible[i]) < .000001, `${label} late start`));
            late.playback.stop();
            assert.equal(late.door.angle, late.door.closed);
            assert(late.hero.position.distanceTo(late.rest.position) < .000001, `${label} cancel`);
          } finally { late.dispose(); }
        }
      } finally { entry.dispose(); }
    }
    // The server places the Camaro stance 1.05 + .55 m from the center.
    // Sample the whole latch interval, including the first reach and release.
    for (const gender of ["female", "male"]) {
      const { playback, hero, position, door, dispose } = await prepare("camaro", gender);
      try {
        const upper = hero.getObjectByName("upperarm_l");
        const left = position("foot_l"), right = position("foot_r");
        const span = position("upperarm_l").distanceTo(position("lowerarm_l")) + position("lowerarm_l").distanceTo(position("hand_l"));
        let previous;
        for (let frame = 0; frame <= 125; frame++) {
          playback.sample(HUB_ENTRY_APPROACH_SECONDS + frame / 100, .01);
          const elbow = position("lowerarm_l"), wrist = position("hand_l");
          const label = `camaro/${gender} at ${frame / 100}s`;
          if (previous) {
            assert(upper.quaternion.angleTo(previous.rotation) < .25, `${label} upper arm turns continuously`);
            assert(elbow.distanceTo(previous.elbow) < .055, `${label} elbow stays on the same arc`);
            assert(wrist.distanceTo(previous.wrist) < .075, `${label} wrist stays continuous`);
          }
          previous = { rotation: upper.quaternion.clone(), elbow, wrist };
          if (frame < 47 || frame > 78) continue;
          const target = door.handle.getWorldPosition(new Vector3());
          assert(position("middle_01_l").distanceTo(target) < .001, `${label} left hand holds the moving handle`);
          assert(position("middle_01_r").distanceTo(target) > .20, `${label} right hand stays clear`);
          assert(Math.abs(position("upperarm_l").distanceTo(elbow) + elbow.distanceTo(wrist) - span) < .00001, `${label} preserves arm length`);
          assert(position("foot_l").distanceTo(left) < .001 && position("foot_r").distanceTo(right) < .001, `${label} keeps both feet planted`);
        }
      } finally { dispose(); }
    }
    for (const model of ["brz", "camaro"]) for (const gender of ["female", "male"]) {
      const sequential = await prepare(model, gender);
      let late;
      try {
        for (const seconds of [0, .3, HUB_ENTRY_APPROACH_SECONDS])
          sequential.playback.sample(seconds, 1 / 60);
        for (const phase of [.31, .74, .98]) {
          late?.dispose(); late = await prepare(model, gender);
          const elapsed = HUB_ENTRY_APPROACH_SECONDS + phase;
          sequential.playback.sample(elapsed, 1 / 60); late.playback.sample(elapsed, 0);
          assert(Math.abs(sequential.door.angle - late.door.angle) < .000001, "a late observer samples the same door phase");
          const visible = sequential.pose();
          late.pose().forEach((point, index) => assert(point.distanceTo(visible[index]) < .000001, "late reach, grip and release use the same visible hero pose"));
          if (phase !== .74) continue;
          const target = sequential.door.handle.getWorldPosition(new Vector3());
          const gap = sequential.position("middle_01_l").distanceTo(target);
          const shoulder = sequential.position("upperarm_l"), elbow = sequential.position("lowerarm_l"), wrist = sequential.position("hand_l");
          const armSpan = shoulder.distanceTo(elbow) + elbow.distanceTo(wrist);
          const fingers = new Vector3(0, 0, 1).applyQuaternion(sequential.door.pivot.getWorldQuaternion(new Quaternion()));
          const wristTarget = target.clone().addScaledVector(fingers, -sequential.palm);
          const reachResidual = Math.max(0, shoulder.distanceTo(wristTarget) - armSpan + .0001);
          assert(gap <= reachResidual + .00001, `${model}/${gender}: only measured arm reach limits full contact (${gap})`);
          const baseline = { brz: { female: 0, male: .00947935 }, camaro: { female: 0, male: 0 } };
          assert(gap <= baseline[model][gender] + .00001, `${model}/${gender}: full grip never regresses from the measured baseline`);
          assert(sequential.position("middle_01_r").distanceTo(target) > .20, "the right hand stays out of the opening grip");
        }
        const rotation = late.hero.quaternion.clone();
        late.playback.stop();
        assert(late.hero.position.distanceTo(late.rest.position) < .000001, "cancellation restores the standing root");
        assert(late.hero.quaternion.angleTo(late.rest.rotation) < .000001);
        assert(late.hero.scale.distanceTo(late.rest.scale) < .000001);
        assert(late.hero.quaternion.angleTo(rotation) > .01, "the active entry rotation was released");
        assert.equal(late.door.angle, late.door.closed);
        assert.equal(late.rig.door(-1).angle, late.rig.door(-1).closed, "the opposite door stays closed");
        const stopped = late.pose();
        late.playback.sample(3, 1 / 60);
        late.pose().forEach((point, index) => assert(point.distanceTo(stopped[index]) < .000001, "cancelled entry cannot resume its hand motion"));
      } finally { sequential.dispose(); late?.dispose(); }
    }
  } finally { await vite.close(); }
});
