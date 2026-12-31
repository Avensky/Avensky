import { MathUtils, Vector3 } from "three";
import type { HubActor } from "./hubStore";

export const PULL_UP_SECONDS = .62;
export type PullUpFrame = { progress: number; front: number; height: number };
type Sample = Pick<HubActor, "feet" | "yaw" | "grounded" | "climbing" | "climb_mode" | "climb_contact" |
  "swimming" | "vaulting" | "dead" | "transition" | "taxi">;

/** The server commits a successful mantle in one tick. Interpolate only
 * between those two confirmed feet positions, lifting before crossing the
 * lip. Never start from input, elapsed grip time or an unmeasured wall. */
export function createHubPullUp() {
  const start = new Vector3(), landing = new Vector3(), target = new Vector3();
  const frame: PullUpFrame = { progress: 0, front: 0, height: 0 };
  let armed = false, elapsed = 0, lip = 0, rise = 0, yaw = 0;
  function reset() { armed = false; elapsed = 0; }
  return {
    frame,
    reset,
    get active() { return elapsed > 0; },
    update(dt: number, actor: Sample | undefined, shown: Vector3) {
      if (!actor || actor.dead || actor.swimming || actor.vaulting || actor.transition || actor.taxi?.stage === "riding" ||
          !(dt > 0 && dt <= .1)) {
        reset();
        return false;
      }
      const contact = actor.climb_contact;
      if (actor.climbing || !actor.grounded) {
        reset();
        if (actor.climbing && actor.climb_mode === "hanging" && contact?.height !== undefined &&
            contact.height >= .25 && contact.height <= 1.55 && contact.front > 0 && contact.front <= .85) {
          armed = true;
          start.fromArray(actor.feet);
          yaw = actor.yaw;
          lip = contact.front;
          rise = contact.height;
        }
        return false;
      }
      if (!armed && !elapsed) return false;
      target.fromArray(actor.feet);
      const dx = target.x - start.x, dz = target.z - start.z;
      const forward = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      if (armed) {
        armed = false;
        // Allow the 25 mm roof clearance and a short step between packets.
        if (Math.abs(target.y - start.y - rise - .025) > .12 || Math.abs(side) > .4 ||
            forward < lip + .1 || forward > 2.55 || shown.distanceToSquared(start) > .16) return false;
        landing.copy(target);
        lip += (start.x - shown.x) * Math.sin(yaw) + (start.z - shown.z) * Math.cos(yaw);
        rise += start.y - shown.y;
        start.copy(shown);
      }
      // Give control straight back on a new jump, respawn or a fast run-out.
      if (Math.abs(target.y - landing.y) > .2 || target.distanceToSquared(landing) > 3.24 ||
          Math.cos(actor.yaw - yaw) < .4 || elapsed + dt >= PULL_UP_SECONDS) {
        reset();
        return false;
      }
      // Shorten the visual settle if the server is already moving away.
      elapsed += dt * (1 + 4 * MathUtils.smoothstep(target.distanceTo(landing), .03, .68));
      const p = Math.min(1, elapsed / PULL_UP_SECONDS);
      const across = MathUtils.smoothstep(p, .50, .97);
      const lift = MathUtils.smoothstep(p, .11, .77);
      shown.lerpVectors(start, target, across);
      shown.y = MathUtils.lerp(start.y, target.y, lift);
      frame.progress = p;
      frame.front = lip - (shown.x - start.x) * Math.sin(yaw) - (shown.z - start.z) * Math.cos(yaw);
      frame.height = rise - (shown.y - start.y);
      return true;
    },
  };
}
