import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fitUprightWalk, fitVesperWalk, importMotion, readMotionFile, walkStopSample } from "../scripts/humanoid-motion.ts";
import { fitMotion } from "../src/game/hub/fitMotion.ts";
import { walkSource } from "../src/game/hub/walkSource.ts";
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
  const dressed = skirtRoom => fitVesperWalk(fitUprightWalk(importMotion(scene, clip,
    { ...DEFAULT_GAIT_RIG, skirtRoom }, { loop: true, speed: 1, maxStride: .8 })));
  const skirt = dressed(.068);
  const short = dressed(0);
  assert.equal(skirt.duration, short.duration);
  assert.deepEqual(skirt.keys.map(([t, p]) => [t, p.feet, p.toes, p.rise, p.pelvis]),
    short.keys.map(([t, p]) => [t, p.feet, p.toes, p.rise, p.pelvis]));
  assert.ok(Math.abs(short.keys[0][1].left[1][0]) < Math.abs(skirt.keys[0][1].left[1][0]),
    "pants let the forearm come closer without changing the walk");
  assert.ok(Math.abs(short.duration - .8) < .001);
  const contact = i => short.keys[i][1].feet.l[2] + short.duration * short.keys[i][0];
  assert.ok(Math.abs(contact(20) - contact(8)) < .001);
  assert.throws(() => importMotion(scene, clip, DEFAULT_GAIT_RIG, { loop: true, maxStride: 1 }), /stride limit/);
});

test("walk fitting lifts the mean lean without removing nods, twisting the gaze or changing the stride", () => {
  const key = pitch => ({ pelvis: [.05, .1, -.01], torso: [pitch, -.1, .04], head: [-.08, .04, .01],
    rise: .02, feet: { l: [0, 0, .08], r: [0, .1, -.08] } });
  const raw = { duration: 1.3, keys: [[0, key(.21)], [.5, key(.31)], [1, key(.21)]] };
  const before = structuredClone(raw);
  const fitted = fitUprightWalk(raw);
  assert.deepEqual(raw, before);
  assert.equal(fitted.duration, raw.duration);
  const [a, b, end] = fitted.keys.map(([, p]) => p);
  assert.deepEqual(a, end);
  assert.ok(Math.abs(.05 + (a.torso[0] + b.torso[0]) / 2 - 4 * Math.PI / 180) < 1e-8);
  assert.ok(Math.abs(a.head[0] + 3 * Math.PI / 180) < 1e-8);
  assert.ok(Math.abs(b.torso[0] - a.torso[0] - .1) < 1e-8);
  assert.deepEqual({ ...a, torso: undefined, head: undefined }, { ...key(.21), torso: undefined, head: undefined });
  assert.deepEqual(a.torso.slice(1), [-.1, .04]);
  const upright = { keys: [[0, key(0)], [1, key(0)]] };
  assert.equal(fitUprightWalk(upright), upright);
  const level = { ...key(.25), head: [-.30, 0, 0] };
  const corrected = fitUprightWalk({ keys: [[0, level], [1, level]] }).keys[0][1];
  assert.ok(Math.abs(.05 + corrected.torso[0] + corrected.head[0]) < 1e-8);
});

test("Vesper's narrower stance follows the supporting foot and preserves contact timing and chest roll", () => {
  const pose = { pelvis: [0, 0, .01], torso: [0, 0, .01], left: [[.3, -.9, .2], [.4, -.8, .5]],
    feet: { l: [0, 0, .1], r: [0, .2, -.1] } };
  const other = { ...pose, feet: { l: pose.feet.r, r: pose.feet.l } };
  const walk = { keys: [[0, pose], [.5, other], [1, pose]] };
  const [a, b, last] = fitVesperWalk(walk).keys.map(([, p]) => p);
  assert.equal(pose.stance, undefined);
  assert.ok(a.stance > 0 && a.stance < 1);
  assert.ok(a.pelvis[2] > 0 && b.pelvis[2] < 0);
  assert.ok(Math.abs(a.pelvis[2] + a.torso[2] - .02) < 1e-8);
  assert.ok(a.left[1][2] < pose.left[1][2]);
  assert.deepEqual(a.feet, pose.feet);
  assert.deepEqual(a, last);
});

test("Ribbon flares clear the passing leg without widening a planted step", () => {
  const low = [.002, .035, -.1, .02, .14], high = [0, .2, .1, 0, .7];
  const start = { feet: { l: low, r: high } };
  const walk = { keys: [[0, start], [.5, { feet: { l: high, r: low } }], [1, start]] };
  const [a, b, end] = fitVesperWalk(walk, "pants-04").keys.map(([, p]) => p.feet);
  assert.deepEqual(a, end);
  assert.deepEqual(a.l, low);
  assert.deepEqual(b.r, low);
  assert.ok(a.r[0] < 0 && b.l[0] === -a.r[0]);
  assert.deepEqual(a.r.slice(1), high.slice(1));
  assert.deepEqual(fitVesperWalk(walk, "pants-02"), fitVesperWalk(walk));
  assert.deepEqual(start.feet.r, [0, .2, .1, 0, .7]);
});

test("walk review smoothly reduces ground speed and holds the same native idle at the end", () => {
  for (const duration of [.7, 1.33, 2]) {
    const sample = t => walkStopSample(t, duration);
    const { length } = sample(0);
    assert.equal(sample(duration).walkingSeconds, duration);
    assert.equal(sample(duration).idleWeight, 0);
    assert.equal(sample(length).idleWeight, 1);
    assert.deepEqual(sample(length), sample(length - 1));
    for (let t = 0; t < length; t += .01) {
      const speed = (sample(t + .0001).walkingSeconds - sample(t).walkingSeconds) / .0001;
      assert.ok(Math.abs(speed - (1 - sample(t).idleWeight)) < .001);
    }
  }
});

test("fitting the shared walk for different outfits leaves the next hero's source intact", () => {
  const source = structuredClone(walkSource);
  const options = { loop: true, speed: 1.05 };
  const base = fitMotion(walkSource, DEFAULT_GAIT_RIG, options);
  const dressed = fitMotion(walkSource, { ...DEFAULT_GAIT_RIG, skirtRoom: .068 }, { ...options, maxStride: 1.18 });
  assert.ok(dressed.duration < base.duration);
  assert.deepEqual(walkSource, source);
  assert.deepEqual(fitMotion(walkSource, DEFAULT_GAIT_RIG, options), base);
  assert.deepEqual(base.keys[0][1], base.keys.at(-1)[1]);
});
