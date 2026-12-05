import { MathUtils } from "three";

export type DriveInput = {
  automatic: boolean; gear: number | null; throttle: number; brake: number;
  delta: number; reducedMotion: boolean;
};
const saturate = (x: number) => Number.isFinite(x) ? MathUtils.clamp(x, 0, 1) : 0;
const ease = MathUtils.smoothstep;

// The BRZ gate has reverse on the far left. Positive local X is the driver's
// left, positive Z points toward the windshield. Automatic D stays put.
function gate(gear: number) {
  return { left: gear < 0 ? 1.85 : gear ? 1 - Math.floor((gear - 1) / 2) : 0,
    forward: gear === 0 ? 0 : gear % 2 ? 1 : -1 };
}

/** Only confirmed ratio changes start a stroke. This is a visual follower of
 * the server's assisted clutch. Never write eased values back into controls. */
export function createDriverShift() {
  const pose = { left: 0, forward: 0, reach: 0, clutch: 0, throttle: 0, brake: 0, brakeFoot: 0 };
  let previous: number | undefined, from = gate(0), to = gate(0);
  let elapsed = 1, startReach = 0, startClutch = 0;
  return (input?: DriveInput) => {
    const gear = input?.gear;
    const selected = !input?.automatic && gear != null && Number.isInteger(gear) && gear >= -1 && gear <= 6
      ? gear : undefined;
    const dt = input ? Math.min(.1, saturate(input.delta)) : 0;
    if (selected !== previous) {
      from = { left: pose.left, forward: pose.forward };
      to = gate(selected ?? 0);
      startReach = pose.reach; startClutch = pose.clutch;
      elapsed = selected === undefined || previous === undefined ? 1 : 0;
      previous = selected;
    }
    elapsed = input?.reducedMotion ? 1 : Math.min(1, elapsed + dt);
    // The hand arrives before the knob moves. Pass through neutral first,
    // traverse the cross-gate and then engage before returning to the rim.
    pose.reach = MathUtils.lerp(startReach, 1, ease(elapsed, 0, .135)) * (1 - ease(elapsed, .30, .49));
    pose.forward = from.forward * (1 - ease(elapsed, .135, .18)) + to.forward * ease(elapsed, .22, .275);
    pose.left = MathUtils.lerp(from.left, to.left, ease(elapsed, .18, .22));
    pose.clutch = MathUtils.lerp(startClutch, 1, ease(elapsed, 0, .09)) * (1 - ease(elapsed, .22, .37));
    // Reverse input first brakes a forward ratio. Once reverse engages
    // that same held control drives the accelerator.
    const throttle = input?.throttle ?? 0;
    const directionBrake = gear != null && gear > 0 ? saturate(-throttle) : 0;
    const brake = Math.max(saturate(input?.brake ?? 0), directionBrake);
    const target = brake > .01 ? 1 : 0;
    // Shift the shoe across before depressing either plate. Brake takes
    // priority when two devices overlap, regardless of analog pressure.
    pose.brakeFoot = !input || input.reducedMotion ? target :
      MathUtils.clamp(target, pose.brakeFoot - dt * 10, pose.brakeFoot + dt * 10);
    pose.brake = brake * ease(pose.brakeFoot, .8, 1);
    const gas = saturate(Math.abs(throttle)) * (1 - ease(pose.brakeFoot, 0, .2));
    pose.throttle = gas * (1 - ease(elapsed, 0, .06) + ease(elapsed, .21, .35));
    return pose;
  };
}
