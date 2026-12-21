import type { PullUpFrame } from "./hubPullUp";
import type { HubActor } from "./hubStore";

export type HubMotionPresentation = { pullUp?: PullUpFrame; feet: readonly [number, number, number]; yaw: number };
export type HubMotionActor = Pick<HubActor, "speed" | "grounded" | "swimming" | "climbing" | "climb_mode" | "climb_contact" | "climb_shift" | "vaulting" | "vault_progress" | "vault_height" | "vault_front" | "vertical_speed" | "dead" | "parkour" | "taxi"> & {
  feet?: readonly [number, number, number]; yaw?: number; presentation?: HubMotionPresentation;
  partner?: HubActor["partner"];
};

/** Animation follows the frame the player sees. Network snapshots still own
 * the actor; this sampler neither extrapolates nor writes their position.
 */
export function createHubMotionPresentation() {
  let continuous = false, hasPrevious = false, x = 0, z = 0;
  const feet: [number, number, number] = [0, 0, 0];
  const frame: HubMotionActor = { speed: 0, grounded: true, swimming:false, climbing:false, climb_mode:undefined, climb_shift:0,
    vaulting:false, vault_progress:0, vault_height:0, vault_front:0, vertical_speed:undefined, dead:false, feet, yaw: 0 };
  return {
    get continuous() { return continuous; },
    reset() { hasPrevious = continuous = false; },
    sample(delta: number, actor: HubMotionActor): HubMotionActor {
      const shown = actor.presentation;
      if (!shown || !shown.feet.every(Number.isFinite) || !Number.isFinite(shown.yaw)) {
        hasPrevious = continuous = false;
        return actor;
      }
      const dt = Math.max(0, Number.isFinite(delta) ? delta : 0);
      const distance = Math.hypot(shown.feet[0] - x, shown.feet[2] - z);
      // A first frame, pause or discontinuous relocation establishes a new
      // origin. It is not a sprint across the displacement in a single frame.
      continuous = hasPrevious && dt > 0 && dt < .5 && distance <= Math.max(.25, dt * 12);
      frame.speed = continuous
        ? Math.min(8, distance / dt) : 0;
      x = shown.feet[0]; z = shown.feet[2]; hasPrevious = true;
      feet[0] = x; feet[1] = shown.feet[1]; feet[2] = z;
      frame.yaw = shown.yaw; frame.grounded = actor.grounded; frame.swimming = actor.swimming === true;
      frame.climbing = actor.climbing === true;
      frame.parkour = actor.parkour;
      frame.climb_contact = actor.climb_contact;
      frame.climb_mode = actor.climb_mode;
      frame.climb_shift = actor.climb_shift ?? 0;
      frame.vaulting = actor.vaulting === true;
      frame.vault_progress = actor.vault_progress ?? 0;
      frame.vault_height = actor.vault_height ?? 0;
      frame.vault_front = actor.vault_front ?? 0;
      frame.vertical_speed = actor.vertical_speed;
      frame.dead = actor.dead === true;
      return frame;
    },
  };
}
