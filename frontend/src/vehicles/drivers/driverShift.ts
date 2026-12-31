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
// left, positive Z points toward the windshield.
function gate(gear: number) {
  return { left: gear < 0 ? 1.85 : gear ? 1 - Math.floor((gear - 1) / 2) : 0,
    forward: gear === 0 ? 0 : gear % 2 ? 1 : -1 };
}

// In both modes the BRZ has the same six-speed hardware. Automatic assist
// chooses the ratio for the driver. Only the reported ratio moves the stick.
const footTravel = .08, pressTravel = .095, releaseTravel = .26, returnTravel = .14;
const gasLift = .16, gasTravel = .14;
const leaveGear = .18, neutral = .27, crossGate = .38, engaged = .48;

/** The pedals, cable and hands follow the car without writing to physics. */
export function createDriverShift() {
  const pose = { left: 0, forward: 0, reach: 0, clutchReach: 0, clutch: 0, throttle: 0, brake: 0, brakeFoot: 0,
    pull: 0, brakeGrip: 0, windowRest: 0, knobStyle: 0 };
  let previous: number | undefined, from = gate(0), to = gate(0);
  let elapsed = 1, startReach = 0, startGrip = 0, startGas = 0;
  let cruising = 0, reaching = 0, swapping = 0;
  let foot = 0, brakeHold = 0;
  let pressure = 0, hold = 0, active = false;
  let sill = 0, open = false, style = 0;
  return (input?: DriveInput, steer = 0, windowOpen = false, peek = 0) => {
    const gear = input?.gear;
    const selected = gear != null && Number.isInteger(gear) && gear >= -1 && gear <= 6
      ? gear : undefined;
    const dt = input ? Math.min(.1, saturate(input.delta)) : 0;
    const still = !input || input.reducedMotion;
    if (selected !== previous) {
      from = { left: pose.left, forward: pose.forward };
      to = gate(selected ?? 0);
      startReach = pose.reach; startGrip = pose.brakeGrip; startGas = pose.throttle;
      elapsed = selected === undefined || previous === undefined ? 1 : 0;
      previous = selected;
    }
    // Keep the right hand steering until the left is back on the rim.
    // Only the presentation waits. The confirmed ratio is already live.
    elapsed = still ? 1 : Math.min(1, elapsed + (sill > 0 && elapsed < engaged ? 0 : dt));
    // Exit the old slot, cross only along neutral, then enter the new slot.
    // For a same-column change there is no need to wait in the middle.
    const enterGear = from.left === to.left ? neutral : crossGate;
    const shiftEnd = enterGear + (engaged - crossGate);
    pose.forward = from.forward * (1 - ease(elapsed, leaveGear, neutral)) + to.forward * ease(elapsed, enterGear, shiftEnd);
    pose.left = MathUtils.lerp(from.left, to.left, ease(elapsed, neutral, crossGate));
    const shifting = elapsed < shiftEnd;
    const throttle = Number.isFinite(input?.throttle) ? input!.throttle : 0;
    const directionBrake = gear != null && gear > 0 ? saturate(-throttle) : 0;
    const brake = Math.max(saturate(input?.brake ?? 0), directionBrake);
    const speed = input?.speedKph != null && Number.isFinite(input.speedKph) ? Math.abs(input.speedKph) : Infinity;
    const momentary = saturate(input?.handbrake ?? 0), parking = saturate(input?.parking ?? 0);

    // Stop with the clutch held in gear. Feed it back through the bite point
    // with gas and rolling speed. Hard braking also disengages it at speed.
    const crawl = (1 - ease(speed, 2, 9)) * (1 - .65 * ease(Math.abs(throttle), .03, .45));
    const stop = ease(Math.max(brake, momentary), .55, .8);
    // A short hard brake must outlast the foot crossing from the dead pedal.
    brakeHold = still || !selected ? 0 : stop === 1 ? .22 : Math.max(0, brakeHold - dt);
    const demand = shifting || brakeHold > 0 ? 1 : selected ? Math.max(crawl, stop) : 0;
    // One reversible stroke keeps the shoe on the tread through pressure
    // changes, including interrupted shifts. Release before moving sideways.
    const targetFoot = demand > 0 ? footTravel + demand * pressTravel : 0;
    if (still || selected === undefined) foot = targetFoot;
    else if (targetFoot >= foot) foot = approach(foot, targetFoot, dt);
    else {
      // A frame can straddle engagement or the instant the tread reaches
      // its stop. Spend only the remainder on the next part of the stroke.
      let remaining = Math.min(dt, Math.max(0, elapsed - shiftEnd));
      if (foot > footTravel) {
        const toStop = (foot - footTravel) * releaseTravel / pressTravel;
        foot = approach(foot, Math.max(footTravel, targetFoot), remaining * pressTravel / releaseTravel);
        remaining = Math.max(0, remaining - toStop);
      }
      if (foot <= footTravel) foot = approach(foot, targetFoot, remaining * footTravel / returnTravel);
    }
    pose.clutchReach = ease(foot, 0, footTravel);
    pose.clutch = ease(foot, footTravel, footTravel + pressTravel);

    // Reverse input brakes a forward ratio. Wait for the right foot to
    // return from the brake before feeding gas back into the bite point.
    const braking = brake > .01 ? 1 : 0;
    pose.brakeFoot = still ? braking : approach(pose.brakeFoot, braking, dt * 10);
    pose.brake = brake * ease(pose.brakeFoot, .8, 1);
    const bite = 1 - pose.clutch;
    const available = bite * (.35 + .65 * bite) * (1 - ease(pose.brakeFoot, 0, .2));
    const gas = braking ? 0 : saturate(Math.abs(throttle)) * available;
    // Follow the current input from the visible pedal position. Releasing
    // gas mid-bite must never replay a queued press as the clutch comes up.
    const feed = still || !active ? gas : approach(pose.throttle, gas, dt / gasTravel);
    const lift = shifting ? startGas * (1 - ease(elapsed, 0, gasLift)) : 1;
    pose.throttle = Math.min(lift, available, feed);

    // Let a short B/touch pulse survive the arm's approach. The cable remains
    // latched after the hand lets go. A gear change has priority over the
    // reaching gesture, without suppressing the real brake input.
    if (!active || still) {
      pose.pull = parking;
      // Start the first live frame on the cap, including neutral, park and
      // automatic D. Reduced motion uses that same uninterrupted static grip.
      pose.reach = reaching = input ? 1 : 0;
      pose.brakeGrip = swapping = pressure = hold = 0;
    }
    active = Boolean(input);
    if (still) pose.pull = Math.max(parking, momentary);
    else {
      pressure = Math.max(pressure, momentary);
      const target = Math.max(pressure, parking);
      if (!shifting && target !== pose.pull && pose.reach === 1 && pose.brakeGrip === 1) {
        pose.pull = approach(pose.pull, target, dt * 8);
        hold = .12;
      }
      if (pose.pull === target) {
        pressure = momentary;
        hold = Math.max(0, hold - dt);
      }
    }
    const pulling = !still && (hold > 0 || momentary > 0 || pressure > 0 || pose.pull !== parking);
    // Steady cruising permits a change of grip or an open-window rest.
    // Turning, braking and looking down do not bring the arm over the radio.
    const steady = !still && !pulling && !parking && gear != null && gear > 0 &&
      Number.isFinite(speed) && !peek && Math.abs(steer) < .10 && brake < .02;
    const canLean = windowOpen && speed >= 15;
    if (open !== canLean) { cruising = 0; open = canLean; }
    cruising = steady ? (cruising + dt) % 24 : 0;
    if (steady && shifting) cruising = Math.max(cruising, open ? 6 : .55);
    const lean = open && cruising >= 1.5 && cruising < 6;
    const rest = Boolean(input) && !lean;
    sill = still ? 0 : approach(sill, lean && !pose.reach ? 1 : 0, dt / (lean ? .62 : steady && !shifting ? .48 : .20));
    pose.windowRest = ease(sill, 0, 1);
    if (shifting) {
      pose.reach = MathUtils.lerp(startReach, 1, ease(elapsed, 0, .135));
      pose.brakeGrip = startGrip * (1 - ease(elapsed, 0, .13));
      reaching = pose.reach;
      swapping = 0;
    } else {
      // Transfer between the two levers directly. The window pose is the
      // sole exception: take the wheel before giving up the left hand.
      if (pulling && !pose.reach) swapping = 1;
      reaching = approach(reaching, !sill && (pulling || rest) ? 1 : 0, dt / (pulling ? .14 : rest ? .38 : .21));
      swapping = approach(swapping, pulling ? 1 : 0, dt / .14);
      pose.reach = ease(reaching, 0, 1);
      pose.brakeGrip = ease(swapping, 0, 1);
    }

    // Relax alternate fingers and shift the elbow during steady cruising.
    // Shift and handbrake reaches use the calibrated central grip.
    const targetStyle = cruising >= 5.5 && cruising < 9.5 ? 1 : cruising >= 15.5 && cruising < 20 ? -1 : 0;
    style = still ? 0 : approach(style, rest && elapsed >= shiftEnd + .16 ? targetStyle : 0, dt / (shifting || pulling ? .13 : steady ? .68 : .21));
    pose.knobStyle = Math.sign(style) * ease(Math.abs(style), 0, 1) * pose.reach * (1 - pose.brakeGrip);
    return pose;
  };
}
