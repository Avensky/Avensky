import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from "three";
import { aimLimb, type driverArm, type driverHand } from "../../game/characters/garageEmotes";
import { BRZ_IGNITION, BRZ_IGNITION_FACE, BRZ_IGNITION_NORMAL, readIgnitionGesture } from "../cockpit/brzIgnition";

type Arm = NonNullable<ReturnType<typeof driverArm>>;
type Hand = NonNullable<ReturnType<typeof driverHand>>;
type Finger = Hand["fingers"][number];

const approach = new Vector3(-.44, -.30, .84).normalize();
const openIndex = [.28, .46, .65];
const palm = new Vector3(.50, -1, -.09).projectOnPlane(approach).normalize();

// One solver per local driver. Input owns the detents and the engine. The arm
// only follows contact with the switch and returns to the current driving grip.
export function prepareDriverIgnition(root: Object3D, source: Object3D, arm: Arm, palmReach: number) {
  const scale = source.getWorldScale(new Vector3()).x;
  const collar = root.getObjectByName("clavicle_r");
  const collarRest = collar?.quaternion.clone();
  const joint = (bone: Object3D) => source.worldToLocal(bone.getWorldPosition(new Vector3()));
  const shoulder = joint(arm.shoulder), elbow = joint(arm.elbow);
  const length = shoulder.distanceTo(elbow) + elbow.distanceTo(joint(arm.hand));
  const collarAxis = collar ? shoulder.clone().sub(joint(collar)) : new Vector3();
  const span = collarAxis.length();
  collarAxis.normalize();
  const center = new Vector3(), roll = new Vector3(), goal = new Vector3(), axis = new Vector3();
  const pole = new Vector3(), rotation = new Quaternion();
  const wristTarget = new Vector3(), fingerAim = new Vector3(), fingerRoll = new Vector3();
  const basis = new Matrix4(), toHand = new Quaternion(), cross = new Vector3();
  function handFrame(forward: Vector3, down: Vector3, q: Quaternion) {
    cross.crossVectors(down, forward).normalize();
    q.setFromRotationMatrix(basis.makeBasis(cross, fingerRoll.crossVectors(forward, cross), forward));
  }
  const first = new Quaternion(), second = new Quaternion();
  let elapsed = 0, weight = 0, detent = 0, push = false;

  function restore() {
    if (collar && collarRest) collar.quaternion.copy(collarRest);
  }

  return {
    get weight() { return weight; },
    restore,
    advance(delta?: number) {
      const gesture = readIgnitionGesture();
      const previous = weight, lastTurn = detent, lastPush = push;
      if (delta == null || !Number.isFinite(delta)) elapsed = 0;
      else {
        const dt = MathUtils.clamp(delta, 0, .1);
        if (gesture.held) {
          if (!elapsed) detent = gesture.phase;
          push = gesture.push;
        }
        const phase = gesture.held ? gesture.phase : Math.min(2, detent);
        detent += MathUtils.clamp(phase - detent, -dt * 8, dt * 8);
        elapsed = MathUtils.clamp(elapsed + (gesture.held ? dt / .25 : -dt / .32), 0, 1);
      }
      weight = MathUtils.smoothstep(elapsed, 0, 1);
      return weight !== previous || (weight > 0 && (lastTurn !== detent || lastPush !== push));
    },
    // All coordinates here are in the vehicle frame. Lift above the shifter
    // before extending. The short rig rolls its collarbone forward just enough
    // to keep the elbow bent without stretching bones or moving the camera.
    reach(wrist: Vector3, direction: Vector3, normal: Vector3, parentRotation: Quaternion) {
      center.copy(push ? BRZ_IGNITION_FACE : BRZ_IGNITION);
      roll.copy(palm).applyAxisAngle(approach, push ? 0 : (detent - 1.5) * Math.PI / 4);
      goal.copy(center).addScaledVector(approach, -palmReach - (push ? .065 : .020 + detent * .002));
      wristTarget.copy(goal);
      wrist.lerp(goal, weight);
      wrist.y += Math.sin(weight * Math.PI) * .049;
      fingerAim.copy(approach).addScaledVector(roll, push ? 0 : -.44).normalize();
      direction.lerp(fingerAim, weight).normalize();
      normal.lerp(roll, weight).normalize();
      // Keep the finger targets relative to the hand during approach. A
      // fingertip reaching directly for the dashboard would straighten its
      // last joint and then snap shut the instant it came within range.
      handFrame(fingerAim, roll, rotation);
      handFrame(direction, normal, toHand);
      toHand.multiply(rotation.invert()).premultiply(parentRotation);
      if (collar && span) {
        const offset = goal.sub(shoulder).addScaledVector(collarAxis, span);
        const distance = offset.length();
        const limit = (distance * distance + span * span - (length - .007) ** 2) / (2 * distance * span);
        const angle = collarAxis.angleTo(offset) - Math.acos(MathUtils.clamp(limit, -1, 1));
        if (angle > 0) {
          axis.crossVectors(collarAxis, offset).normalize().applyQuaternion(parentRotation)
            .applyQuaternion(collar.getWorldQuaternion(rotation).invert());
          collar.rotateOnAxis(axis, weight * angle);
        }
      }
    },
    curl(name: Finger["name"], segment: number) {
      if (push && name === "index") return openIndex[segment];
      if (name === "thumb") return .1;
      if (name === "middle" && !push) return segment === 0 ? -.86 : -.38;
      return segment === 0 ? -.23 : -.14;
    },
    // Keep the index and thumb on opposite sides of the turning key. A
    // push-button only gets the extended index, with no wrist rotation.
    contact(rig: Hand) {
      const grasp = MathUtils.smoothstep(weight, .10, 1);
      if (!grasp) return;
      rig.hand.getWorldPosition(axis);
      const place = (chain: Hand["index"], thumb: boolean) => {
        if (!chain) return;
        const [a, b, c] = chain;
        first.copy(a.quaternion); second.copy(b.quaternion);
        goal.copy(center).addScaledVector(BRZ_IGNITION_NORMAL, push ? .011 : thumb ? .010 : .011 - detent * .0036)
          .addScaledVector(roll, push ? 0 : thumb ? .013 : -.013)
          .sub(wristTarget).multiplyScalar(scale).applyQuaternion(toHand).add(axis);
        pole.copy(roll).multiplyScalar(thumb ? 1 : -1).applyQuaternion(toHand);
        aimLimb(a, b, c, goal, pole);
        a.quaternion.slerp(first, 1 - grasp);
        b.quaternion.slerp(second, 1 - grasp);
      };
      place(rig.index, false);
      if (!push) place(rig.thumb, true);
    },
  };
}
