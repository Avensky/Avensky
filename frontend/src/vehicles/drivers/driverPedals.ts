import { MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { rookDorianRoot } from "../../game/characters/driverFaceRig";
import { aimLimb } from "../../game/characters/garageEmotes";
import { createGaragePedalRig, restingPedalContact } from "../../game/preview/garagePedalRig";
import { readBrzPedalSource } from "../cockpit/brzPedalSource";
import { GARAGE_STATIONS } from "../../game/preview/garageStations";
import type { createDriverShift } from "./driverShift";

const axle = new Vector3(1, 0, 0);
const vertical = new Vector3(0, 1, 0);
// The fixed left tread stays on Mesh124_black1_0, farther forward than the
// movable clutch. Contacts are measured in the vehicle frame.
const footrest = new Vector3(.577, .248, .803);
// Offset from the ball to the leading sole of the seated shoe. Pressing
// through the ball itself leaves the toes sticking through the tread.
const shoeToe = new Vector3(0, -.038, .077);
const standardFit = {
  l: shoeToe, r: shoeToe, rest: -.37, pedal: -.29, gas: -.19, press: .10, brake: .10, roll: .08,
};
// Dorian's ball joints are nearer the shoe tips and offset sideways by
// different amounts. Use the seated soles, including their heel clearance.
const rookFit = {
  l: new Vector3(-.036, -.006, .0357), r: new Vector3(.022, -.006, .0347),
  // Let the heel rise under braking so the shin clears the seat bolster.
  rest: -.205, pedal: -.18, gas: -.06, press: .035, brake: .125, roll: -.02,
};
type Pose = ReturnType<ReturnType<typeof createDriverShift>>;

/** The actor and car can arrive in either order. Keep shoe targets in the
 * seated frame and borrow the local car's tread plates while driving. */
export function prepareDriverPedals(root: Object3D, frame: Object3D, player: string) {
  const station = GARAGE_STATIONS.brz;
  if (station.kind !== "wheel" || !station.drivingSet) return;
  const car = frame.getWorldQuaternion(new Quaternion()), inverse = car.clone().invert();
  const fit = rookDorianRoot(root) ? rookFit : standardFit;

  const legs = (["l", "r"] as const).flatMap(side => {
    const hip = root.getObjectByName("thigh_" + side), knee = root.getObjectByName("calf_" + side);
    const foot = root.getObjectByName("foot_" + side), ball = root.getObjectByName("ball_" + side);
    if (!hip || !knee || !foot || !ball) return [];
    const orientation = foot.getWorldQuaternion(new Quaternion()).premultiply(inverse);
    const contact = frame.worldToLocal(ball.getWorldPosition(new Vector3()))
      .sub(frame.worldToLocal(foot.getWorldPosition(new Vector3())))
      .add(fit[side]);
    return [{ hip, knee, foot, contact, orientation, left: side === "l",
      rest: [hip, knee, foot].map(joint => joint.quaternion.clone()) }];
  });
  if (legs.length !== 2) return;
  const layout = station.drivingSet, origin = new Vector3(...station.pedals);
  let pedals: ReturnType<typeof createGaragePedalRig> | undefined;
  let source: ReturnType<typeof readBrzPedalSource>;
  const ankle = new Vector3(), offset = new Vector3(), pole = new Vector3();
  const pitch = new Quaternion(), orientation = new Quaternion();
  let lastGas = -1, lastBrake = -1, lastClutch = -1, lastReach = -1, lastFoot = -1;
  const restore = ({ hip, knee, foot, rest }: typeof legs[number]) => {
    hip.quaternion.copy(rest[0]); knee.quaternion.copy(rest[1]); foot.quaternion.copy(rest[2]);
  };
  function plantFoot(leg: typeof legs[number], angle: number, transfer = 0) {
    pitch.setFromAxisAngle(axle, angle);
    // Pivot Rook's heel inboard around the planted toe to clear the side
    // trim, then straighten the shoe as it crosses to the clutch.
    const tuck = leg.left && fit === rookFit ? 1 - MathUtils.smoothstep(transfer, .23, .55) : 0;
    if (tuck) pitch.premultiply(orientation.setFromAxisAngle(vertical, .105 * tuck));
    ankle.sub(offset.copy(leg.contact).applyQuaternion(pitch));
    frame.localToWorld(ankle);
    // Keep the left knee out as the heel turns in, then clear the lower
    // rim on the clutch. The right knee stays closer in over the accelerator
    // to avoid the centre console.
    const spread = fit === rookFit
      ? (leg.left ? .1 + .02 * tuck + .12 * MathUtils.smoothstep(transfer, .68, 1) : .23 + .15 * transfer * transfer)
      : .1;
    pole.set(leg.left ? spread : -spread, .86, .23).applyQuaternion(car);
    aimLimb(leg.hip, leg.knee, leg.foot, ankle, pole);
    orientation.copy(leg.orientation).premultiply(pitch).premultiply(car);
    leg.foot.quaternion.copy(leg.knee.getWorldQuaternion(pitch).invert().multiply(orientation));
  }
  // The exterior and recovery cameras show the underbody. Keep the soles in
  // the calibrated footwell even before the car or its telemetry has arrived.
  const gasRest = restingPedalContact(origin, layout.throttle);
  const parked = legs.map(leg => {
    ankle.copy(leg.left ? footrest : gasRest);
    plantFoot(leg, leg.left ? fit.rest : fit.gas);
    return { ...leg, rest: [leg.hip, leg.knee, leg.foot].map(joint => joint.quaternion.clone()) };
  });
  let engaged = false;
  const release = () => {
    if (source?.release === release) source.release = undefined;
    if (engaged) parked.forEach(restore);
    pedals?.dispose();
    pedals = source = undefined;
    engaged = false;
  };
  return {
    update(pose: Pose, active: boolean) {
      // A camera change or stale telemetry pauses animation while the same
      // driver still owns the car. Show the stock mesh and retain the rig.
      if (!active) {
        if (engaged) {
          parked.forEach(restore);
          pedals?.setActive(false);
          engaged = false;
        }
        return;
      }
      const current = readBrzPedalSource(player);
      if (!pedals || current !== source) {
        release();
        source = current;
        if (source) { source.release?.(); source.release = release; }
        pedals = createGaragePedalRig(frame, origin, layout, source?.model);
      }
      const leftChanged = !engaged || lastReach !== pose.clutchReach || lastClutch !== pose.clutch;
      const rightChanged = !engaged || lastGas !== pose.throttle || lastBrake !== pose.brake || lastFoot !== pose.brakeFoot;
      if (!engaged) { pedals.setActive(true); engaged = true; }
      if (!leftChanged && !rightChanged) return;
      lastReach = pose.clutchReach;
      lastGas = pose.throttle; lastBrake = pose.brake; lastFoot = pose.brakeFoot; lastClutch = pose.clutch;
      frame.getWorldQuaternion(car);
      for (const leg of legs) {
        const { left } = leg;
        if (!(left ? leftChanged : rightChanged)) continue;
        restore(leg);
        if (left) {
          const pedal = pedals.clutch(pose.clutch);
          const reach = pose.clutchReach;
          const arc = Math.sin(Math.PI * reach);
          ankle.copy(footrest).lerp(pedal, reach);
          // Withdraw the toe first so it clears the edge of the clutch
          // before moving across. Return along the same lifted path.
          ankle.x = MathUtils.lerp(footrest.x, pedal.x, MathUtils.smoothstep(reach, .32, 1));
          ankle.y += .024 * arc;
          ankle.z -= .093 * arc;
        } else {
          ankle.copy(pedals.throttle(pose.throttle)).lerp(pedals.brake(pose.brake), pose.brakeFoot);
          ankle.z -= .035 * Math.sin(Math.PI * pose.brakeFoot);
        }
        // Keep the heel just above the carpet on the rest. Unroll the
        // ankle as the leg extends, with the toe pinned to the moving pad.
        plantFoot(leg, left
          ? MathUtils.lerp(fit.rest, fit.pedal, pose.clutchReach) + fit.press * pose.clutch
          : MathUtils.lerp(fit.gas, fit.pedal, pose.brakeFoot) + fit.roll * pose.throttle + fit.brake * pose.brake,
          left ? pose.clutchReach : pose.brakeFoot);
      }
    },
    dispose: release,
  };
}
