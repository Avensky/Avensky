import { MathUtils } from "three";
import type { HubMotionActor } from "./hubMotionPresentation";

// One complete left/right exchange, measured along the displayed wall.
const STRIDE = .28;
export type LedgeTravel = {
  shimmy: number; corner: number;
  left: number; right: number; lift: number;
};

/** One sampler per skeleton. A straight ledge is parameterized by travel,
 * an inside pivot by change in facing (the feet can stay in one place).
 * Neither clock advances just because the player holds the stick. */
export function createLedgeTravel() {
  const frame: LedgeTravel = { shimmy: 0, corner: 0, left: 0, right: 0, lift: 0 };
  let prior: HubMotionActor["climb_mode"], x = 0, y = 0, z = 0, yaw = 0;
  let measured = false, direction = 0;
  function reset() {
    prior = undefined;
    measured = false;
    direction = 0;
    frame.shimmy = frame.corner = frame.left = frame.right = frame.lift = 0;
  }
  return {
    reset,
    sample(actor: HubMotionActor, dt: number, continuous: boolean) {
      const { feet, yaw: facing, climb_mode: mode } = actor;
      if (!actor.climbing || !mode || actor.dead || actor.swimming || actor.grounded || actor.vaulting ||
          !feet || !feet.every(Number.isFinite) || facing === undefined || !Number.isFinite(facing)) {
        reset();
        return frame;
      }
      const dx = feet[0] - x, dz = feet[2] - z;
      const turn = Math.atan2(Math.sin(facing - yaw), Math.cos(facing - yaw));
      if (!continuous || Math.hypot(dx, feet[1] - y, dz) > .22 || Math.abs(turn) > .8) reset();
      const shift = actor.climb_shift ?? 0;
      const lip = mode === "hanging" && actor.climb_contact?.height !== undefined;
      if (mode === "cornering") {
        if (prior !== mode) {
          frame.corner = 0;
          direction = 0;
        }
        // Outer and inner turns rotate in opposite senses for the same
        // leading hand. The server supplies that hand via signed shift.
        if (!direction) direction = Math.sign(shift);
        if (prior !== undefined && direction) {
          frame.corner = direction * Math.min(1, Math.abs(frame.corner) + Math.abs(turn) / (Math.PI / 2));
        }
      } else if (prior !== mode || measured !== lip) {
        frame.shimmy = frame.left = frame.right = frame.lift = 0;
      } else if (Math.abs(shift) > .06 || frame.shimmy !== 0 || frame.lift !== 0) {
        // Include residual display smoothing after a stop. Ignore
        // approach drift on a fresh catch until sideways movement begins.
        const along = dx * Math.cos(facing) - dz * Math.sin(facing);
        const cycles = frame.shimmy + along / STRIDE;
        const p = cycles - Math.floor(cycles);
        frame.shimmy = p;
        // Each palm moves one full stride in half a cycle. Subtract
        // the body's travel so the other palm stays fixed in the world.
        frame.left = STRIDE * (MathUtils.smoothstep(p, 0, .5) - p);
        frame.right = STRIDE * (MathUtils.smoothstep(p, .5, 1) - p);
        const swing = Math.sin(2 * Math.PI * p);
        frame.lift = Math.abs(shift) > .06 && Math.abs(along) > 1e-6
          ? swing * Math.abs(swing) : MathUtils.damp(frame.lift, 0, 24, dt);
      }
      [x, y, z] = feet;
      yaw = facing;
      prior = mode;
      measured = lip;
      return frame;
    },
  };
}
