import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { importMotion, readMotionFile } from "../scripts/humanoid-motion.ts";
import { DEFAULT_GAIT_RIG } from "../src/game/hub/hubGait.ts";

async function fixture() {
  const json = await readFile(new URL("fixtures/villager-female-rig.json", import.meta.url), "utf8");
  const { scene } = await new GLTFLoader().parseAsync(json, "");
  const head = scene.getObjectByName("head");
  const times = [0, .5, 1];
  const origin = scene.position.clone();
  const track = new VectorKeyframeTrack(scene.uuid + ".position", times,
    [origin, origin.clone().add(new Vector3(1, .1, 2)), origin.clone().add(new Vector3(2, 0, 4))].flatMap(v => v.toArray()));
  const nod = new QuaternionKeyframeTrack("head.quaternion", times,
    [head.quaternion, head.quaternion.clone().multiply(head.quaternion), head.quaternion].flatMap(q => q.toArray()));
  return { scene, clip: new AnimationClip("Moving nod", 1, [track, nod]) };
}

test("a fitted take keeps the nod and bob, strips travel and restores the source", async () => {
  const { scene, clip } = await fixture();
  const position = scene.position.clone();
  const head = scene.getObjectByName("head").quaternion.clone();
  const motion = importMotion(scene, clip, DEFAULT_GAIT_RIG, { loop: true });
  assert.deepEqual(scene.position, position);
  assert.ok(scene.getObjectByName("head").quaternion.equals(head));
  const start = motion.keys[0][1], mid = motion.keys[30][1];
  assert.deepEqual(start, motion.keys.at(-1)[1]);
  assert.notDeepEqual(mid.head, start.head);
  for (const [, pose] of motion.keys) {
    assert.equal(pose.travel, undefined);
    assert.equal(pose.sway, undefined);
    assert.equal(pose.turn, undefined);
    for (const side of ["l", "r"]) {
      assert.ok(Math.abs(pose.feet[side][0]) < .001);
      assert.ok(Math.abs(pose.feet[side][2]) < .001);
      assert.equal(pose.fingerCurls[side].length, 5);
    }
  }
  assert.deepEqual(importMotion(scene, clip, DEFAULT_GAIT_RIG, { loop: true }), motion);
});

test("one-shot preserves its last frame and refuses forward matching without a stance", async () => {
  const { scene, clip } = await fixture();
  const short = new AnimationClip("One shot", .5, clip.tracks);
  const result = importMotion(scene, short, DEFAULT_GAIT_RIG, { loop: false });
  assert.notDeepEqual(result.keys.at(-1)[1].head, result.keys[0][1].head);
  assert.throws(() => importMotion(scene, clip, DEFAULT_GAIT_RIG, { loop: true, speed: 2 }), /No forward stance/);
});

test("incomplete, ambiguous and posed skeletons fail before export", async () => {
  const { scene, clip } = await fixture();
  const run = () => importMotion(scene, clip, DEFAULT_GAIT_RIG, { loop: true });
  const ankle = scene.getObjectByName("foot_l");
  ankle.name = "unknown";
  assert.throws(run, /Missing source joint/);
  ankle.name = "foot_l";
  const duplicate = ankle.clone();
  scene.add(duplicate);
  assert.throws(run, /Ambiguous source joint/);
  scene.remove(duplicate);
  ankle.position.copy(ankle.parent.worldToLocal(ankle.getWorldPosition(new Vector3()).add(new Vector3(0, 0, .6))));
  assert.throws(run, /neutral feet|Invalid leg/);
  await assert.rejects(readMotionFile(new ArrayBuffer(0), "controller.anim"), /GLB or FBX/);
  const external = { asset: { version: "2.0" }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ componentType: 5126, type: "VEC3", count: 3, bufferView: 0, min: [0,0,0], max: [1,1,1] }],
    bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ uri: "external.bin", byteLength: 36 }] };
  await assert.rejects(readMotionFile(new TextEncoder().encode(JSON.stringify(external)).buffer, "test.glb"), /External resource/);
});

test("forward loops scale their ground sweep to the selected pace without root travel", async () => {
  const { scene } = await fixture();
  scene.updateMatrixWorld(true);
  const tracks = ["l", "r"].map((side, i) => {
    const foot = scene.getObjectByName("foot_" + side);
    const rest = foot.getWorldPosition(new Vector3());
    const values = Array.from({ length: 61 }, (_, frame) => {
      const phase = (frame / 60 + i * .5) % 1;
      const p = rest.clone();
      p.z += phase < .5 ? .25 - phase : phase - .75;
      if (phase > .5) p.y += .1 * Math.sin((phase - .5) * Math.PI * 2);
      return foot.parent.worldToLocal(p).toArray();
    });
    return new VectorKeyframeTrack(foot.name + ".position", values.map((_, j) => j / 60), values.flat());
  });
  const clip = new AnimationClip("Walk", 1, tracks);
  const fitted = importMotion(scene, clip, DEFAULT_GAIT_RIG, { loop: true, speed: 1 });
  const worldZ = i => fitted.keys[i][1].feet.l[2] + fitted.duration * fitted.keys[i][0];
  assert.ok(Math.abs(worldZ(20) - worldZ(8)) < .001);
  assert.deepEqual(fitted.keys[0][1], fitted.keys.at(-1)[1]);
});
