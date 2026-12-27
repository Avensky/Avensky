import { Bone, MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { rookDorianRoot } from "../../game/characters/driverFaceRig";
import { aimDriverJoint, aimLimb, alignJointNormal, driverArm, driverHand } from "../../game/characters/garageEmotes";
import type { GarageStation } from "../../game/preview/garageStations";
import { applyBrzWheelCenter, brzWheelScale } from "../cockpit/brzWheelPosition";
import { prepareDriverIgnition } from "./driverIgnition";
import { brzLeverGrip } from "./brzLeverGrip";
import { driverPalmGrip, driverSteeringAngle } from "./driverSteering";

type HandPose = { left: number; forward: number; pull: number; reach: number; brakeGrip: number; knobStyle: number; windowRest: number };
const RELEASE = [.10, .25, .30];
const KNOB_FINGERS = {
  thumb: [0, 0, 0], index: [.76, .25, .08], middle: [.99, -.35, .13],
  ring: [.90, .14, .05], pinky: [.60, .14, .05],
};
const ROOK_KNOB_FINGERS = {
  ...KNOB_FINGERS, index: [.84, .25, .08], middle: [1.19, -.35, .13], ring: [.935, -.16, .05],
};
const SHIFT_DIRECTION = new Vector3(-.20, -.34, .92).normalize();
const SHIFT_NORMAL = new Vector3(.13, -.95, -.32).normalize();
// The driver-side seal slopes from y=.829 at the elbow to .820 at
// the wrist. Stay behind the fixed quarterlight and the mirror mount.
const SILL_WRIST = new Vector3(.803, .874, -.058);
const SILL_DIRECTION = new Vector3(.48, .04, .94).normalize();
const SILL_NORMAL = new Vector3(-.18, -.98, -.12).normalize();
const SILL_ELBOW = new Vector3(0, .883, -.266);
const SILL_FOREARM = new Vector3(.61, .79, -.055).normalize();
const SILL_ARC = new Vector3(.225, .06, .97).normalize();
const ELBOW_HINGE = new Vector3(0, 0, -1);
const FIRST_PASS = Math.PI / 6, SECOND_PASS = Math.PI / 2;

/** At walking speed, slide only the hand between the eye and the controls
 * down the rim. The other hand stays at nine or three. In the vehicle frame
 * positive X points toward the door and negative X toward the center stack. */
export function advanceSwitchGrip(previous: number, look: Vector3 | undefined, speedKph: number, steer: number,
  dt: number, reduced: boolean) {
  const ease = MathUtils.smoothstep;
  const angle = look && look.z > -.12 && look.y < -.24 && Number.isFinite(speedKph)
    ? (look.x > 0 ? .56 : -.88) * ease(Math.abs(look.x), .28, .47) * ease(-look.y, .24, .40)
      * (1 - ease(Math.abs(speedKph), 1.5, 4)) * (1 - ease(Math.abs(steer), .03, .14))
    : 0;
  if (reduced || Math.abs(previous - angle) < .0001) return angle;
  const step = Math.max(0, Math.min(.1, dt)) * 4;
  return MathUtils.clamp(angle, previous - step, previous + step);
}

/** A held hand follows the wheel exactly. Beyond the comfortable first stroke,
 * the rising hand releases and returns along its own side of the rim while the
 * other keeps steering. The second return finishes at full lock. Endpoint
 * tangents match wheel travel, so reversing anywhere retraces without a pop. */
export function driverWheelGrip(steer: number, side: "l" | "r") {
  const wheel = driverSteeringAngle(steer), travel = Math.abs(wheel);
  const rising = (wheel < 0) === (side === "l");
  if (travel <= FIRST_PASS) return { angle: wheel, release: 0 };
  if (!rising && travel <= SECOND_PASS) return { angle: wheel, release: 0 };
  if (rising && travel >= SECOND_PASS)
    return { angle: Math.sign(wheel) * (travel - SECOND_PASS - FIRST_PASS), release: 0 };
  const from = rising ? FIRST_PASS : SECOND_PASS, to = rising ? -FIRST_PASS : 0;
  const end = rising ? SECOND_PASS : Math.abs(driverSteeringAngle(1));
  const span = end - from, t = Math.max(0, Math.min(1, (travel - from) / span));
  // Cubic Hermite: unit angular speed at either actual contact, with an
  // explicit lifted/open return between them instead of a sliding closed grip.
  const blend = t * t * (3 - 2 * t);
  const angle = from + (to - from) * blend + span * t * (1 - t) * (1 - 2 * t);
  return { angle: Math.sign(wheel) * angle, release: Math.sin(Math.PI * t) ** 2 };
}

/** Keep the actual seated skeleton's hands on the authored wheel. Only the
 * arms and the releasing hand's fingers change; the seat, spine, head and legs
 * stay fixed. Every solve starts from the captured seated pose, so turns never
 * accumulate bone rotation or feed camera movement back into the rig. */
export function prepareDriverSteeringPose(root: Object3D, source: Object3D, station: GarageStation) {
  if (station.kind !== "wheel") return;
  const rook = Boolean(rookDorianRoot(root));
  const coupeGrip = rook && station.lowCoupe;
  const knobFingers = rook ? ROOK_KNOB_FINGERS : KNOB_FINGERS;
  const { rotation: gripRotation, clearance, brake } = rook ? brzLeverGrip.rook : brzLeverGrip.vesper;
  const tiltAxis = SHIFT_DIRECTION.clone().applyQuaternion(gripRotation).cross(new Vector3(0, -1, 0)).normalize();
  const scale = source.getWorldScale(new Vector3()).x;
  const arms = (["l", "r"] as const).flatMap(side => {
    const arm = driverArm(root, side), rig = driverHand(root, side);
    if (!arm || !rig) return [];
    return [{ ...arm, rig, side: side === "l" ? 1 : -1,
      handSide: side, fingers: rig.fingers.map(finger => ({ ...finger, rest: finger.joint.quaternion.clone() })),
      rest: [arm.shoulder, arm.elbow, arm.hand].map(joint => joint.quaternion.clone()),
      palmReach: rig.middle.getWorldPosition(new Vector3()).distanceTo(arm.hand.getWorldPosition(new Vector3())) / scale }];
  });
  if (arms.length !== 2) return;
  const ignition = prepareDriverIgnition(root, source, arms[1], arms[1].palmReach);
  const center = new Vector3(...station.rim), up = new Vector3(0, 1, station.tilt).normalize();
  const axis = up.clone().cross(new Vector3(1, 0, 0));
  const turn = new Quaternion(), sourceRotation = new Quaternion();
  const radial = new Vector3(), grip = new Vector3(), direction = new Vector3();
  const wrist = new Vector3(), pole = new Vector3(), normal = new Vector3();
  const lastKnob = new Vector3(), offset = new Vector3();
  const fingerTurn = new Quaternion(), thumbRest = new Quaternion(), thumbTarget = new Vector3();
  const leverOffset = new Vector3(), leverDirection = new Vector3(), leverNormal = new Vector3();
  const upper = new Vector3(), lower = new Vector3(), origin = new Vector3(), goal = new Vector3();
  let lastSteer = NaN, lastReach = 0, lastLift = 0, lastPeek = 0, lastWindow = 0, lastStyle = 0, lastBrakeGrip = 0;
  let lastSingle = false, lastLeft = 0, lastForward = 0, lastPull = 0;
  return {
    update(steer: number, hands?: HandPose, knob?: Vector3, lift = 0, peek = 0, ignitionDelta?: number) {
      const ignitionChanged = ignition.advance(ignitionDelta);
      const reach = knob && hands ? hands.reach : 0, windowRest = hands?.windowRest ?? 0;
      const single = Boolean((hands && knob) || windowRest);
      const knobStyle = reach && hands ? hands.knobStyle : 0, brakeGrip = reach && hands ? hands.brakeGrip : 0;
      const left = hands?.left ?? 0, forward = hands?.forward ?? 0, pull = hands?.pull ?? 0;
      const stroke = pull * (brake.length - 1);
      const stage = Math.min(brake.length - 2, Math.floor(stroke));
      const low = brake[stage], high = brake[stage + 1], blend = stroke - stage;
      const sameLever = left === lastLeft && forward === lastForward && pull === lastPull &&
        knobStyle === lastStyle && brakeGrip === lastBrakeGrip && reach === lastReach &&
        (!reach || knob?.equals(lastKnob));
      if (!ignitionChanged && sameLever && windowRest === lastWindow && steer === lastSteer &&
        single === lastSingle && peek === lastPeek && lift === lastLift) return;
      lastSingle = single; lastLeft = left; lastForward = forward; lastPull = pull;
      lastStyle = knobStyle; lastBrakeGrip = brakeGrip;
      lastWindow = windowRest; lastSteer = steer; lastReach = reach; lastLift = lift; lastPeek = peek;
      applyBrzWheelCenter(center, lift);
      const gripRadius = station.radius * brzWheelScale(lift) + .036;
      if (knob && reach) lastKnob.copy(knob);
      source.updateWorldMatrix(true, false);
      source.getWorldQuaternion(sourceRotation);
      const palm = single ? driverPalmGrip(steer) : undefined;
      for (const { shoulder, elbow, hand, rig, side, handSide, rest, palmReach, fingers } of arms) {
        // Steering alone only needs the left arm while the right holds a lever.
        if (side < 0 && !ignitionChanged && sameLever && reach === 1) continue;
        const key = side < 0 ? ignition.weight : 0;
        if (side < 0) ignition.restore();
        shoulder.quaternion.copy(rest[0]); elbow.quaternion.copy(rest[1]); hand.quaternion.copy(rest[2]);
        fingers.forEach(({ joint, rest }) => joint.quaternion.copy(rest));
        const pose = palm ?? driverWheelGrip(steer, handSide);
        const lowered = side * peek > 0 ? peek * (side < 0 ? 1 - reach : 1) : 0;
        // Rook's knees rise close to the lower rim, especially between pedals.
        // Carry the stroke higher, then roll on the same side of the wheel.
        let angle = pose.angle + lowered;
        if (coupeGrip) {
          // The larger cockpit rim already sits higher. Keep the left
          // hand below the sightline to the analog speedometer.
          const height = lift > 0 ? (side > 0 ? .19 : .32) : (side > 0 ? .67 : .49);
          const travel = lift > 0 ? (side > 0 ? .34 : .48) : (side > 0 ? .48 : .53);
          angle = travel * Math.tanh(angle / travel) - side * height;
        }
        turn.setFromAxisAngle(axis, angle);
        // Shuffling avoids stretching a wide upper sleeve across the
        // measured eye when a fixed grip would cross through 135 degrees.
        radial.set(side, 0, 0).applyQuaternion(turn);
        // Keep the left hand on the rim while the right clears it. Follow
        // the moving knob in vehicle space, even while steering changes.
        const shift = side < 0 ? reach : 0, arc = Math.sin(Math.PI * shift);
        // The grip blend already eases at each endpoint. Uncurl before
        // lifting off the handle and wrap only once the palm settles.
        const transfer = shift * Math.sqrt(4 * brakeGrip * (1 - brakeGrip));
        const clear = Math.min(1, transfer * 3.5) * brakeGrip;
        const lean = side > 0 ? windowRest : 0;
        const sweep = Math.sin(Math.PI * lean);
        const release = Math.max(pose.release * (1 - reach) * (side < 0 && windowRest ? 0 : 1), arc, sweep);
        grip.copy(radial).multiplyScalar(gripRadius).add(center).addScaledVector(axis, .025 * release);
        direction.set(-side * .11, -.04, .99).applyQuaternion(turn).projectOnPlane(radial).normalize();
        normal.copy(radial).negate();
        // Roll around the rim, keeping a constant knuckle stand-off. Push
        // with the palm on the upstroke and hook just under the lip on the
        // downstroke so the wrist stays in line with the lower arm.
        const roll = (palm?.roll ?? 0) * (coupeGrip ? .54 : 1) * (1 - shift) * (1 - lean)
          * (side * pose.angle > 0 ? -.20 : 1);
        if (roll) {
          turn.setFromAxisAngle(offset.crossVectors(radial, axis), roll);
          direction.applyQuaternion(turn);
          normal.applyQuaternion(turn);
          grip.addScaledVector(radial, -.036).addScaledVector(normal, -.036);
        }
        if (shift && knob && hands) {
          grip.lerp(knob, shift);
          // Both levers share one wrist angle. Only entering or leaving a
          // gear adds a small tilt. The elbow carries the whole brake reach.
          const pitch = .10 * forward * (1 - forward * forward) * (1 - brakeGrip);
          turn.setFromAxisAngle(tiltAxis, pitch).multiply(gripRotation);
          leverOffset.set(0, .040, -.016).applyQuaternion(turn);
          leverDirection.copy(SHIFT_DIRECTION).applyQuaternion(turn);
          leverNormal.copy(SHIFT_NORMAL).applyQuaternion(turn);
          thumbTarget.set(.035, .005, -.025).applyQuaternion(turn).add(knob);
          if (brakeGrip) leverOffset.lerp(offset.lerpVectors(low.offset, high.offset, blend), brakeGrip);
          grip.addScaledVector(leverOffset, shift);
          // Lift the folded fingers above the cap before swinging them
          // down beside the narrower lever.
          grip.x -= (.009 + .007 * Math.max(0, -left)) * transfer * (1 - brakeGrip);
          grip.z -= .065 * arc + .077 * transfer * brakeGrip;
          // Clear the higher rim before reaching across to the lever.
          if (coupeGrip) grip.z -= .21 * arc * (1 - shift) ** 4;
          grip.y += (.035 + (coupeGrip ? .035 * brakeGrip : 0)) * arc + .090 * transfer;
          grip.addScaledVector(clearance.offset, clear);
          direction.lerp(leverDirection, shift).normalize();
          normal.lerp(leverNormal, shift).normalize();
        }
        wrist.copy(grip).addScaledVector(direction, -palmReach);
        // Widen the elbow on the wheel, keeping the calibrated lever,
        // window and ignition poses at the ends of their reaches.
        // Draw the left elbow in as the open hand crosses the rim by the door.
        const crossing = steer > 0 ? pose.release : 0;
        const wheelSpread = side > 0 ? .89 - .30 * crossing ** 3 : .81;
        const spread = coupeGrip ? MathUtils.lerp(wheelSpread, .19, Math.max(shift, key, lean)) : .19;
        pole.set(side * spread, -1, .39);
        if (shift) {
          // Lead the reach with the upper arm. Draw the elbow back toward
          // the seat for the brake and let it follow the H laterally.
          // Keep Rook's cuff beside the raised knee without shifting the grip.
          const brakeElbow = coupeGrip ? -.36 : .12;
          pole.x += shift * ((.10 * left + .08 * knobStyle) * (1 - brakeGrip) + brakeElbow * brakeGrip);
          pole.z += shift * (.08 * forward * (1 - brakeGrip) - .20 * brakeGrip);
        }
        if (key) ignition.reach(wrist, direction, normal, sourceRotation);
        source.localToWorld(wrist);
        pole.applyQuaternion(sourceRotation);
        aimLimb(shoulder, elbow, hand, wrist, pole, shoulder instanceof Bone ? ELBOW_HINGE : undefined);
        if (lean) {
          // Lift the elbow inside the cabin before moving it outward. A
          // straight interpolation cuts through the door on the longer rig.
          source.worldToLocal(shoulder.getWorldPosition(origin));
          source.worldToLocal(elbow.getWorldPosition(upper)).sub(origin);
          source.worldToLocal(hand.getWorldPosition(lower)).sub(origin).sub(upper);
          const arm = upper.length(), forearm = lower.length();
          goal.copy(SILL_ELBOW).sub(origin);
          // A longer upper arm puts the elbow farther aft. Preserve both
          // bone lengths by solving the elbow's reach and wrist's depth.
          goal.z -= (arm - .245) * .85;
          goal.x = Math.sqrt(Math.max(0, arm * arm - goal.y ** 2 - goal.z ** 2));
          wrist.copy(origin).add(goal);
          upper.normalize().lerp(SILL_ARC, MathUtils.smoothstep(lean, 0, .45))
            .lerp(goal.normalize(), MathUtils.smoothstep(lean, .39, 1)).setLength(arm);

          goal.copy(SILL_WRIST).sub(wrist);
          goal.z = Math.sqrt(Math.max(0, forearm * forearm - goal.x ** 2 - goal.y ** 2));
          lower.normalize().lerp(SILL_FOREARM, MathUtils.smoothstep(lean, .08, .51))
            .lerp(goal.normalize(), MathUtils.smoothstep(lean, .43, .96)).setLength(forearm);
          wrist.copy(origin).add(upper).add(lower);
          direction.lerp(SILL_DIRECTION, lean).normalize();
          grip.copy(wrist).addScaledVector(direction, palmReach);
          normal.lerp(SILL_NORMAL, lean).normalize();
          source.localToWorld(wrist);
          pole.copy(upper).applyQuaternion(sourceRotation);
          aimLimb(shoulder, elbow, hand, wrist, pole, shoulder instanceof Bone ? ELBOW_HINGE : undefined);
        }
        // At maximum extension the IK solver clamps the wrist. Keep the
        // requested palm orientation even if the wrist falls short.
        if (shift === 1 || key) direction.applyQuaternion(sourceRotation);
        else {
          source.localToWorld(grip);
          direction.copy(grip).sub(hand.getWorldPosition(wrist)).normalize();
        }
        normal.applyQuaternion(sourceRotation);
        aimDriverJoint(hand, rig.middle, direction);
        alignJointNormal(hand, direction, rig.palm, normal);
        for (const { joint, axis, name, segment } of fingers) {
          // The wheel grip closes tightly. Open the first two phalanges
          // for the larger knob, relaxing individual fingers on each hold.
          const relax = name === "index" ? Math.max(0, knobStyle)
            : name === "pinky" || name === "ring" ? Math.max(0, -knobStyle) : 0;
          const bend = name === "thumb" ? .10 : RELEASE[segment];
          const knobCurl = knobFingers[name][segment] + relax * .23;
          const leverCurl = segment ? MathUtils.lerp(low[name].curl[segment - 1], high[name].curl[segment - 1], blend) : 0;
          const open = shift * MathUtils.lerp(knobCurl, leverCurl, brakeGrip)
            + transfer * bend * .6 + clear * clearance[name].curl[segment];
          if (clear && !segment) joint.quaternion.multiply(turn.identity().slerp(clearance[name].base, clear * (1 - key)));
          const curl = Math.max(release, 1.9 * lean, 1.5 * Math.abs(roll)) * bend + open;
          joint.rotateOnAxis(axis, -(key ? MathUtils.lerp(curl, ignition.curl(name, segment), key) : curl));
          if (shift && brakeGrip && !segment) {
            fingerTurn.slerpQuaternions(low[name].base, high[name].base, blend);
            joint.quaternion.multiply(turn.identity().slerp(fingerTurn, shift * brakeGrip * (1 - key)));
          }
        }
        // Oppose the fingers on the driver's side of the cap. Release the
        // thumb first so it cannot hook the knob on the way to the brake.
        const hold = MathUtils.smoothstep(shift * (1 - brakeGrip), .84, 1) * (1 - key);
        if (hold && rig.thumb) {
          const [base, , tip] = rig.thumb;
          thumbRest.copy(base.quaternion);
          source.localToWorld(thumbTarget);
          aimDriverJoint(base, tip, thumbTarget.sub(base.getWorldPosition(origin)));
          base.quaternion.slerp(thumbRest, 1 - hold);
        }
        if (key) ignition.contact(rig);
      }
      root.updateWorldMatrix(true, true);
      return true;
    },
    dispose() {
      ignition.restore();
      for (const { shoulder, elbow, hand, rest, fingers } of arms) {
        shoulder.quaternion.copy(rest[0]); elbow.quaternion.copy(rest[1]); hand.quaternion.copy(rest[2]);
        fingers.forEach(({ joint, rest }) => joint.quaternion.copy(rest));
      }
      root.updateWorldMatrix(true, true);
    },
  };
}
