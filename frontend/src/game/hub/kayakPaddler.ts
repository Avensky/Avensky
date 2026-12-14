import { Group, Object3D, Quaternion, Vector3 } from "three";
import { aimDriverJoint, aimLimb, driverArm, driverHand } from "../characters/garageEmotes";
import { prepareKayakWardrobe } from "./kayakWardrobe";

/** One double-bladed cycle in [0, 1); signed effort and steering in [-1, 1]. */
export type PaddleStroke = readonly [phase: number, effort: number, steering: number];

export type KayakRole = "solo" | "stern" | "bow";
const xAxis = new Vector3(1, 0, 0), yAxis = new Vector3(0, 1, 0);

/** Positive Z is the bow. Phase zero begins the port catch. The last 28% of
 * either half-cycle is the blade's airborne recovery. */
export function sampleKayakStroke([phase, effort, steer]: PaddleStroke, role: KayakRole, center: Vector3, shaft: Vector3) {
  const cycle = ((phase % 1) + 1) % 1 * 2;
  const side = cycle < 1 ? 1 : -1, u = cycle % 1;
  const active = Math.min(1, Math.abs(effort));
  const dip = u < .72 ? Math.sin(Math.PI * u / .72) : 0;
  const reach = side * Math.cos(Math.PI * u) * effort;
  const sweep = (role === "bow" ? .06 : role === "stern" ? .23 : .16) * steer * active;
  center.set(side * dip * (.055 * active + side * sweep * .34),
    .26 + active * (.12 - .055 * dip), .235 + (role === "bow" ? .045 : .025) * active);
  shaft.set(1, -side * dip * active * .95, reach * (role === "bow" ? .48 : .60) + sweep * dip).normalize();
  return reach * (role === "stern" ? .30 : .24) + sweep * dip * .18;
}

/** Seat and paddle are siblings. Targets use seat-local metres, independent
 * of character rig scale, hull roll, and world position. */
export function prepareKayakPaddler(root: Object3D, paddle: Group) {
  const seat = root.parent, hips = root.getObjectByName("pelvis");
  const torso = root.getObjectByName("spine_02");
  if (!seat || paddle.parent !== seat || !hips || !torso) return;
  const center = new Vector3(), shaft = new Vector3(), pole = new Vector3(), target = new Vector3();
  const seatRotation = new Quaternion(), twist = new Quaternion(), basis = new Quaternion();
  const original = root.position.clone(), originalVisibility = root.visible;
  const paddlePosition = paddle.position.clone(), paddleRotation = paddle.quaternion.clone(), paddleVisible = paddle.visible;
  const arms = (["l","r"] as const).flatMap(side => {
    const arm = driverArm(root, side);
    if (!arm) return [];
    const hand = driverHand(root, side);
    const sign = Math.sign(seat.worldToLocal(arm.shoulder.getWorldPosition(new Vector3())).x -
      seat.worldToLocal(hips.getWorldPosition(new Vector3())).x) || (side === "l" ? 1 : -1);
    const gripLength = hand ? hand.middle.getWorldPosition(new Vector3()).distanceTo(arm.hand.getWorldPosition(new Vector3())) * .72 : 0;
    const reach = arm.shoulder.getWorldPosition(target).distanceTo(arm.elbow.getWorldPosition(pole))
      + arm.elbow.getWorldPosition(target).distanceTo(arm.hand.getWorldPosition(pole));
    return [{ ...arm, handRig: hand, sign, gripLength, reach }];
  });
  if (arms.length !== 2) return;
  const legs = (["l","r"] as const).flatMap(side => {
    const thigh = root.getObjectByName("thigh_"+side), calf = root.getObjectByName("calf_"+side), foot = root.getObjectByName("foot_"+side);
    return thigh && calf && foot ? [{ thigh, calf, foot }] : [];
  });
  const saved = new Map<Object3D, Quaternion>();
  for (const joint of [torso, ...arms.flatMap(a => [a.shoulder, a.elbow, a.hand, ...(a.handRig?.fingers.map(f => f.joint) ?? [])]),
    ...legs.flatMap(l => [l.thigh, l.calf, l.foot])]) saved.set(joint, joint.quaternion.clone());
  const pan = seat.worldToLocal(hips.getWorldPosition(new Vector3()));
  root.position.add(target.set(0, .09, 0).sub(pan));
  seat.getWorldQuaternion(seatRotation);
  for (const { thigh, calf, foot } of legs) {
    const at = seat.worldToLocal(thigh.getWorldPosition(new Vector3()));
    const legLength = thigh.getWorldPosition(target).distanceTo(calf.getWorldPosition(pole))
      + calf.getWorldPosition(target).distanceTo(foot.getWorldPosition(pole));
    aimLimb(thigh, calf, foot, seat.localToWorld(target.set(Math.sign(at.x) * .095, .048, legLength * .82)),
      pole.set(Math.sign(at.x) * .12, 1, 0).applyQuaternion(seatRotation));
    const toe = foot.children.find(c => /ball|toe/i.test(c.name));
    if (toe) aimDriverJoint(foot, toe, target.set(0,.63,.77).applyQuaternion(seatRotation));
  }
  for (const arm of arms) for (const finger of arm.handRig?.fingers ?? [])
    finger.joint.rotateOnAxis(finger.axis, finger.name === "thumb" ? .28 : finger.segment === 0 ? .40 : .68);
  const cloth = prepareKayakWardrobe(root, seat);
  const neutralTorso = torso.quaternion.clone(), fingerDirection = new Vector3(), localRotation = new Quaternion();
  const gripDirection = new Vector3();
  const update = (stroke: PaddleStroke, role: KayakRole) => {
    const yaw = sampleKayakStroke(stroke, role, center, shaft);
    seat.getWorldQuaternion(seatRotation);
    torso.parent!.getWorldQuaternion(basis).invert();
    const twistAxis = pole.copy(yAxis).applyQuaternion(seatRotation).applyQuaternion(basis);
    torso.quaternion.copy(twist.setFromAxisAngle(twistAxis, yaw)).multiply(neutralTorso);
    // Keep both grips within the measured arm spans on smaller rigs. Slide the
    // entire shaft by the reach deficit before solving either arm so the hands
    // stay on one rigid paddle through a long catch and a wide steering sweep.
    for (let pass = 0; pass < 2; pass++) for (const arm of arms) {
      gripDirection.set(-arm.sign * .20, .08, 1).normalize();
      target.copy(center).addScaledVector(shaft, arm.sign * .235).addScaledVector(gripDirection, -arm.gripLength);
      const correction = seat.worldToLocal(arm.shoulder.getWorldPosition(pole)).sub(target);
      const distance = correction.length();
      if (distance > arm.reach - .002) center.addScaledVector(correction, (distance - arm.reach + .002) / distance);
    }
    paddle.position.copy(center);
    paddle.quaternion.setFromUnitVectors(xAxis, shaft).multiply(localRotation.setFromAxisAngle(xAxis, .28 + .99 * Math.abs(stroke[1])));
    paddle.visible = true;
    for (const arm of arms) {
      // The palm lies just ahead of the wrist. Offset the wrist so its actual
      // grip meets the shaft even when the source rig has longer fingers.
      gripDirection.set(-arm.sign * .20, .08, 1).normalize();
      target.copy(center).addScaledVector(shaft, arm.sign * .235).addScaledVector(gripDirection, -arm.gripLength);
      aimLimb(arm.shoulder, arm.elbow, arm.hand, seat.localToWorld(target),
        pole.set(arm.sign, -.70, -.34).applyQuaternion(seatRotation));
      if (arm.handRig) aimDriverJoint(arm.hand, arm.handRig.middle,
        fingerDirection.copy(gripDirection).applyQuaternion(seatRotation));
    }
    cloth.update();
  };
  return { update, stop() {
    cloth.stop();
    root.position.copy(original); root.visible = originalVisibility;
    paddle.position.copy(paddlePosition); paddle.quaternion.copy(paddleRotation); paddle.visible = paddleVisible;
    for (const [joint, rotation] of saved) joint.quaternion.copy(rotation);
  } };
}
