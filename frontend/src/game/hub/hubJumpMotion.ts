import type { Emote, FingerCurls } from "../characters/garageEmotes";

// The server owns vertical velocity, collision and fall damage. All of these
// authored clips adjust only the skeleton. They never change actor position.
export const JUMP_LAUNCH_SECONDS = .15;
export const JUMP_LAND_SECONDS = .36;
export const HUB_JUMP_MOTIONS = ["jumpTakeoff", "jumpRise", "jumpApex", "jumpFall", "jumpLand"] as const;
export type HubJumpMotion = typeof HUB_JUMP_MOTIONS[number];

const clamp = (value: number, lower: number, upper: number) =>
  Math.max(lower, Math.min(upper, value));
const smoothstep = (value: number, lower: number, upper: number) => {
  const t = clamp((value - lower) / (upper - lower), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Signed server Y velocity drives continuous rise → apex → fall blending.
 * A missing velocity from an older server uses the existing fall pose instead.
 */
export function sampleJumpAirWeights(verticalSpeed: number | undefined) {
  if (typeof verticalSpeed !== "number" || !Number.isFinite(verticalSpeed))
    return { rise: 0, apex: 0, fall: 0, legacy: 1 };
  const speed = clamp(verticalSpeed, -24, 5.15);
  const rise = smoothstep(speed, -.3, 2.1);
  const fall = 1 - smoothstep(speed, -2.25, -.55);
  return { rise, apex: Math.max(0, 1 - rise - fall), fall, legacy: 0 };
}

/** A launched jump needs a readable takeoff without delaying input; a
 * landing uses visual knee/arm recovery but returns control immediately.
 */
export function sampleJumpTransitionWeights(
  launchElapsed: number, landElapsed: number, impactSpeed: number,
) {
  const launch = Number.isFinite(launchElapsed) && launchElapsed >= 0
    ? 1 - smoothstep(launchElapsed, 0, JUMP_LAUNCH_SECONDS) : 0;
  const impact = clamp(Number.isFinite(impactSpeed) ? impactSpeed / 7 : 0, .3, 1);
  const land = Number.isFinite(landElapsed) && landElapsed >= 0
    ? (1 - smoothstep(landElapsed, 0, JUMP_LAND_SECONDS)) * impact : 0;
  return { launch, land };
}

type Pose = Emote["keys"][number][1];

/** Feet are IK ankle targets and ball joints are separate forefoot flexion.
 * Each of the ten digits receives independent curling, not a rigid mitten.
 * Every value is local to the skeleton; no world translation is authored.
 */
export function detailJumpPose(kind: string, phase: number, pose: Pose, legScale = 1): Pose {
  const p = Math.min(1, Math.max(0, phase));
  const fit = clamp(Number.isFinite(legScale) ? legScale : 1, .75, 1.35);
  const takeoff = kind === "jumpTakeoff";
  const landing = kind === "jumpLand";
  const rise = kind === "jumpRise";
  const apex = kind === "jumpApex";
  const falling = kind === "jumpFall";
  // At the takeoff key's first frame, both ankles and forefeet remain
  // planted. Pitch builds only as the server lifts the capsule. This avoids
  // pushing a stationary shoe into the ground before the first airborne tick.
  const ankle = takeoff ? (p < .4 ? .41 * (p / .4) : .41 - .55 * ((p - .4) / .6))
    : landing ? (p < .23 ? -.12 + .30 * (p / .23) : .18 * (1 - (p - .23) / .77))
    : rise ? -.19 : apex ? -.04 : falling ? -.12 : 0;
  const forefoot = takeoff ? (p < .4 ? -.32 * p / .4 : -.32 + .38 * (p - .4) / .6)
    : landing ? (p < .23 ? .055 - .19 * p / .23 : -.135 * (1 - (p - .23) / .77))
    : rise ? .08 : apex ? .03 : falling ? .025 : 0;
  const handOpen = landing ? .44 + .46 * p : takeoff ? .35 + .50 * p
    : rise || apex ? .85 : falling ? .90 : .50;
  const curls: FingerCurls = [
    .35 * (1 - handOpen), .68 * (1 - handOpen),
    .72 * (1 - handOpen), .76 * (1 - handOpen), .83 * (1 - handOpen),
  ];
  const turn = landing ? -.10 * (1 - p) : takeoff ? .13 * (1 - p)
    : rise ? .12 : apex ? -.045 : falling ? -.09 : 0;
  const roll = landing ? .10 * (1 - p) : takeoff ? -.06 * (1 - p)
    : falling ? .15 : apex ? .11 : .05;
  const foot = (side: "l" | "r") => {
    const offset = pose.feet?.[side] ?? [0, 0, 0] as const;
    // Lift/stride distances follow the actual two-leg rig length; angular
    // ankle and toe limits remain in radians and do not scale with height.
    return [offset[0] * fit, offset[1] * fit, offset[2] * fit, offset[3] ?? 0, ankle] as const;
  };
  return {
    ...pose,
    feet: { l: foot("l"), r: foot("r") },
    // Symmetric, small lateral ankle roll helps staggered landing feet.
    footFacing: { l: [ankle, 0, roll * .32], r: [ankle, 0, -roll * .32] },
    toes: { l: forefoot, r: forefoot * .94 },
    wrists: { l: [turn, .04, roll], r: [turn, -.04, -roll] },
    fingers: ["cup", "cup"],
    fingerCurls: { l: curls, r: curls },
  };
}

export function createHubJumpEmotes(legScale = 1): readonly Emote[] {
  const clips: readonly Emote[] = [
    { id: "hub-jumpTakeoff", name: "jumpTakeoff", duration: JUMP_LAUNCH_SECONDS,
      keys: [
        [0, { torso: [.24, 0, 0], head: [-.08, 0, 0],
          left: [[.31, -.87, -.25], [.35, -.82, -.42]],
          right: [[-.31, -.87, -.25], [-.35, -.82, -.42]],
          knees: { l: [.18, 0, 1], r: [-.18, 0, 1] },
          feet: { l: [0, 0, -.05], r: [0, 0, .01] } }],
        [.38, { torso: [.17, 0, 0], head: [-.04, 0, 0],
          left: [[.33, -.74, .35], [.36, -.58, .64]],
          right: [[-.33, -.74, .35], [-.36, -.58, .64]],
          knees: { l: [.12, 0, 1], r: [-.12, 0, 1] },
          feet: { l: [0, .13, -.05], r: [0, .08, .02] } }],
        [1, { torso: [.10, 0, 0], head: [-.025, 0, 0],
          left: [[.32, -.28, .72], [.35, -.15, .94]],
          right: [[-.32, -.28, .72], [-.35, -.15, .94]],
          feet: { l: [0, .22, .08], r: [0, .18, -.07] } }],
      ] },
    { id: "hub-jumpRise", name: "jumpRise", duration: 1,
      keys: [[0, {
        torso: [.10, 0, 0], head: [-.025, 0, 0],
        left: [[.32, -.30, .75], [.35, -.13, .94]],
        right: [[-.32, -.30, .75], [-.35, -.13, .94]],
        feet: { l: [0, .25, .09], r: [0, .19, -.10] },
      }], [1, {
        torso: [.10, 0, 0], head: [-.025, 0, 0],
        left: [[.32, -.30, .75], [.35, -.13, .94]],
        right: [[-.32, -.30, .75], [-.35, -.13, .94]],
        feet: { l: [0, .25, .09], r: [0, .19, -.10] },
      }]] },
    { id: "hub-jumpApex", name: "jumpApex", duration: 1,
      keys: [[0, {
        torso: [.045, 0, 0], head: [.035, 0, 0],
        left: [[.46, -.38, .68], [.51, -.29, .82]],
        right: [[-.46, -.38, .68], [-.51, -.29, .82]],
        knees: { l: [.22, 0, 1], r: [-.22, 0, 1] },
        feet: { l: [0, .29, .18], r: [0, .27, -.04] },
      }], [1, {
        torso: [.045, 0, 0], head: [.035, 0, 0],
        left: [[.46, -.38, .68], [.51, -.29, .82]],
        right: [[-.46, -.38, .68], [-.51, -.29, .82]],
        knees: { l: [.22, 0, 1], r: [-.22, 0, 1] },
        feet: { l: [0, .29, .18], r: [0, .27, -.04] },
      }]] },
    { id: "hub-jumpFall", name: "jumpFall", duration: 1,
      keys: [[0, {
        torso: [-.065, 0, 0], head: [.065, 0, 0],
        left: [[.48, -.62, .45], [.54, -.76, .65]],
        right: [[-.48, -.62, .45], [-.54, -.76, .65]],
        knees: { l: [.14, 0, 1], r: [-.14, 0, 1] },
        feet: { l: [0, .06, .13], r: [0, .09, -.05] },
      }], [1, {
        torso: [-.065, 0, 0], head: [.065, 0, 0],
        left: [[.48, -.62, .45], [.54, -.76, .65]],
        right: [[-.48, -.62, .45], [-.54, -.76, .65]],
        knees: { l: [.14, 0, 1], r: [-.14, 0, 1] },
        feet: { l: [0, .06, .13], r: [0, .09, -.05] },
      }]] },
    { id: "hub-jumpLand", name: "jumpLand", duration: JUMP_LAND_SECONDS,
      keys: [
        [0, { torso: [.24, 0, 0], head: [-.065, 0, 0],
          left: [[.34, -.62, .42], [.35, -.72, .60]],
          right: [[-.34, -.62, .42], [-.35, -.72, .60]],
          knees: { l: [.22, 0, 1], r: [-.22, 0, 1] },
          feet: { l: [0, 0, .03], r: [0, 0, -.02] } }],
        [.23, { torso: [.32, 0, 0], head: [-.11, 0, 0],
          left: [[.33, -.75, .38], [.35, -.86, .51]],
          right: [[-.33, -.75, .38], [-.35, -.86, .51]],
          knees: { l: [.28, 0, 1], r: [-.28, 0, 1] },
          feet: { l: [0, 0, .035], r: [0, 0, -.02] } }],
        [.60, { torso: [.13, 0, 0], head: [.012, 0, 0],
          left: [[.30, -.86, .12], [.35, -.98, .28]],
          right: [[-.30, -.86, .12], [-.35, -.98, .28]],
          feet: { l: [0, 0, 0], r: [0, 0, 0] } }],
        [1, { torso: [0, 0, 0], head: [0, 0, 0],
          left: [[.27, -1, 0], [.30, -.99, .13]],
          right: [[-.27, -1, 0], [-.30, -.99, .13]],
          feet: { l: [0, 0, 0], r: [0, 0, 0] } }],
      ] },
  ];
  return clips.map(clip => ({
    ...clip, keys: clip.keys.map(([phase, pose]) =>
      [phase, detailJumpPose(clip.name, phase, pose, legScale)] as const),
  }));
}
