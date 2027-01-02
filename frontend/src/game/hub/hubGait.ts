import type { Emote } from "../characters/garageEmotes";

type Pose = Emote["keys"][number][1];
type Point = readonly [number, number, number];
export type GaitKind = "walk" | "brisk" | "run" | "backWalk";
export type GaitFootRig = { hip: Point; ankle: Point; length: number; toe: Point; heel: Point };
export type GaitRig = {
  scale: number;
  /** Fitted travelling ankle spacing as a fraction of the bind stance. */
  stance?: number;
  skirtRoom?: number;
  feet: { l: GaitFootRig; r: GaitFootRig };
  runner?: "Dorian" | "Vesper";
  walk?: { distance: number; keys: Emote["keys"] };
};
export const HUB_GAITS = {
  // Contact times and stride length stay consistent with resolved ground
  // travel. Improving the gait should not re-introduce planted-foot skating.
  walk: { stroke: .62, contact: .62, lift: .105, arm: .34, elbow: .28, roll: .023, twist: .050 },
  brisk: { stroke: .78, contact: .54, lift: .145, arm: .49, elbow: .37, roll: .030, twist: .067 },
  run: { stroke: .82, contact: .32, lift: .31, arm: .69, elbow: 1.66, roll: .025, twist: .085 },
  // A short, cautious back step with a small arm counter-swing and foot
  // clearance. The *cycle direction* reverses with actual backward travel.
  backWalk: { stroke: .44, contact: .64, lift: .075, arm: .18, elbow: .34, roll: .014, twist: .026 },
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
export const gaitPhase = (value: number) => ((value % 1) + 1) % 1;

/** The complete cycle's represented travel distance, not just the visible
 * front/back stroke. During contact this makes foot speed cancel actor speed.
 */
export function gaitCycleDistance(kind: GaitKind, rig: GaitRig = DEFAULT_GAIT_RIG) {
  if (kind === "walk" && rig.walk) return rig.walk.distance;
  const gait = HUB_GAITS[kind];
  return gait.stroke * rig.scale / gait.contact;
}

export function sampleGaitFoot(phase: number, kind: GaitKind, scale = 1) {
  const gait = HUB_GAITS[kind], p = gaitPhase(phase), stroke = gait.stroke * scale;
  if (p < gait.contact) {
    const contact = p / gait.contact;
    const heel = kind === "run" ? 0 : -.18 * (1 - smooth(contact / .17));
    const push = (kind === "run" ? .56 : .43) * smooth((contact - .72) / .28);
    return { contact: true, forward: stroke * (.5 - contact), lift: 0, pitch: heel + push };
  }
  const t = (p - gait.contact) / (1 - gait.contact);
  // Hermite endpoint tangents match the backward stance velocity. The foot
  // completes toe-off and arrives already travelling backwards at contact.
  const tangent = -(1 - gait.contact) / gait.contact;
  const progress = (-2 * t ** 3 + 3 * t * t) + (2 * t ** 3 - 3 * t * t + t) * tangent;
  const lift = Math.sin(Math.PI * t) ** 1.35 * gait.lift * scale;
  const pitch = (kind === "run" ? .56 : .43) * (1 - smooth(t / .32))
    - (kind === "run" ? 0 : .18) * smooth((t - .65) / .35);
  return { contact: false, forward: stroke * (progress - .5), lift, pitch };
}

const genericFoot = (side: number): GaitFootRig => ({
  hip: [side * .105, .896, .025], ankle: [side * .133, .088, -.04], length: .81,
  toe: [0, -.058, .112], heel: [0, -.088, -.07],
});
export const DEFAULT_GAIT_RIG: GaitRig = { scale: 1, feet: { l: genericFoot(1), r: genericFoot(-1) } };

export function gaitWrists(phase: number): NonNullable<Pose["wrists"]> {
  const roll = .060 * Math.sin(gaitPhase(phase) * Math.PI * 2);
  return { l: [.018, .025, roll], r: [.018, -.025, -roll] };
}

export function sampleHubGait(phase: number, kind: GaitKind, rig: GaitRig = DEFAULT_GAIT_RIG, reverse = false): Pose {
  const gait = HUB_GAITS[kind], cycle = gaitPhase(phase), angle = cycle * Math.PI * 2;
  const center = (rig.feet.l.ankle[0] + rig.feet.r.ankle[0]) / 2;
  const knee = rig.stance !== undefined ? .035 : kind === "backWalk" ? .11 : .08;
  const feet: NonNullable<Pose["feet"]> = {}, toes: NonNullable<Pose["toes"]> = {};
  let reachCeiling = Infinity;
  for (const side of ["l", "r"] as const) {
    const limb = rig.feet[side], foot = sampleGaitFoot(cycle + (side === "r" ? .5 : 0), kind, rig.scale);
    const pivot = foot.pitch > 0 ? limb.toe : limb.heel;
    const cos = Math.cos(foot.pitch), sin = Math.sin(foot.pitch);
    // Roll around the heel/ball contact, not the ankle through the floor.
    const rollY = pivot[1] * (1 - cos) + pivot[2] * sin;
    const rollZ = pivot[2] * (1 - cos) - pivot[1] * sin;
    const lift = foot.lift + rollY;
    const forward = foot.forward + limb.hip[2] - limb.ankle[2] + rollZ;
    feet[side] = [0, lift, forward, 0, foot.pitch];
    toes[side] = -Math.max(0, foot.pitch);
    const across = center + (limb.ankle[0] - center) * (rig.stance ?? 1) - limb.hip[0];
    const ahead = limb.ankle[2] + forward - limb.hip[2];
    const height = Math.sqrt(Math.max(.01, (limb.length * .985) ** 2 - across * across - ahead * ahead));
    reachCeiling = Math.min(reachCeiling, limb.ankle[1] + lift + height - limb.hip[1]);
  }
  const half = cycle % .5;
  // Both support and flight meet at the same pelvis height and vertical
  // velocity. Starting flight at zero used to add a twice-per-cycle upward
  // step; the leg-reach ceiling concealed only part of that snap.
  const flight = .5 - gait.contact;
  const runHeight = half < gait.contact
    ? -.065 - .03 * Math.sin(half / gait.contact * Math.PI)
    : -.065 + .03 * flight / gait.contact * Math.sin((half - gait.contact) / flight * Math.PI);
  const height = kind === "run" ? runHeight * rig.scale : -.012 * rig.scale;
  const swing = -Math.cos(angle) * gait.arm;
  // Keep clearance through the backswing too. The general gesture fitter
  // intentionally leaves rearward reaches alone, which would cause a jump
  // as the forearm crosses the hip on every walking stride.
  const across = (pitch: number) => {
    if (rig.skirtRoom === undefined) return kind === "run" ? .44 : .32;
    if (kind === "run") return .53;
    return Math.max(.32, (.64 + 4 * rig.skirtRoom) * Math.cos(pitch + gait.elbow) / .96);
  };
  const arm = (side: number, pitch: number): NonNullable<Pose["left"]> => [
    [side * .28, -Math.cos(pitch), Math.sin(pitch)],
    [side * across(pitch), -Math.cos(pitch + gait.elbow), Math.sin(pitch + gait.elbow)],
  ];
  return {
    rise: Math.min(height, reachCeiling),
    pelvis: [0, -Math.cos(angle) * gait.twist, Math.sin(angle) * gait.roll],
    // Gentle forward weight transfer while walking, stronger counter-hip
    // rotation when running; cautious backward stepping keeps the eyes up and
    // weight over the support leg rather than moonwalking.
    torso: [kind === "run" ? (reverse ? -.035 : .105) :
      kind === "backWalk" ? -.035 : kind === "brisk" ? .055 : .022,
      Math.cos(angle) * gait.twist * 1.35,-Math.sin(angle) * gait.roll * .8],
    head: [kind === "run" ? (reverse ? .015 : -.040) :
      kind === "backWalk" ? .040 : -.012,
      -Math.cos(angle) * gait.twist * .25, 0],
    left: arm(1, swing), right: arm(-1, -swing),
    // Relaxed hands, independently curled fingers and opposing wrist rolls
    // keep walking/running from looking like rigid mannequin hands.
    fingers: ["cup", "cup"] as const,
    fingerCurls: {
      l: kind === "run" ? [.29,.53,.57,.60,.63] as const
        : [.18,.31,.34,.38,.41] as const,
      r: kind === "run" ? [.29,.53,.57,.60,.63] as const
        : [.18,.31,.34,.38,.41] as const,
    },
    wrists: gaitWrists(cycle),
    stance: rig.stance, knees: { l: [knee, 0, 1], r: [-knee, 0, 1] }, feet, toes,
  };
}
