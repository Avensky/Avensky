import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { AnimationMixer, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("the garage fits directional motion to both hero skeletons and keeps the supporting leg when changing pace", async t => {
  const server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)), configFile: false, appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] },
  });
  t.after(() => server.close());
  const load = id => server.ssrLoadModule("/src/game/" + id + ".ts");
  const { garageWalkingCycle, GarageStride, resolveGarageMotion } = await load("characters/garageWalkingCycle");
  const { RosterEmotePlayback } = await load("characters/rosterEmotePlayback");
  const { buildEmoteClips, garageBreathing } = await load("characters/garageEmotes");
  const { measureHubGait } = await load("hub/measureHubGait");
  const { fitRunning } = await load("hub/fitRunning");

  for (const [gender, name] of [["female", "Vesper"], ["male", "Dorian"]]) {
    const { scene } = await new GLTFLoader().parseAsync(
      await readFile(new URL("./fixtures/villager-" + gender + "-rig.json", import.meta.url), "utf8"), "");
    scene.userData.animationRigName = name;
    const rig = measureHubGait(scene);
    const bake = emote => buildEmoteClips(scene, [emote])[0];
    const foot = side => scene.getObjectByName("foot_" + side).getWorldPosition(new Vector3());
    const walk = garageWalkingCycle(scene);
    const run = garageWalkingCycle(scene, true);
    assert.deepEqual(walk.emote.keys, rig.walk.keys);
    assert.deepEqual(run.emote.keys[12][1], fitRunning(.25, "run", rig));

    for (const running of [false, true]) for (let dir = 1; dir < 8; ++dir) {
      const cycle = garageWalkingCycle(scene, running, dir);
      const mixer = new AnimationMixer(scene);
      const action = mixer.clipAction(bake(cycle.emote)).play();
      action.paused = true;
      const label = [name, running ? "run" : "walk", dir].join(" ");
      const angle = dir * Math.PI / 4;
      const step = new Vector3(-Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(cycle.stride);
      let first;
      for (let frame = 0; frame <= 48; frame++) {
        action.time = frame / 48;
        mixer.update(0);
        const left = foot("l"), right = foot("r");
        assert.ok(left.x - right.x > .13, label + " keeps shoes apart on closing steps");
        assert.ok(scene.position.y > -.16 && scene.position.y <= .01, label + " keeps the hips upright");
        first ??= left.clone();
        if (frame === 48) assert.ok(left.distanceTo(first) < .001, label + " closes the loop");
        if (frame <= (running ? 10 : 19)) {
          // The planted ankle moves only as far as its heel-to-toe roll.
          const planted = left.addScaledVector(step, action.time);
          assert.ok(Math.abs(planted.x - first.x) < .006, label + " holds lateral contact");
          assert.ok(Math.abs(planted.z - first.z) < .024, label + " holds longitudinal contact");
        }
      }
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    }

    const mixer = new AnimationMixer(scene);
    const rest = garageBreathing();
    const roster = new RosterEmotePlayback(mixer, mixer.clipAction(bake(rest)).play(),
      emote => bake(resolveGarageMotion(scene, emote)));
    const clock = new GarageStride();
    const walker = { distance: 37.2, running: false, forward: 1, right: 0 };
    for (let frame = 0; frame < 12; frame++) clock.sample(scene, roster, walker, 1/60);
    const previous = roster.active;
    const phase = previous.time;
    walker.running = true;
    walker.distance += run.stride * .03;
    clock.sample(scene, roster, walker, 1/60);
    assert.notEqual(previous, roster.active);
    assert.ok(Math.abs(roster.active.time - (phase + .03) % 1) < .00001);
    assert.equal(previous.time, roster.active.time, "both feet stay in phase during a shift");
    const stopped = roster.active.time;
    clock.sample(scene, roster, walker, 1/60);
    assert.equal(roster.active.time, stopped, "no distance means no foot travel");
    roster.select(rest);
    for (let frame = 0; frame < 12; frame++) roster.update(1/60);
    assert.equal(roster.blending, false);
    assert.equal(previous.isScheduled(), false);
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  }
});
