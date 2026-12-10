import { AnimationClip, AnimationMixer, Euler, LoadingManager, LoopOnce, MathUtils, Object3D, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import type { Emote, XYZ } from "../src/game/characters/garageEmotes";
import type { GaitFootRig, GaitRig } from "../src/game/hub/hubGait";

type Pose = Emote["keys"][number][1];
type Side = "l" | "r";
const sides = ["l", "r"] as const;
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
export function importMotion(scene: Object3D, clip: AnimationClip, target: GaitRig, options: {
  loop: boolean; speed?: number; maxStride?: number;
}): Emote {
  if (!clip || !clip.validate() || !Number.isFinite(clip.duration) || clip.duration <= 0 || clip.duration > 60)
    throw new Error("Expected a valid clip of up to 60 seconds");
  if (options.speed !== undefined && !(options.speed > 0 && options.speed <= 10 && options.loop))
    throw new Error("Speed matching requires a forward loop and a speed in (0, 10] m/s");
  if (options.maxStride !== undefined && !(options.speed && options.maxStride > 0 && Number.isFinite(options.maxStride)))
    throw new Error("A stride limit requires a positive distance and speed matching");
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
    const sign = side === "l" ? 1 : -1;
    return {
      length,
      sample() {
        const upper = position(elbow).sub(position(shoulder)).normalize();
        const lower = position(wrist).sub(position(elbow)).normalize();
        // Widen low swings progressively on a dressed rig, including the backswing.
        const low = MathUtils.smoothstep(-lower.y, .2, .85);
        upper.x = sign * Math.max(sign * upper.x, low * (.26 + (target.skirtRoom ?? 0)));
        lower.x = MathUtils.lerp(lower.x, sign * Math.max(sign * lower.x, .28 + 4 * (target.skirtRoom ?? 0)), low);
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
  const scale = (target.feet.l.length + target.feet.r.length) / (legs.l.length + legs.r.length);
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
  const sweeps: number[] = [];
  for (const [i, f] of frames.entries()) for (const side of sides) {
    const leg = f[side];
    leg.offset.x -= drift.x * i / count;
    leg.offset.z -= drift.z * i / count;
    leg.ballZ -= drift.z * i / count;
    if (i && leg.ballHeight * scale < .025) {
      const distance = (frames[i - 1][side].ballZ - leg.ballZ) * scale * count;
      if (distance > .1) sweeps.push(distance);
    }
  }
  sweeps.sort((a, b) => a - b);
  const stride = sweeps[Math.floor(sweeps.length / 2)];
  if (options.speed && !stride) throw new Error("No forward stance detected");
  // Shorten travel and duration together before solving leg reach. The toe
  // still sweeps backwards at the selected speed during contact.
  const reach = options.speed ? Math.min(MathUtils.clamp(options.speed * clip.duration / stride, .55, 1.18),
    (options.maxStride ?? Infinity) / stride) : 1;
  const duration = options.speed ? stride * reach / options.speed : clip.duration;
  // Fit a straight, constant-speed ground track over each contiguous toe
  // plant, including one crossing the seam. Fade back to the authored swing.
  if (options.speed) for (const side of sides) {
    const foot = (i: number) => frames[i % count][side];
    const airborne = (i: number) => foot(i).ballHeight * scale > .026;
    const start = frames.findIndex((_, i) => airborne(i));
    if (start < 0) continue;
    for (let i = start + 1; i < start + count; ++i) {
      if (airborne(i)) continue;
      const first = i;
      while (!airborne(i + 1)) ++i;
      const center = Math.floor((first + i) / 2);
      const step = stride / (count * scale);
      const z = foot(center).ballZ;
      for (let j = first; j <= i; ++j) {
        const weight = 1 - MathUtils.smoothstep(foot(j).ballHeight * scale, .008, .026);
        foot(j).ballZ = MathUtils.lerp(foot(j).ballZ, z + (center - j) * step, weight);
      }
    }
  }
  const keys = frames.map((frame, i) => {
    const f = options.loop && i === count ? frames[0] : frame;
    let rise = f.hips.y * scale;
    const fitFoot = (side: Side, rig: GaitFootRig) => {
      const { offset, pitch, ballZ, ballHeight } = f[side];
      const sin = Math.sin(pitch), cos = Math.cos(pitch);
      const pivot = pitch > 0 ? rig.toe : rig.heel;
      const roll = pivot[1] * (1 - cos) + pivot[2] * sin;
      const lift = Math.max(roll, pitch > 0 ? ballHeight * scale + roll : offset.y * scale);
      const contactZ = ballZ * scale * reach + rig.toe[2] * (1 - cos) - rig.toe[1] * sin;
      const forward = MathUtils.lerp(contactZ, offset.z * scale * reach,
        MathUtils.smoothstep(ballHeight * scale, .02, .12));
      const across = offset.x * scale;
      const dx = rig.ankle[0] + across - rig.hip[0], dz = rig.ankle[2] + forward - rig.hip[2];
      const height = Math.sqrt(Math.max(.01, (.995 * rig.length) ** 2 - dx * dx - dz * dz));
      rise = Math.min(rise, rig.ankle[1] + lift + height - rig.hip[1]);
      return [across, lift, forward, 0, pitch] as const;
    };
    const feet = { l: fitFoot("l", target.feet.l), r: fitFoot("r", target.feet.r) };
    const pose = { rise, pelvis: f.pelvis, torso: f.torso, head: f.head,
      left: f.l.arm, right: f.r.arm, fingers: ["cup", "cup"], fingerCurls: { l: f.l.curls, r: f.r.curls },
      feet, toes: { l: f.l.toeBend, r: f.r.toeBend } } satisfies Pose;
    return [i / count, pose] as const;
  });
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Invalid motion duration");
  // Prevent non-finite values from turning into nulls on JSON export.
  for (const [, pose] of keys) {
    const values = [pose.rise, ...pose.pelvis, ...pose.torso, ...pose.head, ...pose.left.flat(),
      ...pose.right.flat(), ...pose.fingerCurls.l, ...pose.fingerCurls.r, ...pose.feet.l, ...pose.feet.r,
      pose.toes.l, pose.toes.r];
    if (!values.every(Number.isFinite)) throw new Error("Invalid motion sample");
  }
  return { id: "import-" + nameKey(clip.name), name: clip.name, duration, keys };
}

// Imported neutral poses can have a constant forward bias. Adjust the mean
// sagittal pitch of a walk, keeping the stride's nods, roll and counter-turn.
// Angles are added along the pelvis -> chest -> head chain for small pitches.
export function fitUprightWalk(walk: Emote): Emote {
  const cycle = walk.keys.slice(0, -1); // the end key duplicates the start
  if (!cycle.length) return walk;
  let chest = 0, gaze = 0;
  for (const [, pose] of cycle) {
    const pitch = (pose.pelvis?.[0] ?? 0) + (pose.torso?.[0] ?? 0);
    chest += pitch;
    gaze += pitch + (pose.head?.[0] ?? 0);
  }
  const rad = MathUtils.degToRad;
  const lift = MathUtils.clamp(chest / cycle.length - rad(4), 0, rad(20));
  if (!lift) return walk;
  // A walk that already looks straight ahead needs a compensating neck
  // rotation as the chest comes up. Preserve intentional head movement.
  const level = MathUtils.clamp(gaze / cycle.length - rad(1), 0, lift + rad(4));
  const tilt = ([pitch, yaw, roll]: XYZ = [0, 0, 0], amount: number): XYZ => [pitch + amount, yaw, roll];
  return { ...walk, keys: walk.keys.map(([time, pose]) => [time, {
    ...pose, torso: tilt(pose.torso, -lift), head: tilt(pose.head, lift - level),
  }] as const) };
}

// One complete cycle includes both steps. Limit overreach on this rig
// before contact fitting, especially under the long Shop Crew skirt.
export const vesperWalkStride = (rig: GaitRig) => 1.18 * rig.scale;

// Vesper carries her weight over a narrower base. Drop the free hip as its
// foot rises, counter-rotate the chest and keep the head steady. Stance moves
// the rest anchors without changing contact timing.
export function fitVesperWalk(walk: Emote, pantsId?: string): Emote {
  // The wide Ribbon flares meet at mid-swing. Arc only the raised foot
  // outward, returning to its original track well before heel strike.
  type Foot = NonNullable<Pose["feet"]>["l"];
  const clearCuff = (foot: Foot, side: number): Foot => {
    if (!foot || foot[1] <= .065) return foot;
    const [x, height, ...rest] = foot;
    return [x + side * .022 * MathUtils.smoothstep(height, .065, .185), height, ...rest];
  };
  const soften = (arm: Pose["left"]): Pose["left"] => {
    if (!arm || arm[0][1] >= 0) return arm;
    const [[x, y, z], [a, b, c]] = arm;
    return [[x * .88, y, z * .8], [a, b, c * .76]];
  };
  const lifted = (height = 0) => MathUtils.smoothstep(height, .025, .20);
  return { ...walk, keys: walk.keys.map(([time, pose]) => {
    const [pitch, yaw, roll] = pose.pelvis ?? [0, 0, 0];
    const [lean, twist, bank] = pose.torso ?? [0, 0, 0];
    const drop = MathUtils.degToRad(2) * (lifted(pose.feet?.r?.[1]) - lifted(pose.feet?.l?.[1]));
    return [time, {
      ...pose, stance: .74, pelvis: [pitch, yaw, roll + drop], torso: [lean, twist, bank - drop],
      left: soften(pose.left), right: soften(pose.right),
      feet: pantsId === "pants-04" && pose.feet
        ? { l: clearCuff(pose.feet.l, 1), r: clearCuff(pose.feet.r, -1) } : pose.feet,
    }] as const;
  }) };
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
