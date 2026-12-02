import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Group, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createServer } from "vite";

test("hub locomotion retargets the shipped male and female bone axes without moving the network frame", async t => {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", logLevel: "error" });
  try {
    const { createHubCharacterMotion, HUB_CHARACTER_EMOTES, hubMotionWeights } = await vite.ssrLoadModule("/src/game/hub/hubCharacterMotion.ts");
    const { buildEmoteClips } = await vite.ssrLoadModule("/src/game/characters/garageEmotes.ts");
    const { prepareVillager } = await vite.ssrLoadModule("/src/game/characters/villagerModel.ts");
    for (const female of [false, true]) await t.test(female ? "Vesper" : "Rook", async () => {
      const { scene } = await new GLTFLoader().parseAsync(await readFile(`tests/fixtures/villager-${female ? "female" : "male"}-rig.json`, "utf8"), "");
      const model = prepareVillager(scene, { female });
      const root = model.root;
      const base = root.position.clone(), facing = root.quaternion.clone();
      const feet = ["foot_l", "foot_r"].map(name => root.getObjectByName(name));
      const hands = ["hand_l", "hand_r"].map(name => root.getObjectByName(name));
      assert.ok([...feet, ...hands].every(Boolean), "the fixture contains the shipped rig joints");
      const clips = buildEmoteClips(root, HUB_CHARACTER_EMOTES);
      for (const clip of clips) {
        const positions = clip.tracks.find(track => track.name === `${root.uuid}.position`);
        assert.ok(positions);
        for (let index = 0; index < positions.values.length; index += 3) {
          assert.ok(Math.abs(positions.values[index] - base.x) < 1e-6);
          assert.ok(Math.abs(positions.values[index + 2] - base.z) < 1e-6, `${clip.name} has no horizontal root travel`);
        }
        if (["idle", "walk", "run", "talk"].some(name => clip.name === `hub-${name} ${name}`)) {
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
      for (let index = 0; index < 60; ++index) motion.update(1 / 60, { speed: 5.1, grounded: true });
      assert.ok(root.position.y < base.y - .06, "running has its own lowered stride, not just faster idle");
      for (let index = 0; index < 50; ++index) motion.update(1 / 60, { speed: 0, grounded: false });
      feet.forEach((joint, side) => assert.ok(local(joint).y > restFeet[side].y + .1, "airborne feet follow the retargeted tuck"));
      for (let index = 0; index < 80; ++index) motion.update(1 / 60, { speed: 0, grounded: true });
      feet.forEach((joint, side) => assert.ok(local(joint).distanceTo(restFeet[side]) < .002, "landing returns the shoes to their rest baseline"));
      hands.forEach((joint, side) => assert.ok(local(joint).distanceTo(restHands[side]) < .02));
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
