import type { HubMotionActor } from "./hubMotionPresentation";
import type { Emote, FingerCurls } from "../characters/garageEmotes";

// These dimensions are copied from the server's approved Rapier obstacle.
// They are presentation-only, never inputs to collision or world movement.
export const VAULT_MIN_HEIGHT = .48;
export const VAULT_MAX_HEIGHT = 1.18;
export const VAULT_MIN_FRONT = .34;
export const VAULT_MAX_FRONT = .83;
export const DEFAULT_VAULT_HEIGHT = .86;
export const DEFAULT_VAULT_FRONT = .56;
export const VAULT_ASCEND_END = 22 / 70;
export const VAULT_CROSS_END = 47 / 70;
export const VAULT_DURATION = 70 / 60;
export const VAULT_MOTIONS = ["vault", "vaultLowFar", "vaultHighNear", "vaultHighFar"] as const;
export type VaultMotion = typeof VAULT_MOTIONS[number];
export type VaultRig = { braceSpread?: number; skirtRoom?: number; shoulderHeight: number; shoulderDepth: number; armReach: number; scale: number };
export const DEFAULT_VAULT_RIG: VaultRig = {
  shoulderHeight: 1.36, shoulderDepth: 0, armReach: .69, scale: 1,
};
type Pose = Emote["keys"][number][1];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const safe = (x: number, fallback: number) => Number.isFinite(x) ? x : fallback;

/** The hub sends every fourth simulation tick. The displayed height between
 * snapshots gives us the same ascent clock for the hands, knees and cloth. */
export function displayedVaultProgress(actor: HubMotionActor) {
  const p = clamp(safe(actor.vault_progress ?? 0, 0), 0, 1);
  if (!actor.feet || !actor.presentation || !actor.vault_height || p >= VAULT_ASCEND_END) return p;
  const { feet, yaw } = actor.presentation;
  const dx = actor.feet[0] - feet[0], dy = actor.feet[1] - feet[1], dz = actor.feet[2] - feet[2];
  if (!(dx * dx + dy * dy + dz * dz < .25 && Number.isFinite(yaw))) return p;
  return clamp(p - dy * VAULT_ASCEND_END / (actor.vault_height + .17), 0, VAULT_ASCEND_END);
}

/** Bilinear weights over fixed-low/high and near/far handrail poses. */
export function vaultBlend(height: number, front: number): Record<VaultMotion, number> {
  const h = clamp((safe(height, DEFAULT_VAULT_HEIGHT) - VAULT_MIN_HEIGHT) /
    (VAULT_MAX_HEIGHT - VAULT_MIN_HEIGHT), 0, 1);
  const d = clamp((safe(front, DEFAULT_VAULT_FRONT) - VAULT_MIN_FRONT) /
    (VAULT_MAX_FRONT - VAULT_MIN_FRONT), 0, 1);
  return {
    vault: (1 - h) * (1 - d),
    vaultLowFar: (1 - h) * d,
    vaultHighNear: h * (1 - d),
    vaultHighFar: h * d,
  };
}

/** Solve contact in the existing animation system's shoulder-width / arm-reach
 * coordinates. The authoritative capsule rises during the 22-tick ascent.
 * A short hand push braces on the actual rail, then releases for leg clearance.
 * Unreachable hand targets are shortened instead of stretching the elbows.
 */
function handsOnRail(height: number, front: number, progress: number, rig: VaultRig): Pose {
  const ascent = (height + .17) * clamp(progress / VAULT_ASCEND_END, 0, 1);
  const reach = Math.max(.35, rig.armReach);
  let y = (height - ascent - rig.shoulderHeight) / reach;
  let z = (front + .035 - rig.shoulderDepth) / reach;
  const length = Math.hypot(y, z);
  const factor = length > 1.04 ? 1.04 / length : 1;
  y = clamp(y * factor, -1.04, 1.04);
  z = clamp(z * factor, -.15, 1.04);
  // A close, low brace passes beside the raised knees and skirt.
  const across = rig.skirtRoom === undefined ? (rig.braceSpread ?? .94) : 2.65;
  return { leftHand: [across, y, z], rightHand: [-across, y, z] };
}

/** Bar contact opens the palm, wraps each finger segment around the rail,
 * then releases into a tucked two-foot crossing. Ankle and toe rotation
 * complement the server-owned capsule sweep; visual joints cannot vault
 * otherwise invalid obstacles.
 */
export function detailVaultPose(phase: number, pose: Pose): Pose {
  const p = clamp(phase, 0, 1);
  const bracing = p >= .075 && p <= .17;
  const crossing = p > .17 && p < VAULT_CROSS_END;
  const recovery = p >= VAULT_CROSS_END;
  // Level shoes at both ground-contact endpoints. The active bar lift may
  // flex toes and pitch the ankles, but the final landing must settle flat.
  const ankle = bracing ? .24 : crossing ? -.27
    : recovery ? .16 * (1 - p) : 0;
  const forefoot = bracing ? -.21 : crossing ? .075
    : recovery ? -.10 * (1 - p) : 0;
  const fingers: FingerCurls = bracing
    ? [.82, .95, .91, .87, .82]
    : crossing ? [.34, .34, .36, .39, .45]
    : recovery ? [.30, .37, .41, .44, .47]
    : [.40, .50, .55, .59, .62];
  const pitch = bracing ? .18 : crossing ? -.12 : recovery ? .12 * (1 - p) : 0;
  const yaw = bracing ? .085 : 0;
  const roll = bracing ? .12 : crossing ? -.07 : recovery ? .03 * (1 - p) : 0;
  const foot = (side: "l" | "r") => {
    const offset = pose.feet?.[side] ?? [0, 0, 0] as const;
    return [offset[0], offset[1], offset[2], offset[3] ?? 0, ankle] as const;
  };
  return {
    ...pose,
    feet: { l: foot("l"), r: foot("r") },
    footFacing: { l: [ankle, 0, bracing ? -.055 : crossing ? -.04 : 0],
      r: [ankle, 0, bracing ? .055 : crossing ? .04 : 0] },
    toes: { l: forefoot, r: forefoot * .93 },
    wrists: { l: [pitch, yaw, roll], r: [pitch, -yaw, -roll] },
    fingers: [bracing ? "pole-grip" : recovery ? "cup" : "open",
      bracing ? "pole-grip" : recovery ? "cup" : "open"],
    fingerCurls: { l: fingers, r: fingers },
    ...(bracing ? {
      leftPalm: [[0, -.45, .90], [0, -.92, -.38]] as const,
      rightPalm: [[0, -.45, .90], [0, -.92, -.38]] as const,
    } : {}),
  };
}

/** Compiled ONCE per character rig; the animation mixer interpolates corners.
 * Both feet remain server-owned. These clips never contain world root motion.
 */
export function createHubVaultEmotes(rig: VaultRig = DEFAULT_VAULT_RIG, legScale = rig.scale, fitted = false): readonly Emote[] {
  return VAULT_MOTIONS.map((name, index): Emote => {
    const height = index >= 2 ? VAULT_MAX_HEIGHT : VAULT_MIN_HEIGHT;
    const front = index % 2 === 1 ? VAULT_MAX_FRONT : VAULT_MIN_FRONT;
    const tall = (height - VAULT_MIN_HEIGHT) / (VAULT_MAX_HEIGHT - VAULT_MIN_HEIGHT);
    // Bar hand contacts use this avatar's arm reach; knee tuck and
    // leg-clearance distances instead follow its measured leg proportions.
    const scale = clamp(safe(legScale, 1), .7, 1.5);
    const tuck = (.27 + .20 * tall) * scale;
    const brace = handsOnRail(height, front, .075, rig);
    const push = handsOnRail(height, front, .17, rig);
    const keys: readonly (readonly [number, Pose])[] = [
      [0, { torso: [.14, 0, 0], head: [.02, 0, 0],
        left: [[.32, -.82, .26], [.36, -.84, .40]],
        right: [[-.32, -.82, .26], [-.36, -.84, .40]],
        feet: { l: [0, 0, -.02], r: [0, 0, .02] } }],
      [.075, { torso: [.36 - .07 * tall, 0, 0], head: [.04, 0, 0],
        ...brace, knees: { l: [.18, 0, 1], r: [-.18, 0, 1] },
        feet: { l: [0, .10 * scale, -.06], r: [0, .07 * scale, .02] } }],
      [.17, { torso: [.32, 0, 0], head: [-.02, 0, 0],
        ...push, knees: { l: [.21, 0, 1], r: [-.21, 0, 1] },
        feet: { l: [0, .19 * scale, .05], r: [0, .17 * scale, -.06] } }],
      [VAULT_ASCEND_END, { torso: [.29, 0, 0], head: [-.05, 0, 0],
        left: [[.39, .16, .75], [.40, -.18, .93]],
        right: [[-.39, .16, .75], [-.40, -.18, .93]],
        knees: { l: [.28, 0, 1], r: [-.25, 0, 1] },
        feet: { l: [0, tuck, .27], r: [0, (.18 + .17 * tall) * scale, -.14] } }],
      [.49, { torso: [.26, 0, 0], head: [-.03, 0, 0],
        left: [[.36, .10, .85], [.42, -.25, .92]],
        right: [[-.36, .10, .85], [-.42, -.25, .92]],
        knees: { l: [.31, 0, 1], r: [-.31, 0, 1] },
        feet: { l: [0, (.24 + .12 * tall) * scale, .37],
          r: [0, tuck, .18] } }],
      [VAULT_CROSS_END, { torso: [.19, 0, 0], head: [0, 0, 0],
        left: [[.35, -.39, .53], [.50, -.70, .60]],
        right: [[-.35, -.39, .53], [-.50, -.70, .60]],
        knees: { l: [.17, 0, 1], r: [-.18, 0, 1] },
        feet: { l: [0, (.14 + .10 * tall) * scale, .27],
          r: [0, (.19 + .12 * tall) * scale, .20] } }],
      [.86, { torso: [.10, 0, 0], head: [0, 0, 0],
        left: [[.30, -.73, .29], [.34, -.90, .39]],
        right: [[-.30, -.73, .29], [-.34, -.90, .39]],
        feet: { l: [0, .04 * scale, .13], r: [0, .07 * scale, .04] } }],
      [1, { torso: [.03, 0, 0], head: [0, 0, 0],
        left: [[.28, -.94, .14], [.32, -.98, .22]],
        right: [[-.28, -.94, .14], [-.32, -.98, .22]],
        feet: { l: [0, 0, 0], r: [0, 0, 0] } }],
    ];
    // Drive the leading knee through as the opposite arm reaches, then
    // sweep both arms outward to balance the staggered landing. Leave the
    // measured palm targets and original fallback poses intact.
    const release: readonly (readonly [number, Pose])[] = [
      [VAULT_ASCEND_END, {
        torso: [.50, -.14, -.095], head: [-.28, .09, .07],
        left: [[.65, .05, -.52], [.66, -.68, .28]],
        right: [[-.47, .12, .78], [-.24, .22, .92]],
        knees: { l: [.10, 0, 1], r: [-.14, 0, 1] },
        feet: { l: [0, tuck * .87, .19], r: [0, (.21 + .14 * tall) * scale, -.25] },
      }],
      [.49, {
        torso: [.39, -.09, -.075], head: [-.20, .06, .04],
        left: [[.84, -.28, -.48], [.78, -.49, .17]],
        right: [[-.74, -.12, .65], [-.46, -.41, .78]],
        knees: { l: [.11, 0, 1], r: [-.11, 0, 1] },
        feet: { l: [0, (.21 + .10 * tall) * scale, .29], r: [0, tuck * .91, -.04] },
      }],
      [VAULT_CROSS_END, {
        torso: [.20, .035, .025], head: [-.07, -.02, -.02],
        left: [[.65, -.54, -.32], [.60, -.74, .24]],
        right: [[-.68, -.46, .12], [-.62, -.65, .55]],
        feet: { l: [0, .105 * scale, .24], r: [0, .22 * scale, .025] },
      }],
      [.86, {
        torso: [.11, .04, .02], head: [-.03, -.03, -.015],
        left: [[.50, -.73, -.12], [.48, -.89, .18]],
        right: [[-.52, -.73, .09], [-.50, -.80, .47]],
        feet: { l: [0, .025 * scale, .12], r: [0, .08 * scale, -.055] },
      }],
      [1, {
        torso: [.20, 0, 0], head: [-.055, 0, 0],
        left: [[.40, -.70, .26], [.42, -.76, .52]],
        right: [[-.40, -.70, .26], [-.42, -.76, .52]],
        feet: { l: [0, 0, .03], r: [0, 0, -.02] },
      }],
    ];
    const sequence = fitted ? [...keys.slice(0, 3), ...release] : keys;
    return { id: `hub-${name}`, name, duration: VAULT_DURATION,
      keys: sequence.map(([phase, pose]) => [phase, detailVaultPose(phase, pose)] as const) };
  });
}
