import { MathUtils } from "three";

export type DriveInput = {
  automatic: boolean; gear: number | null; throttle: number; brake: number;
  speedKph?: number | null; handbrake?: number; parking?: number;
  delta: number; reducedMotion: boolean;
};
const saturate = (x: number) => Number.isFinite(x) ? MathUtils.clamp(x, 0, 1) : 0;
const ease = MathUtils.smoothstep;
const approach = (value: number, target: number, step: number) =>
  MathUtils.clamp(target, value - step, value + step);

// The BRZ gate has reverse on the far left. Positive local X is the driver's
// left, positive Z points toward the windshield. Automatic D stays put.
function gate(gear: number) {
  return { left: gear < 0 ? 1.85 : gear ? 1 - Math.floor((gear - 1) / 2) : 0,
    forward: gear === 0 ? 0 : gear % 2 ? 1 : -1 };
}

/** Only confirmed manual ratio changes start a shift. The pedals, cable and
 * hands are visual followers. They never send eased values back to physics. */
export function createDriverShift() {
  const pose = { left: 0, forward: 0, reach: 0, clutch: 0, throttle: 0, brake: 0, brakeFoot: 0,
    pull: 0, brakeGrip: 0, windowRest: 0, knobStyle: 0 };
  let previous: number | undefined, from = gate(0), to = gate(0);
  let elapsed = 1, startReach = 0, startClutch = 0, startGrip = 0;
  let cruising = 0, assist = 0, reaching = 0, swapping = 0;
  let pressure = 0, hold = 0, active = false;
  let sill = 0, open = false, style = 0;
  return (input?: DriveInput, steer = 0, windowOpen = false, peek = 0) => {
    const gear = input?.gear;
    const selected = !input?.automatic && gear != null && Number.isInteger(gear) && gear >= -1 && gear <= 6
      ? gear : undefined;
    const dt = input ? Math.min(.1, saturate(input.delta)) : 0;
    const still = !input || input.reducedMotion;
    if (selected !== previous) {
      from = { left: pose.left, forward: pose.forward };
      to = gate(selected ?? 0);
      startReach = pose.reach; startClutch = pose.clutch; startGrip = pose.brakeGrip;
      elapsed = selected === undefined || previous === undefined ? 1 : 0;
      previous = selected;
    }
    // Keep the right hand steering until the left is back on the rim.
    // Only the presentation waits. The confirmed ratio is already live.
    elapsed = still ? 1 : Math.min(1, elapsed + (sill > 0 && elapsed < .3 ? 0 : dt));
    // The hand arrives before the knob moves. Pass through neutral first,
    // traverse the cross-gate and then engage before relaxing the grip.
    pose.forward = from.forward * (1 - ease(elapsed, .135, .18)) + to.forward * ease(elapsed, .22, .275);
    pose.left = MathUtils.lerp(from.left, to.left, ease(elapsed, .18, .22));
    const shifting = elapsed < .3;
    const throttle = Number.isFinite(input?.throttle) ? input!.throttle : 0;
    const directionBrake = gear != null && gear > 0 ? saturate(-throttle) : 0;
    const brake = Math.max(saturate(input?.brake ?? 0), directionBrake);
    const speed = input?.speedKph != null && Number.isFinite(input.speedKph) ? Math.abs(input.speedKph) : Infinity;
    const momentary = saturate(input?.handbrake ?? 0), parking = saturate(input?.parking ?? 0);

    // Stop with the clutch held in gear. Feed it back through the bite point
    // with gas and rolling speed. Hard braking also disengages it at speed.
    const crawl = (1 - ease(speed, 2, 9)) * (1 - .65 * ease(Math.abs(throttle), .03, .45));
    const wantClutch = selected ? Math.max(crawl, ease(Math.max(brake, momentary), .55, .8)) : 0;
    assist = still || !selected ? wantClutch : approach(assist, wantClutch, dt * (wantClutch > assist ? 11 : 4));
    pose.clutch = Math.max(assist, MathUtils.lerp(startClutch, 1, ease(elapsed, 0, .09)) * (1 - ease(elapsed, .22, .37)));

    // Let a short B/touch pulse survive the arm's approach. The cable remains
    // latched after the hand lets go. A gear change has priority over the
    // reaching gesture, without suppressing the real brake input.
    if (!active || still) {
      pose.pull = parking;
      reaching = swapping = pressure = hold = 0;
    }
    active = Boolean(input);
    if (still) pose.pull = Math.max(parking, momentary);
    else {
      pressure = Math.max(pressure, momentary);
      const target = Math.max(pressure, parking);
      if (!shifting && target !== pose.pull && pose.reach > .95 && pose.brakeGrip > .95) {
        pose.pull = approach(pose.pull, target, dt * 8);
        hold = .12;
      }
      if (pose.pull === target) {
        pressure = momentary;
        hold = Math.max(0, hold - dt);
      }
    }
    const pulling = !still && (hold > 0 || momentary > 0 || pressure > 0 || pose.pull !== parking);
    // Hold the knob in a forward gear, even at a stop. Give switch looks,
    // turns and braking priority. Let the right hand take the rim before
    // the left arm moves onto the sill, and reverse that order on return.
    const steady = !still && !pulling && !parking && gear != null && gear > 0 &&
      Number.isFinite(speed) && !peek && Math.abs(steer) < .10 && brake < .02;
    const canLean = windowOpen && speed >= 15;
    if (open !== canLean) { cruising = 0; open = canLean; }
    cruising = steady ? (cruising + dt) % 24 : 0;
    if (steady && shifting) cruising = Math.max(cruising, open ? 6 : .55);
    const lean = open && cruising >= 1.5 && cruising < 6;
    const rest = open ? cruising >= 6 && (cruising < 11.5 || cruising >= 13) : cruising >= .55 && cruising < 22.7;
    sill = still ? 0 : approach(sill, lean && !pose.reach ? 1 : 0, dt / (lean ? .62 : steady && !shifting ? .48 : .20));
    pose.windowRest = ease(sill, 0, 1);
    if (shifting) {
      pose.reach = MathUtils.lerp(startReach, 1, ease(elapsed, 0, .135));
      pose.brakeGrip = startGrip * (1 - ease(elapsed, 0, .13));
      // A straight upshift can finish with the hand already resting on
      // the new gear. Do not start a second reach from the wheel.
      reaching = rest ? 1 : 0;
      swapping = 0;
    } else {
      // A brake request that interrupts a resting hand transfers directly
      // between the two grips instead of snapping the wrist to the rim.
      if (pulling && !pose.reach) swapping = 1;
      reaching = approach(reaching, !sill && (pulling || rest) ? 1 : 0, dt / (pulling ? .14 : rest ? .38 : .21));
      swapping = pulling ? Math.min(1, swapping + dt / .14) : reaching ? swapping : 0;
      pose.reach = Math.max(ease(reaching, 0, 1), 1 - ease(elapsed, .30, .49));
      pose.brakeGrip = ease(swapping, 0, 1);
    }

    // Ease around the cap in two directions with long, still holds between.
    // Shift and handbrake reaches use the calibrated central grip.
    const targetStyle = cruising >= 5.5 && cruising < 9.5 ? 1 : cruising >= 15.5 && cruising < 20 ? -1 : 0;
    style = still ? 0 : approach(style, rest && elapsed >= .49 ? targetStyle : 0, dt / (shifting || pulling ? .13 : steady ? .68 : .21));
    pose.knobStyle = Math.sign(style) * ease(Math.abs(style), 0, 1) * pose.reach * (1 - pose.brakeGrip);

    // Reverse input first brakes a forward ratio. Once reverse engages
    // that same held control drives the accelerator.
    const target = brake > .01 ? 1 : 0;
    pose.brakeFoot = still ? target : approach(pose.brakeFoot, target, dt * 10);
    pose.brake = brake * ease(pose.brakeFoot, .8, 1);
    const gas = saturate(Math.abs(throttle)) * (1 - ease(pose.brakeFoot, 0, .2));
    pose.throttle = gas * (1 - ease(elapsed, 0, .06) + ease(elapsed, .21, .35));
    return pose;
  };
}
