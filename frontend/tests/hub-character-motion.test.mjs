import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("hub locomotion retargets the shipped male and female bone axes without moving the network frame", async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { createHubCharacterMotion, createHubCharacterEmotes, measureHubGait, hubMotionWeights } = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const { buildEmoteClips } = await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const { prepareVillager } = await vite.ssrLoadModule("/src/game/characters/villagerModel.ts");
    for (const female of [false, true]) await t.test(female ? "Vesper" : "Rook", async () => {
      const { scene } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${female ? "female" : "male"}-rig.json`, "utf8"), "");
      const model = prepareVillager(scene, { female, fitted: !female });
      const root = model.root;
      const base = root.position.clone(), facing = root.quaternion.clone();
      const feet = ["foot_l", "foot_r"].map(name => root.getObjectByName(name));
      const hands = ["hand_l", "hand_r"].map(name => root.getObjectByName(name));
      assert.ok([...feet, ...hands].every(Boolean), "the fixture contains the shipped rig joints");
      const rig = measureHubGait(root);
      assert.equal(!!rig.walk, female);
      if (rig.walk) assert.ok(Math.abs(120 * 1.05 / rig.walk.distance - 112.5) < .01, "review-speed walking cadence");
      if (female) {
        const incomplete = new Group();
        incomplete.userData.animationRigName = "Vesper";
        assert.equal(measureHubGait(incomplete).walk, undefined);
        const flares = new Group();
        flares.name = "wardrobe-pants-04";
        root.add(flares);
        const trousers = measureHubGait(root).walk;
        assert.equal(trousers.distance, rig.walk.distance);
        let widened = false;
        trousers.keys.forEach(([, pose], i) => {
          const original = rig.walk.keys[i][1];
          assert.deepEqual(pose.wrists, original.wrists);
          for (const side of ["l", "r"]) {
            const foot = pose.feet[side], baseline = original.feet[side];
            assert.deepEqual(foot.slice(1), baseline.slice(1));
            if (foot[1] <= .065) assert.equal(foot[0], baseline[0]);
            if (Math.abs(foot[0] - baseline[0]) > .01) widened = true;
          }
        });
        assert.ok(widened, "visible Ribbon flares widen the raised foot only");
        flares.visible = false;
        assert.deepEqual(measureHubGait(root).walk, rig.walk);
        root.remove(flares);
      }
      const clips = buildEmoteClips(root, createHubCharacterEmotes(rig));
      for (const clip of clips) {
        const positions = clip.tracks.find(track => track.name === `${root.uuid}.position`);
        assert.ok(positions);
        for (let index = 0; index < positions.values.length; index += 3) {
          assert.ok(Math.abs(positions.values[index] - base.x) < 1e-6);
          assert.ok(Math.abs(positions.values[index + 2] - base.z) < 1e-6, `${clip.name} has no horizontal root travel`);
        }
        if (["idle", "walk", "brisk", "run", "backWalk", "backRun", "tread", "swim", "talk"].some(name => clip.name === `hub-${name} ${name}`)) {
          for (const track of clip.tracks) {
            const size = track.getValueSize();
            for (let channel = 0; channel < size; ++channel) assert.ok(Math.abs(track.values[channel] - track.values.at(channel - size)) < 1e-6,
              `${clip.name} closes its ${track.name} loop without a snap`);
          }
        }
      }
      const motion = createHubCharacterMotion(root);
      const outer = new Group(); outer.position.set(14, 6, -22); outer.rotation.y = 1.3; outer.add(root);
      const local = joint => root.worldToLocal(joint.getWorldPosition(new Vector3()));
      root.updateWorldMatrix(true, true);
      const frame = outer.matrix.clone();
      const restFeet = feet.map(local), restHands = hands.map(local);
      const footZ = [[], []], handZ = [[], []];
      const walking = Object.freeze({ speed: 2.45, grounded: true });
      for (let index = 0; index < 180; ++index) {
        motion.update(1 / 60, walking, undefined, index * 1000 / 60);
        feet.forEach((joint, side) => footZ[side].push(local(joint).z));
        hands.forEach((joint, side) => handZ[side].push(local(joint).z));
        assert.ok(Math.abs(root.position.x - base.x) < 1e-6 && Math.abs(root.position.z - base.z) < 1e-6);
        assert.ok(root.quaternion.angleTo(facing) < 1e-6, "network yaw is not replaced by a garage turn");
      }
      assert.deepEqual(outer.position.toArray(), [14, 6, -22]);
      assert.equal(outer.rotation.y, 1.3);
      assert.deepEqual(outer.matrix.elements, frame.elements, "motion does not write the actor's outer transform");
      for (let side = 0; side < 2; ++side) {
        assert.ok(Math.max(...footZ[side]) - Math.min(...footZ[side]) > .3, "both real legs take an in-place step");
        assert.ok(Math.max(...handZ[side]) - Math.min(...handZ[side]) > .08, "the imported shoulder axes produce an arm swing");
      }
      motion.reset(); outer.updateMatrixWorld(true);
      const groundMarkers = ['l', 'r'].map(side => ['foot', 'ball'].map(name => root.getObjectByName(`${name}_${side}`)));
      const standingMarkers = groundMarkers.map(markers => markers.map(joint => joint.getWorldPosition(new Vector3()).y));
      const running = [];
      for (let index = 0; index < 90; ++index) {
        motion.update(1 / 60, { speed: 5.15, grounded: true });
        if (index > 30) running.push({ rise: root.position.y - base.y,
          clearance: groundMarkers.map((markers, side) => Math.min(...markers.map((joint, marker) =>
            joint.getWorldPosition(new Vector3()).y - standingMarkers[side][marker]))),
        });
      }
      // Root range alone mistook the old toe-off height snap for desirable
      // bounce. Require grounded load absorption and actual bilateral foot
      // clearance instead; a rolled heel with a planted ball is still support.
      const support = running.filter(frame => frame.clearance.some(height => Math.abs(height) < .012));
      const flight = running.filter(frame => frame.clearance.every(height => height > .02));
      assert.ok(support.length > 2, 'running retains observable support intervals');
      assert.ok(flight.length > 2, 'both ankles and balls clear their standing plane during flight');
      assert.ok(running.every(frame => frame.rise > -.2 && frame.rise < .04), 'the pelvis stays in a bounded running range');
      const compressed = Math.min(...support.map(frame => frame.rise));
      assert.ok(compressed < -.05, 'the support leg absorbs load below the standing pelvis');
      assert.ok(Math.max(...flight.map(frame => frame.rise)) > compressed + .02,
        'the pelvis recovers from compressed support while both feet are airborne');
      for (let index = 0; index < 50; ++index) motion.update(1 / 60, { speed: 0, grounded: false });
      feet.forEach((joint, side) => assert.ok(local(joint).y > restFeet[side].y + .1, "airborne feet follow the retargeted tuck"));
      for (let index = 0; index < 80; ++index) motion.update(1 / 60, { speed: 0, grounded: true });
      feet.forEach((joint, side) => assert.ok(local(joint).distanceTo(restFeet[side]) < .002, "landing returns the shoes to their rest baseline"));
      hands.forEach((joint, side) => assert.ok(local(joint).distanceTo(restHands[side]) < .02));
      const head = root.getObjectByName("head"), pelvis = root.getObjectByName("pelvis");
      const relative = joint => outer.worldToLocal(joint.getWorldPosition(new Vector3()));
      for (const speed of [0, 1.7, 0]) {
        for (let i = 0; i < 120; ++i) {
          motion.update(1 / 60, { speed, swimming: true, grounded: false });
          const face = relative(head);
          assert.ok(face.y > .79, "the head stays above water while the stroke blends");
          if (i < 45) continue;
          const hips = relative(pelvis);
          assert.ok(hips.y < .79, "swimming keeps the hips below water");
          if (speed) assert.ok(face.z > hips.z + .36 && feet.every(foot => relative(foot).z < hips.z - .45),
            "the swimmer leads with the head and kicks behind the hips");
          else assert.ok(Math.abs(face.z - hips.z) < .25, "the swimmer treads upright");
        }
      }
      assert.deepEqual(outer.position.toArray(), [14, 6, -22], "floating never moves the network frame");
      for (const [speed, direction] of [[1.05, 1], [2.45, 1], [5.15, 1], [1.35, -1], [2.45, -1], [2.8, -1], [5.15, -1]]) {
        outer.position.set(0, 0, 0); outer.rotation.y = 0; outer.updateMatrixWorld(true); motion.reset();
        const standing = feet.map(joint => joint.getWorldPosition(new Vector3()));
        const facing = feet.map(joint => joint.getWorldQuaternion(new Quaternion()).normalize());
        let previous;
        const velocities = [];
        // Include at least three full strides after the fade at walking speed.
        const frames = speed === 1.05 ? 600 : 360;
        for (let frame = 0; frame < frames; ++frame) {
          const distance = direction * speed * frame / 120;
          outer.position.z = distance; outer.updateMatrixWorld(true);
          motion.update(1 / 120, { speed, grounded: true, feet: [0, 0, distance], yaw: 0 });
          const samples = feet.map((joint, side) => {
            const position = joint.getWorldPosition(new Vector3());
            return { position, contact: Math.abs(position.y - standing[side].y) < .004
              && joint.getWorldQuaternion(new Quaternion()).normalize().angleTo(facing[side]) < .015 };
          });
          if (frame > 90) {
            const track = samples[0].position.x - samples[1].position.x;
            assert.ok(track > .11 && track < (female ? .16 : .19),
              `speed ${speed}, direction ${direction} keeps the shoes on separate, narrow tracks (${track})`);
          }
          if (frame > 90 && previous) samples.forEach((sample, side) => {
            if (sample.contact && previous[side].contact) velocities.push(Math.abs(sample.position.z - previous[side].position.z) * 120);
          });
          previous = samples;
        }
        assert.ok(velocities.length > 35, `speed ${speed}, direction ${direction}: only ${velocities.length} consecutive planted samples`);
        velocities.sort((a, b) => a - b);
        const typicalSlip = velocities[Math.floor(velocities.length * .95)];
        assert.ok(typicalSlip < .18, `grounded ${speed} m/s direction ${direction} keeps95% of planted samples below0.18 m/s slip (${typicalSlip})`);
        motion.update(1 / 60, { speed, grounded: false });
        const outerPosition = outer.position.clone(); motion.reset();
        assert.ok(outer.position.equals(outerPosition), "reset does not translate the actor during a vehicle handoff");
        feet.forEach((joint, side) => assert.ok(local(joint).distanceTo(restFeet[side]) < .00001,
          "reset immediately removes running/airborne blend before a vehicle pose captures planted feet"));
      }
      motion.reset();
      // Test the rendered stride across pace changes, not just the slow fitted keys.
      const knees = ["calf_l", "calf_r"].map(name => root.getObjectByName(name));
      for (const rate of [30, 60, 120]) {
        let crossing = 0;
        for (let i = 1; i <= rate / 4; ++i) {
          motion.update(1 / rate, { speed: 2.45, grounded: true, yaw: 0, feet: [0, 0, i * 2.45 / rate] });
          if (local(feet[0]).z < local(feet[1]).z) { crossing = i / rate; break; }
        }
        assert.ok(crossing > .14 && crossing < .20, `first step at ${rate} Hz passes at ${crossing}s`);
        motion.reset();
        let z = 0;
        for (const speed of [1.05, 1.65, 2.45, 3.4, 5.15, 2.45, 0]) {
          for (let i = 0; i < rate; ++i) {
            z += speed / rate;
            motion.update(1 / rate, { speed, grounded: true, yaw: 0, feet: [0, 0, z] });
            if (!speed || i < rate / 2) continue;
            const track = local(feet[0]).x - local(feet[1]).x;
            const kneeGap = local(knees[0]).x - local(knees[1]).x;
            assert.ok(track > .11 && track < .19 && kneeGap > .12 && kneeGap < .23,
              `${speed} m/s at ${rate} Hz, ankle gap ${track}, knee gap ${kneeGap}`);
          }
        }
        feet.forEach((joint, side) => assert.ok(local(joint).distanceTo(restFeet[side]) < .002, "stop returns to standing"));
        motion.reset();
      }
      const presentation = { feet: [0, 0, 0], yaw: 0 };
      // A newer moving snapshot may arrive before the rendered frame has
      // advanced. The rig must follow the frame that is actually on screen.
      for (let frame = 0; frame < 60; ++frame) motion.update(1 / 60, { speed: 5.15, grounded: true, presentation });
      feet.forEach((joint, side) => assert.ok(local(joint).distanceTo(restFeet[side]) < .002,
        'stationary displayed feet do not play a running gait from a newer server speed'));
      const shownSteps = [];
      for (let frame = 0; frame < 120; ++frame) {
        presentation.feet[2] = frame * 2.45 / 60;
        motion.update(1 / 60, { speed: 0, grounded: true, presentation });
        shownSteps.push(local(feet[0]).z);
      }
      assert.ok(Math.max(...shownSteps) - Math.min(...shownSteps) > .3,
        'displayed travel still animates both legs while the latest snapshot is already stopped');
      motion.dispose(); motion.dispose(); model.dispose();
    });
    await t.test("gesture timing is bounded by confirmed starts, grounded state and walking speed", () => {
      const idle = { speed: 0, grounded: true };
      assert.equal(hubMotionWeights(idle, { kind: "catch", startedAt: 1000 }, 1599).weights.catch, 0);
      assert.equal(hubMotionWeights(idle, { kind: "catch", startedAt: 1000 }, 1600).weights.catch, 1);
      assert.equal(hubMotionWeights(idle, { kind: "catch", startedAt: 1000 }, 2801).weights.catch, 0);
      assert.equal(hubMotionWeights(idle, { kind: "toss", startedAt: 1000 }, 1290).weights.toss, 1);
      assert.equal(hubMotionWeights(idle, { kind: "toss", startedAt: 1000 }, 2301).weights.toss, 0);
      assert.equal(hubMotionWeights({ speed: 2.45, grounded: true }, { kind: "talk", startedAt: 0 }, 1200).weights.talk, 0);
      assert.equal(hubMotionWeights({ speed: 0, grounded: false }, { kind: "talk", startedAt: 0 }, 1200).weights.air, 1);
      for (const speed of [-3, 0, .1, 2.45, 5.1, 20, Number.NaN, Infinity]) {
        const { weights } = hubMotionWeights({ speed, grounded: true });
        assert.ok(Object.values(weights).every(value => Number.isFinite(value) && value >= 0 && value <= 1));
        assert.ok(Math.abs(Object.values(weights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9);
      }
    });
  } finally {
    await vite.close();
  }
});
