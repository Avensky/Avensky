import { gaitPhase, HUB_GAITS, sampleHubGait, type GaitRig } from "./hubGait.ts";
import { runningSource } from "./runningSource.ts";

type Pace = "brisk" | "run";
type Pose = ReturnType<typeof sampleHubGait>;

// Sample cyclically, including the last half-key before the loop wraps.
function sample(pace: Pace, phase: number) {
  const rows = runningSource[pace];
  const at = gaitPhase(phase) * rows.length, i = Math.floor(at);
  const next = rows[(i + 1) % rows.length];
  return rows[i].map((v, j) => v + (next[j] - v) * (at - i));
}

/** Fit the forward jog and sprint once at clip creation. Reverse movement
 * and rigs without a complete body retain the procedural gait. */
export function fitRunning(phase: number, pace: Pace, rig: GaitRig): Pose {
  const pose = sampleHubGait(phase, pace, rig);
  if (!rig.runner) return pose;
  const sprint = pace === "run", vesper = rig.runner === "Vesper";
  const skirt = (rig.skirtRoom ?? 0) > 0;
  // The forward hand peaks as the opposite knee drives up, before the
  // shoe strikes. A longer flight puts that peak earlier in the sprint.
  const drive = phase + (sprint ? .10 : .045);
  const left = sample(pace, drive), right = sample(pace, drive + .5);
  // Remove the donor's constant crouch. Keep the head close to level
  // through the two chest pulses and the shoulders turning against the hips.
  const lean = (sprint ? .19 : .09) + (left[2] + right[2]) * .014;
  const twist = (left[3] - right[3]) * (sprint ? .115 : .078);
  const roll = (left[4] - right[4]) * (vesper ? .023 : .015);
  const arm = (sign: number, [pump, carry]: number[]): NonNullable<Pose["left"]> => {
    const upper = (sprint ? -.25 : -.17) + pump * (sprint ? .75 : .51) * (vesper ? .91 : 1);
    const lower = (sprint ? 1.32 : .94) + carry * (sprint ? .85 : .65);
    // Keep a low backswing clear of the hips, then bring the wrist in
    // as it drives forward and up past the waist.
    const low = Math.max(0, Math.cos(lower));
    const width = .11 + .27 * low + (rig.skirtRoom ?? 0) * (sprint ? 5.4 : 3 * low);
    return [[sign * .28, -Math.cos(upper), Math.sin(upper)],
      [sign * width, -Math.cos(lower), Math.sin(lower)]];
  };

  const contact = HUB_GAITS[pace].contact;
  for (const side of ["l", "r"] as const) {
    const p = gaitPhase(phase + (side === "l" ? 0 : .5));
    if (p <= contact) continue;
    // The donor's toe-off occurs near .2. Map its free foot to our
    // recovery window, easing back to the exact heel strike at both ends.
    const t = (p - contact) / (1 - contact);
    const pitch = sample(pace, .2 + .8 * t)[5];
    const swing = Math.sin(Math.PI * t) ** 2;
    const bend = swing * (pitch + 1) * (sprint ? .52 : .34);
    // Recover the heel early and let it fall as the shin swings forward.
    // Keep the tested ankle arc under the long skirt.
    const recovery = skirt ? 0 : swing * rig.scale * (sprint ? .16 : .055);
    const [x, y, z, yaw, angle = 0] = pose.feet![side]!;
    pose.feet![side] = [x, y + recovery * Math.cos(Math.PI * t), z - .24 * recovery, yaw,
      angle + bend * (skirt ? .3 : 1)];
  }
  return {
    ...pose, left: arm(1, left), right: arm(-1, right),
    // The fitted skirt follows the pelvis. Preserve its tested yaw and roll
    // and limit the extra shoe pitch inside the moving lining.
    pelvis: skirt ? pose.pelvis : [0, -.45 * twist, roll],
    torso: [lean, twist, -.8 * roll],
    head: [.025 - .8 * lean, -.48 * twist, -.15 * roll],
  };
}
