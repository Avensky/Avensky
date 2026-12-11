import { MathUtils } from "three";
import type { Emote, FingerCurls, XYZ } from "../characters/garageEmotes";
import type { GaitFootRig, GaitRig } from "./hubGait";

type Pose = Emote["keys"][number][1];
type Side = "l" | "r";
const sides = ["l", "r"] as const;
type LimbSample = {
  arm: readonly [XYZ, XYZ]; curls: FingerCurls;
  offset: { x: number; y: number; z: number };
  pitch: number; toeBend: number; ballHeight: number; ballZ: number;
};
export type MotionSamples = {
  id: string; name: string; duration: number; legLength: number;
  frames: readonly { rise: number; pelvis: XYZ; torso: XYZ; head: XYZ; l: LimbSample; r: LimbSample }[];
};
export type MotionOptions = { loop: boolean; speed?: number; maxStride?: number };

// Widen low swings progressively on a dressed rig, including the backswing.
function fitArm([upper, lower]: LimbSample["arm"], sign: number, room = 0): LimbSample["arm"] {
  const low = MathUtils.smoothstep(-lower[1], .2, .85);
  const x = sign * Math.max(sign * upper[0], low * (.26 + room));
  const wrist = MathUtils.lerp(lower[0], sign * Math.max(sign * lower[0], .28 + 4 * room), low);
  return [[x, upper[1], upper[2]], [wrist, lower[1], lower[2]]];
}

// The importer and the in-game rig use the same fit. Only the importer
// needs a source skeleton, a mixer and GLB/FBX parsers.
export function fitMotion(clip: MotionSamples, target: GaitRig, options: MotionOptions): Emote {
  if (options.speed !== undefined && !(options.speed > 0 && options.speed <= 10 && options.loop))
    throw new Error("Speed matching requires a forward loop and a speed in (0, 10] m/s");
  if (options.maxStride !== undefined && !(options.speed && options.maxStride > 0 && Number.isFinite(options.maxStride)))
    throw new Error("A stride limit requires a positive distance and speed matching");
  const scale = (target.feet.l.length + target.feet.r.length) / clip.legLength;
  const count = clip.frames.length - 1;
  // Toe planting edits ballZ. Never write through to the shared source.
  const frames = clip.frames.map(f => ({ ...f, l: { ...f.l }, r: { ...f.r } }));
  const sweeps: number[] = [];
  for (const [i, f] of frames.entries()) for (const side of sides) {
    const leg = f[side];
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
    let rise = f.rise * scale;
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
      left: fitArm(f.l.arm, 1, target.skirtRoom), right: fitArm(f.r.arm, -1, target.skirtRoom),
      fingers: ["cup", "cup"], fingerCurls: { l: f.l.curls, r: f.r.curls },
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
  return { id: clip.id, name: clip.name, duration, keys };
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
