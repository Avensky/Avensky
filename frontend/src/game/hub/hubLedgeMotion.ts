import type { Emote } from "../characters/garageEmotes";
import { detailJumpPose } from "./hubJumpMotion";
import { PULL_UP_SECONDS } from "./hubPullUp";

type Pose = Emote["keys"][number][1];

/** Positive local X is the left arm on these rigs. Reversing the phase
 * mirrors the reach, the supporting knee and the weight over that foot. */
export function lateralPose(phase: number, scale: number, corner: boolean): Pose {
  const wave = Math.sin(phase);
  const arm = (sign: number) => {
    const reach = Math.max(0, sign * wave);
    const across = corner ? .34 : .15;
    return [[sign * (.32 + across * reach), .06 + .19 * reach, .81],
      [sign * (.10 + .22 * reach), .32 + .14 * reach, .86 - .18 * reach]] as const;
  };
  const foot = (sign: number) => {
    const load = sign * wave;
    return [sign * .038 * scale * load, (.22 + .072 * load) * scale,
      (.04 + .115 * load) * scale, -.055 * wave, .14 - .11 * load] as const;
  };
  const curl = (sign: number) => {
    const grip = .28 - .21 * sign * wave;
    return [.17 + .2 * grip, .68 * grip, .82 * grip, .94 * grip, grip] as const;
  };
  return {
    torso: [.12, (corner ? .23 : .10) * wave, .075 * wave],
    head: [-.14, (corner ? .17 : .08) * wave, -.05 * wave],
    left: arm(1), right: arm(-1),
    wrists: { l: [.18 - .13 * wave, 0, .07], r: [.18 + .13 * wave, 0, -.07] },
    fingerCurls: { l: curl(1), r: curl(-1) },
    knees: { l: [.13, 0, 1], r: [-.13, 0, 1] },
    feet: { l: foot(1), r: foot(-1) },
    toes: { l: -.08 + .09 * wave, r: -.08 - .09 * wave },
  };
}

/** A running jump carries the trailing leg and reaches forward at the apex.
 * Only an actual climbing contact can take ownership of either palm. */
export function runningJump(scale: number): Emote {
  const keys: Emote["keys"] = [
    [0, { torso: [.27, -.09, 0], head: [-.16, .06, 0],
      left: [[.36, -.79, -.53], [.45, -.76, .32]],
      right: [[-.32, -.46, .68], [-.23, .48, .84]],
      feet: { l: [0, .11, .17], r: [0, .12, -.34] } }],
    [.30, { torso: [.23, -.13, -.05], head: [-.17, .095, .03],
      left: [[.43, -.83, -.34], [.51, -.65, .51]],
      right: [[-.29, .16, .85], [-.18, .69, .73]],
      feet: { l: [0, .32, .22], r: [0, .27, -.27] } }],
    [.52, { torso: [.22, -.07, -.025], head: [-.14, .06, 0],
      left: [[.44, -.29, .75], [.28, .42, .88]],
      right: [[-.36, .17, .81], [-.21, .45, .94]],
      feet: { l: [0, .30, .25], r: [0, .26, -.19] } }],
    [.70, { torso: [.16, -.02, 0], head: [-.07, .02, 0],
      left: [[.36, -.12, .81], [.23, .26, .95]],
      right: [[-.36, -.05, .81], [-.24, .30, .95]],
      feet: { l: [0, .21, .19], r: [0, .16, -.14] } }],
    [1, { torso: [.05, 0, 0], head: [.04, 0, 0],
      left: [[.65, -.56, .32], [.57, -.74, .49]],
      right: [[-.65, -.56, .32], [-.57, -.74, .49]],
      feet: { l: [0, .045, .10], r: [0, .08, -.075] } }],
  ];
  return { id: "hub-runningJump", name: "runningJump", duration: 1,
    keys: keys.map(([p, pose]) => [p, detailJumpPose(p < .4 ? "jumpRise" : p < .65 ? "jumpApex" : "jumpFall",
      p, { ...pose, knees: { l: [.10, 0, 1], r: [-.10, 0, 1] } }, scale)] as const) };
}

/** Lift, press, lead knee, trailing foot, stand. Only the leg displacements
 * scale with the rig. Both palms are solved after the mixer during the press. */
export function pullUpMotion(scale: number): Emote {
  const keys: Emote["keys"] = [
    [0, { torso: [.16, 0, 0], head: [-.14, 0, 0],
      left: [[.39, -.53, .71], [.21, .44, .89]], right: [[-.39, -.53, .71], [-.21, .44, .89]],
      feet: { l: [0, .23, .17], r: [0, .19, -.09] } }],
    [.27, { torso: [.48, -.05, -.04], head: [-.27, .025, .03],
      left: [[.47, -.78, .23], [.20, -.27, .82]], right: [[-.47, -.78, .23], [-.20, -.27, .82]],
      feet: { l: [0, .29, .14], r: [0, .14, -.13] } }],
    [.48, { torso: [.76, -.12, -.08], head: [-.37, .07, .06],
      left: [[.48, -.84, .04], [.44, -.85, .34]], right: [[-.55, -.83, .17], [-.43, -.91, .45]],
      feet: { l: [0, .40, .19], r: [0, .20, -.23] } }],
    [.65, { torso: [.57, -.16, -.07], head: [-.28, .10, .05],
      left: [[.73, -.65, -.26], [.55, -.72, .27]], right: [[-.50, -.50, .62], [-.31, -.34, .84]],
      feet: { l: [0, .24, .31], r: [0, .24, -.26] } }],
    [.80, { torso: [.39, -.085, -.04], head: [-.17, .04, .02],
      left: [[.49, -.88, -.25], [.48, -.82, .18]], right: [[-.41, -.73, .51], [-.35, -.49, .71]],
      feet: { l: [0, 0, .14], r: [0, .14, -.19] } }],
    [1, { torso: [.035, 0, 0], head: [-.02, 0, 0],
      left: [[.26, -.98, 0], [.31, -.99, .18]], right: [[-.26, -.98, 0], [-.31, -.99, .18]],
      feet: { l: [0, 0, 0], r: [0, 0, 0] } }],
  ];
  function detail(p: number, pose: Pose): Pose {
    const ankle = (side: "l" | "r") => {
      const [, y, z] = pose.feet![side]!;
      return [0, y * scale, z * scale, 0, y * (z < 0 ? 1.28 : -.35)] as const;
    };
    return { ...pose, feet: { l: ankle("l"), r: ankle("r") },
      toes: { l: .05 * (1 - p), r: -.11 * (1 - p) },
      knees: { l: [.12, 0, 1], r: [-.12, 0, 1] },
      fingers: p < .65 ? ["open", "open"] : ["cup", "cup"],
      wrists: { l: [.14 * (1 - p), 0, .06], r: [.14 * (1 - p), 0, -.06] } };
  }
  return { id: "hub-pullUp", name: "pullUp", duration: PULL_UP_SECONDS,
    keys: keys.map(([p, pose]) => [p, detail(p, pose)] as const) };
}
