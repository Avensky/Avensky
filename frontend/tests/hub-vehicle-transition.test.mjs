import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { createServer } from "vite";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from "three";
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
      ui.setState({ screen: "sandbox", overlay: null, isModeLoading: false }); game.setState({ editor: false, screen: "sandbox" });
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

function carSource(model) {
  const car = new Group();
  const add = (name, size, at) => {
    const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial());
    mesh.name = name; mesh.position.fromArray(at); car.add(mesh); return mesh;
  };
  add("BODY", [1.75, .65, 4.2], [0, .65, 0]);
  for (const side of [-1, 1]) {
    const left = side > 0;
    const prefix = left ? "LEFT" : "RIGHT";
    const panel = model === "camaro" ? `DOOR_${prefix}` : side < 0 ? "Mesh140_body_0" : "Mesh155_body_0";
    add(panel, [.08, .72, 1.35], [side * .86, .63, -.04]);
    if (model === "camaro") {
      add(`DOOR_${prefix}_6`, [.07, .36, .8], [side * .71, .68, 0]);
      add(left ? "LEFT_WINDOW" : "RIGHT_WINDOWS", [.035, .27, 1.02], [side * .69, 1.13, -.15]);
      add(`MIRROR_${prefix}`, [.17, .15, .23], [side * .94, 1.02, .39]);
    } else {
      add(side < 0 ? "Mesh141_body_0" : "Mesh156_body_0", [.055, .06, .15], [side * .91, .70, -.40]);
      add(side < 0 ? "WINDOW_FRONT_LEFT" : "WINDOW_FRONT_RIGHT", [.035, .27, 1.02], [side * .69, 1.10, -.15]);
    }
  }
  return car;
}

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
      for (let frame = 226; frame <= 348; frame++) {
        playback.sample(frame / 60, 1 / 60);
        if (model !== "brz" || side !== 1) continue;
        for (const [index, foot] of feet.entries()) {
          const slip = foot.getWorldPosition(new Vector3()).distanceTo(planted[index]);
          assert(slip < .001, `${gender} foot ${index} moved ${slip} m during close at ${frame}`);
        }
        if (frame === 278) {
          const panel = rig.closingGrip(side).getWorldPosition(new Vector3());
          const gap = Math.min(...["l", "r"].map(hand =>
            hero.getObjectByName("middle_01_" + hand).getWorldPosition(new Vector3()).distanceTo(panel)));
          assert(gap > .18, "release the glass before the swing reaches the sleeve");
        }
        if (frame === 292) assert(hero.position.z < -.12, "hips shift back over the feet as the panel passes");
        if (frame === 335) assert(hero.position.length() < .0001, "return to the standing stance before handoff");
      }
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

test("world driver entry keeps the left-hand grip when sampled late and releases cleanly on cancellation", async () => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { createHubVehicleRig } = await vite.ssrLoadModule("/src/game/hub/hubVehicleRig.ts");
    const { createHubVehiclePerformance, HUB_ENTRY_APPROACH_SECONDS } = await vite.ssrLoadModule("/src/game/hub/hubVehiclePerformance.ts");
    const { createHubCharacterMotion } = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const prepare = async (model, gender, atOrigin = false, vest = null, native = false) => {
      const rig = createHubVehicleRig(carSource(model), model), door = rig.door(1);
      const world = new Group(), car = new Group(), avatar = new Group();
      const { scene: hero } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${gender}-rig.json`, "utf8"), "");
      if (native) hero.userData.avenskyRig = "rook-dorian-v1";
      if (vest) {
        const layer = new Group();
        layer.userData.rookLayerId = "rook-medieval:vest-outfit-" + vest;
        const shirt = new Group();
        shirt.userData.rookLayerId = "rook-medieval:outfit-" + vest;
        hero.add(layer, shirt);
      }
      world.add(car, avatar);
      if (!atOrigin) { car.position.set(8, 0, -4); car.rotation.y = .5; }
      car.add(rig.root);
      const stance = new Vector3(model === "brz" ? 1.44 : 1.60, .025, -.65)
        .applyAxisAngle(new Vector3(0, 1, 0), car.rotation.y).add(car.position);
      avatar.position.copy(stance); avatar.rotation.y = car.rotation.y - .59; avatar.add(hero); world.updateMatrixWorld(true);
      const motion = createHubCharacterMotion(hero);
      const actor = { id: "owner", feet: stance.toArray(), yaw: avatar.rotation.y, speed: 0, grounded: true };
      const event = { ...descriptor("enter"), vehicle: model, position: car.position.toArray(), rotation: car.quaternion.toArray(),
        stance: stance.toArray(), yaw: avatar.rotation.y };
      const rest = { position: hero.position.clone(), rotation: hero.quaternion.clone(), scale: hero.scale.clone() };
      const playback = createHubVehiclePerformance(hero, rig, event, actor, motion);
      assert(playback && door?.handle);
      const position = name => hero.getObjectByName(name).getWorldPosition(new Vector3());
      const palm = position("middle_01_l").distanceTo(position("hand_l"));
      const pose = () => ["head", "upperarm_l", "lowerarm_l", "middle_01_l", "middle_01_r", "foot_l", "foot_r"].map(position);
      return { hero, rig, door, playback, pose, position, palm, rest, dispose() { playback.stop(); motion.dispose(); rig.dispose(); } };
    };
    for (const [model, gender, vest] of [
      ["brz", "female"], ["brz", "male"], ["camaro", "female"], ["camaro", "male"],
      ["brz", "male", "04"], ["brz", "male", "05"],
    ]) {
      const sequential = await prepare(model, gender, false, vest);
      let late;
      try {
        for (const seconds of [0, .3, HUB_ENTRY_APPROACH_SECONDS])
          sequential.playback.sample(seconds, 1 / 60);
        for (const phase of [.31, .74, .98]) {
          late?.dispose(); late = await prepare(model, gender, false, vest);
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
          // The unchanged 543382d fixture already exceeds the Camaro male's
          // arm span. Preserve that measured limit, rather than widening a
          // universal contact tolerance or presenting it as exact contact.
          const baseline = { brz: { female: 0, male: .00947935 }, camaro: { female: .04021553, male: .08965404 } };
          assert(gap <= baseline[model][gender] + .00001, `${model}/${gender}: full grip never regresses from the measured baseline`);
          assert(sequential.position("middle_01_r").distanceTo(target) > .20, "the right hand stays out of the opening grip");
        }
        if (model === "brz") {
          // Exercise every frame of the exterior reach in a translated, rotated world.
          // A direct wrist lerp used to take the forearm through the lower ribs.
          const { hero, playback, position, door } = sequential;
          const local = name => hero.worldToLocal(position(name));
          const feet = ["foot_l", "foot_r"];
          let planted, previous, peak = 0, closest = Infinity, worstGap = 0, slip = 0;
          let lastForearm, peakRoll = 0, lastElbow, peakElbow = 0;
          for (let tick = 39; tick <= 114; tick++) {
            playback.sample(tick / 60, 1 / 60);
            const wrist = local("hand_l"), elbow = local("lowerarm_l"), spine = local("spine_02");
            for (const joint of [wrist, elbow, elbow.clone().lerp(wrist, .5), local("middle_01_l")])
              closest = Math.min(closest, Math.hypot(joint.x - spine.x, joint.z - spine.z));
            const forearm = hero.getObjectByName("lowerarm_l").getWorldQuaternion(new Quaternion());
            if (lastForearm) peakRoll = Math.max(peakRoll, lastForearm.angleTo(forearm));
            if (lastElbow) peakElbow = Math.max(peakElbow, lastElbow.distanceTo(elbow));
            lastForearm = forearm;
            lastElbow = elbow;
            const world = position("hand_l");
            if (previous) peak = Math.max(peak, previous.distanceTo(world));
            previous = world;
            if (tick < 68) continue;
            planted ??= feet.map(position);
            feet.forEach((name, index) => { slip = Math.max(slip, planted[index].distanceTo(position(name))); });
            if (tick <= 85) {
              const gap = position("middle_01_l").distanceTo(door.handle.getWorldPosition(new Vector3()));
              worstGap = Math.max(worstGap, gap);
            }
          }
          assert(closest > .18, `${gender}: keep the left arm outside the spine guard (${closest})`);
          if (vest) {
            assert(peakRoll < .55, `Outfit ${vest}: bound forearm rotation at grip boundaries (${peakRoll})`);
            assert(peakElbow < .06, `Outfit ${vest}: bound elbow travel at grip boundaries (${peakElbow})`);
          }
          assert(peak < .075, `${gender}: bound wrist travel per 60 Hz frame (${peak})`);
          assert(slip < .001, `${gender}: feet stay planted through the pull and release (${slip})`);
          assert(worstGap < .01, `${gender}: stay within 1 cm of the moving grip (${worstGap})`);
          const origin = await prepare(model, gender, true, vest);
          try {
            for (const tick of [49, 60, 72, 85, 87, 91, 105, 126, 140, 156, 168, 180, 192]) {
              playback.sample(tick / 60, 1 / 60);
              origin.playback.sample(tick / 60, 1 / 60);
              for (const name of ["hand_l", "hand_r", "lowerarm_l", "foot_l", "foot_r"]) {
                const other = origin.hero.worldToLocal(origin.position(name));
                assert(local(name).distanceTo(other) < .0001, `${name}: independent of parked position and yaw at ${tick}`);
              }
            }
          } finally { origin.dispose(); }
          for (const tick of [126, 140, 156, 168, 180, 192]) {
            playback.sample(tick / 60, 1 / 60);
            const spine = local("spine_02");
            for (const [side, sign] of [["l", 1], ["r", -1]]) {
              const wrist = local("hand_" + side);
              assert((wrist.x - spine.x) * sign > .07, `${gender}/${side}: wrist crossed the body at ${tick}`);
              assert(Math.hypot(wrist.x - spine.x, wrist.z - spine.z) > .20, "clear of the torso at the sill");
            }
          }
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
    // The fixture checks the calibrated target and continuity. Only the
    // private triangle replay can establish clearance at the fingertips.
    for (const vest of [null, "04", "05"]) {
      const entry = await prepare("brz", "male", false, vest, true);
      const late = await prepare("brz", "male", true, vest, true);
      try {
        const { hero, playback, position, door } = entry;
        let previous;
        for (let tick = 39; tick <= 114; tick++) {
          playback.sample(tick / 60, 1 / 60);
          const wrist = position("hand_l"), elbow = position("lowerarm_l");
          const rotation = hero.getObjectByName("lowerarm_l").getWorldQuaternion(new Quaternion());
          if (previous) {
            assert(wrist.distanceTo(previous.wrist) < .075, `wrist at ${tick}`);
            assert(elbow.distanceTo(previous.elbow) < .06, `elbow at ${tick}`);
            assert(rotation.angleTo(previous.rotation) < .55, `forearm at ${tick}`);
          }
          previous = { wrist, elbow, rotation };
          if (tick < 68 || tick > 85) continue;
          const offset = position("middle_01_l").sub(door.handle.getWorldPosition(new Vector3()))
            .applyQuaternion(door.pivot.getWorldQuaternion(new Quaternion()).invert());
          assert(offset.distanceTo(new Vector3(.069, 0, .005)) < .0001, `moving handle at ${tick}: ${offset.toArray()}`);
          if (tick === 78) {
            late.playback.sample(tick / 60, 0);
            assert(hero.worldToLocal(wrist.clone()).distanceTo(late.hero.worldToLocal(late.position("hand_l"))) < .0001);
            late.playback.stop();
            assert.equal(late.door.angle, late.door.closed);
          }
        }
      } finally { entry.dispose(); late.dispose(); }
    }
  } finally { await vite.close(); }
});
