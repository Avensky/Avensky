import { Quaternion, Vector3, type Object3D } from "three";
import { aimDriverJoint, aimLimb, driverArm, driverHand } from "../../game/characters/garageEmotes";
import { cockpitWardrobe } from "../../game/characters/cockpitWardrobe";
import { busDriverSpot, type BusSpot } from "./busLayout";

/** Pose the leased local rig once per seat change. Transforming the cabin then
 * carries feet, hands and their contacts together without a second integrator. */
export function prepareBusHero(root: Object3D, spot: BusSpot) {
  const seat = root.parent, pelvis = root.getObjectByName("pelvis");
  if (!seat || !pelvis) return;
  const original = root.position.clone(), visible = root.visible;
  const saved = new Map<Object3D, Quaternion>();
  const save = (joint: Object3D) => saved.set(joint, joint.quaternion.clone());
  const local = (joint: Object3D) => seat.worldToLocal(joint.getWorldPosition(new Vector3()));
  const rotation = seat.getWorldQuaternion(new Quaternion());
  const limbs = (["l", "r"] as const).map(side => {
    const arm = driverArm(root, side), hand = driverHand(root, side);
    const thigh = root.getObjectByName("thigh_" + side), calf = root.getObjectByName("calf_" + side);
    const foot = root.getObjectByName("foot_" + side);
    if (!arm || !hand || !thigh || !calf || !foot) return;
    const toe = foot.children.find(child => /ball|toe/i.test(child.name));
    const start = local(foot);
    const toeDirection = toe && local(toe).sub(start);
    const sign = Math.sign(local(arm.shoulder).x - local(pelvis).x);
    return { arm, hand, thigh, calf, foot, toe, toeDirection, ankle: start.y, sign };
  });
  if (!limbs[0] || !limbs[1]) return;
  const seated = !spot.standing, driving = spot === busDriverSpot;
  if (seated) root.position.add(new Vector3(0, .10, driving ? .014 : -.015).sub(local(pelvis)));
  for (const { arm, hand, thigh, calf, foot, toe, toeDirection, ankle, sign } of [limbs[0], limbs[1]]) {
    [arm.shoulder, arm.elbow, arm.hand, thigh, calf, foot].forEach(save);
    const target = new Vector3(.11 * sign, spot.floor - spot.position[1] + ankle, seated ? .423 : -.04 + .055 * sign);
    aimLimb(thigh, calf, foot, seat.localToWorld(target), new Vector3(.03 * sign, 0, 1).applyQuaternion(rotation));
    if (toe && toeDirection) aimDriverJoint(foot, toe, toeDirection.applyQuaternion(rotation));
    const strap = spot.standing && sign < 0;
    const holding = driving || strap;
    const direction = strap ? new Vector3(-.2, .75, .65) : driving ? new Vector3(0, .25, 1) :
      seated ? new Vector3(-.32 * sign, -.1, 1) : new Vector3(0, -1, .12);
    direction.normalize().applyQuaternion(rotation);
    const grip = hand.middle.getWorldPosition(new Vector3()).distanceTo(arm.hand.getWorldPosition(new Vector3())) * .72;
    const palm = seat.localToWorld(new Vector3(...(sign > 0 ? spot.left : spot.right)));
    aimLimb(arm.shoulder, arm.elbow, arm.hand, palm.addScaledVector(direction, -grip),
      (strap ? new Vector3(.65, -.90, .3) : new Vector3(.48 * sign, -.9, -.55)).applyQuaternion(rotation));
    aimDriverJoint(arm.hand, hand.middle, direction);
    for (const finger of hand.fingers) {
      save(finger.joint);
      finger.joint.rotateOnAxis(finger.axis, !holding ? .11 : finger.name === "thumb" ? .32 : finger.segment === 0 ? .54 : .79);
    }
  }
  const cloth = seated ? cockpitWardrobe(root) : undefined;
  cloth?.sample(seat, new Vector3(0, .50, .09), .225, .91);
  root.visible = true;
  return { stop() {
    cloth?.stop();
    root.position.copy(original);
    root.visible = visible;
    for (const [joint, rotation] of saved) joint.quaternion.copy(rotation);
  } };
}
