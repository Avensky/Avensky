import { MathUtils } from "three";

export type BrowAdjustments = { thickness: number; height: number; spacing: number; curvature: number };
export const DEFAULT_BROW_ADJUSTMENTS: Readonly<BrowAdjustments> = Object.freeze({
  thickness: 0, height: 0, spacing: 0, curvature: 0,
});

const amount = (value: number) => Number.isFinite(value) ? MathUtils.clamp(value, -1, 1) : 0;

// Presets describe a silhouette in bind-space metres. Slider offsets remain
// independent so changing preset never overwrites a player's fine tuning.
export function browProfile(style?: string, adjustments = DEFAULT_BROW_ADJUSTMENTS) {
  return {
    arch: style === "arched" ? .0045 : style === "straight" ? -.0035 : 0,
    round: (style === "rounded" ? .0038 : 0) + amount(adjustments.curvature) * .0024,
    angle: style === "angled" ? .0048 : 0,
    tail: style === "lifted" ? .0046 : 0,
    thickness: (style === "bold" ? 1.35 : style === "slim" ? .63 : style === "tapered" ? 1.15 : 1)
      * (1 + amount(adjustments.thickness) * .32),
    taper: style === "tapered" ? .55 : 0,
    height: amount(adjustments.height) * .0024,
    spacing: amount(adjustments.spacing) * .0028,
  };
}

export type BrowProfile = ReturnType<typeof browProfile>;

// Measure from the midline. Keep the two inner tips on their own side even
// at minimum spacing. The outer end follows less to stay on the temple.
export function browTransform(profile: BrowProfile, x: number) {
  const step = MathUtils.smoothstep;
  const arch = step(x, .009, .036) * (1 - step(x, .041, .054));
  const round = Math.max(0, 1 - ((x - .028) / .024) ** 2);
  const angle = Math.max(0, 1 - Math.abs(x - .038) / (x < .038 ? .027 : .015));
  const tail = step(x, .019, .051);
  // Ease towards the eyelid limit when Straight, low height and negative
  // curvature compound. Keep independent control through the last step.
  const lift = profile.height + profile.arch * arch + profile.round * round + profile.angle * angle + profile.tail * tail;
  const excess = Math.max(0, -.0035 - lift);
  return {
    shift: profile.spacing * step(x, 0, .006) * (1 - .65 * tail),
    lift: lift + excess * excess / (.002 + excess),
    scale: MathUtils.clamp(profile.thickness * (1 - profile.taper * tail), .42, 1.7),
  };
}
