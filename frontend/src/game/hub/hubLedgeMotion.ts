import type { Emote } from "../characters/garageEmotes";
import { detailJumpPose } from "./hubJumpMotion";
import { PULL_UP_SECONDS } from "./hubPullUp";

type Pose = Emote["keys"][number][1];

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
