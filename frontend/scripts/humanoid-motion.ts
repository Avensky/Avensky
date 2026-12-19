import { AnimationClip, AnimationMixer, Euler, LoadingManager, LoopOnce, MathUtils, Object3D, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import type { Emote, XYZ } from "../src/game/characters/garageEmotes";
import type { GaitRig } from "../src/game/hub/hubGait";
import { fitMotion, type MotionSamples, type MotionOptions } from "../src/game/hub/fitMotion.ts";
export { fitUprightWalk, fitVesperWalk, vesperWalkStride } from "../src/game/hub/fitMotion.ts";

type Side = "l" | "r";
const digits = ["thumb", "index", "middle", "ring", "pinky"] as const;
const vector = (p: Vector3): XYZ => [p.x, p.y, p.z];
const angles = (q: Quaternion): XYZ => {
  const { x, y, z } = new Euler().setFromQuaternion(q);
  return [x, y, z];
};
const position = (joint: Object3D) => joint.getWorldPosition(new Vector3());
const rotation = (joint: Object3D) => joint.getWorldQuaternion(new Quaternion());
const nameKey = (name: string) => name.toLowerCase().replace(/^mixamorig\d*:?/, "").replace(/[^a-z0-9]/g, "");

export async function readMotionFile(bytes: ArrayBuffer, filename: string) {
  // Keep local imports self-contained. Never follow pack URLs or load siblings.
  const manager = new LoadingManager().setURLModifier(url => {
    if (!/^(blob:|data:)/i.test(url)) throw new Error("External resource in animation file");
    return url;
  });
  if (/\.glb$/i.test(filename)) {
    const { scene, animations } = await new GLTFLoader(manager).parseAsync(bytes, "");
    return { scene, animations };
  }
  if (/\.fbx$/i.test(filename)) {
    const scene = new FBXLoader(manager).parse(bytes, "");
    return { scene, animations: scene.animations };
  }
  throw new Error("Expected a self-contained GLB or FBX motion file");
}

function skeleton(scene: Object3D) {
  const nodes = new Map<string, Object3D[]>();
  scene.traverse(node => {
    const key = nameKey(node.name);
    const bucket = nodes.get(key) ?? [];
    bucket.push(node);
    nodes.set(key, bucket);
  });
  function find(...names: string[]) {
    for (const name of names) {
      const hits = nodes.get(nameKey(name));
      if (hits?.length === 1) return hits[0];
      if (hits) throw new Error("Ambiguous source joint " + name);
    }
  }
  function joint(...names: string[]) {
    const result = find(...names);
    if (!result) throw new Error("Missing source joint " + names.join(" / "));
    return result;
  }
  const limb = (side: Side) => {
    const prefix = side === "l" ? "Left" : "Right";
    const match = (name: string, alias: string) => joint(name + "_" + side, prefix + alias);
    return {
      thigh: match("thigh", "UpLeg"), calf: match("calf", "Leg"),
      ankle: match("foot", "Foot"), ball: match("ball", "ToeBase"),
      shoulder: match("upperarm", "Arm"), elbow: match("lowerarm", "ForeArm"), wrist: match("hand", "Hand"),
      fingers: digits.map(digit => [1, 2, 3].map(n => find(
        digit + "_0" + n + "_" + side, prefix + "Hand" + digit + n))),
    };
  };
  return { pelvis: joint("pelvis", "Hips"), chest: joint("spine_05", "spine_03", "Spine2", "chest"),
    head: joint("head"), l: limb("l"), r: limb("r") };
}

// Resolve limb directions in model space. Local bone axes and the bind-pose
// angle of the arms differ between a source T pose and the playable A poses.
export function importMotion(scene: Object3D, clip: AnimationClip, target: GaitRig, options: MotionOptions): Emote {
  return fitMotion(sampleMotion(scene, clip), target, options);
}

export function sampleMotion(scene: Object3D, clip: AnimationClip): MotionSamples {
  if (!clip || !clip.validate() || !Number.isFinite(clip.duration) || clip.duration <= 0 || clip.duration > 60)
    throw new Error("Expected a valid clip of up to 60 seconds");
  scene.updateMatrixWorld(true);
  const bones = skeleton(scene);
  const origin = position(bones.pelvis);
  if (position(bones.l.shoulder).x <= position(bones.r.shoulder).x || position(bones.head).y <= origin.y)
    throw new Error("Use a Y-up source facing +Z with the character's left on +X");
  const bind = (joint: Object3D) => {
    const inverse = rotation(joint).invert();
    return () => rotation(joint).multiply(inverse).normalize();
  };
  const pelvis = bind(bones.pelvis), chest = bind(bones.chest), head = bind(bones.head);
  function limb(side: Side) {
    const { thigh, calf, ankle, ball, shoulder, elbow, wrist, fingers } = bones[side];
    const foot = position(ankle), toe = position(ball).sub(foot);
    const length = position(thigh).distanceTo(position(calf)) + position(calf).distanceTo(foot);
    if (!(length > 1e-5) || toe.z <= 0) throw new Error("Invalid leg length or toe direction");
    const turn = bind(ankle), bend = bind(ball);
    return {
      length,
      sample() {
        const upper = position(elbow).sub(position(shoulder)).normalize();
        const lower = position(wrist).sub(position(elbow)).normalize();
        const curls = fingers.map(([a, b, c]) => a && b && c
          ? MathUtils.clamp(position(b).sub(position(a)).angleTo(position(c).sub(position(b))) / 1.22, 0, 1) : .25);
        const pitch = angles(turn())[0];
        return { arm: [vector(upper), vector(lower)] as const,
          curls: [curls[0], curls[1], curls[2], curls[3], curls[4]] as const,
          offset: position(ankle).sub(foot), pitch, toeBend: angles(bend().multiply(turn().invert()))[0],
          ballHeight: position(ball).y - foot.y - toe.y, ballZ: position(ball).z - foot.z - toe.z };
      },
    };
  }
  const legs = { l: limb("l"), r: limb("r") };
  // Some FBX exporters bake frame zero into the default transforms. A
  // staggered stride used as bind pose would permanently offset both shoes.
  const stance = position(bones.l.ankle).sub(position(bones.r.ankle));
  if (Math.hypot(stance.y, stance.z) > .25 * legs.l.length)
    throw new Error("Expected neutral feet. Export the skeleton at rest with animation in a separate take.");
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const count = Math.max(24, Math.ceil(clip.duration * 60));
  function sample(index: number) {
    mixer.setTime(clip.duration * index / count);
    scene.updateMatrixWorld(true);
    return { hips: position(bones.pelvis).sub(origin),
      pelvis: angles(pelvis()), torso: angles(chest().multiply(pelvis().invert())),
      head: angles(head().multiply(chest().invert())), l: legs.l.sample(), r: legs.r.sample() };
  }
  let frames;
  try {
    frames = Array.from({ length: count + 1 }, (_, i) => sample(i));
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
    scene.updateMatrixWorld(true);
  }
  // Remove net source travel from limb targets. Only local vertical bob is
  // allowed on the rendered mesh. No horizontal or yaw track moves the actor.
  const drift = frames[count].hips.clone().sub(frames[0].hips);
  for (const [i, frame] of frames.entries()) for (const side of ["l", "r"] as const) {
    const leg = frame[side];
    leg.offset.x -= drift.x * i / count;
    leg.offset.z -= drift.z * i / count;
    leg.ballZ -= drift.z * i / count;
  }
  return { id: "import-" + nameKey(clip.name), name: clip.name, duration: clip.duration,
    legLength: legs.l.length + legs.r.length,
    frames: frames.map(({ hips, ...frame }) => ({ rise: hips.y, ...frame })) };
}

// Blend into the native idle at the end of the review. The grid travels by
// the integral of the walk weight, so it stops smoothly even while scrubbing.
export function walkStopSample(seconds: number, duration: number) {
  const fade = Math.min(.52, duration * .36);
  const start = 2.72 * duration - fade / 2;
  const u = MathUtils.clamp((seconds - start) / fade, 0, 1);
  return {
    idleWeight: u * u * (3 - 2 * u),
    walkingSeconds: Math.min(seconds, start) + fade * (u - u ** 3 + .5 * u ** 4),
    length: start + fade + 1.6,
  };
}
