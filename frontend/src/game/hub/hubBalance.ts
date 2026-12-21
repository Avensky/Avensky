import { MathUtils } from "three";

export type HubBalance = { turn: number; brake: number; land: number };

/** A small, reversible post-mixer adjustment. The gait still owns both shoes.
 * Filter speed loss over several frames so snapshot jitter doesn't pump the knees. */
export function createHubBalance() {
  const pose: HubBalance = { turn: 0, brake: 0, land: 0 };
  let heading: number | undefined, pace = 0, recent = 0;
  function reset() {
    heading = undefined;
    recent = pace = pose.turn = pose.brake = pose.land = 0;
  }
  return {
    reset,
    sample(dt: number, yaw: number | undefined, speed: number, landing: number) {
      if (yaw === undefined || !Number.isFinite(yaw) || !(dt > 0 && dt <= .1)) {
        reset();
        return;
      }
      const delta = yaw - (heading ?? yaw);
      const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
      if (heading === undefined || Math.abs(angle) > .65) {
        reset();
        recent = pace = speed;
      }
      heading = yaw;
      recent = MathUtils.damp(recent, speed, 19, dt);
      pace = MathUtils.damp(pace, speed, 5, dt);
      const drive = MathUtils.smoothstep(recent, 1.1, 4.6);
      const turn = Math.abs(angle) > .65 ? 0 : MathUtils.clamp(angle / (dt * 1.9), -1, 1) * drive;
      const brake = MathUtils.smoothstep(pace - recent, .52, 1.65) * MathUtils.smoothstep(pace, 1.1, 2.5);
      pose.turn = MathUtils.damp(pose.turn, turn, 13, dt);
      pose.brake = MathUtils.damp(pose.brake, brake, 17, dt);
      pose.land = landing;
      if (Math.abs(pose.turn) + pose.brake + pose.land > .002) return pose;
    },
  };
}
