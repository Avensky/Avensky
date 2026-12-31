import { setback } from "../../worldBuilder/props/parkBench";
import { Quaternion, Vector3, type Object3D } from "three";
import { aimDriverJoint, aimLimb, alignJointNormal, driverArm, driverHand } from "../../game/characters/garageEmotes";
import { cockpitWardrobe } from "../../game/characters/cockpitWardrobe";
import { busDriverSpot, busSpot, standingSpots, type BusSpot } from "./busLayout";
import { advanceBusMotion, benchStride, busStride } from "./busMotion";

function passengerIndex(spot: BusSpot) {
  return standingSpots.findIndex((_, i) => busSpot(i, spot.standing) === spot);
}

// A fixed bench uses the rider solver with an unobstructed path forward.
// The parent stays at the replicated standing point for the entire motion.
export function prepareBenchHero(root: Object3D, height: number) {
  const cushion: BusSpot = { standing: false, floor: 0, position: [0,height,-setback],
    left: [.115,.195,.265], right: [-.115,.195,.265], eye: [0,height+.79,-setback+.095] };
  const standing: BusSpot = { ...cushion, standing: true, position: [0,0,0], eye: [0,1.58,.095] };
  const rig = prepareRider(root, standing, cushion);
  if (!rig) return;
  let progress = 1;
  return {
    update(sitting: boolean, delta: number, reducedMotion = false) {
      progress = advanceBusMotion(progress, !sitting, delta * 1.5, reducedMotion);
      return rig.update(standing, delta, reducedMotion, progress);
    },
    stop: rig.stop,
  };
}

export function prepareBusHero(root: Object3D, initial: BusSpot) {
  return prepareRider(root, initial);
}

/** Keep the same leased skeleton throughout the ride. Its parent is the
 * current network destination, so all intermediate offsets are relative to
 * that spot. The moving hull carries the settled pose without further IK. */
function prepareRider(root: Object3D, initial: BusSpot, bench?: BusSpot) {
  const seat = root.parent, pelvis = root.getObjectByName("pelvis");
  if (!seat || !pelvis) return;
  const original = root.position.clone(), visible = root.visible;
  const saved = new Map<Object3D, Quaternion>();
  const save = (joint: Object3D) => saved.set(joint, joint.quaternion.clone());
  const local = (joint: Object3D) => seat.worldToLocal(joint.getWorldPosition(new Vector3()));
  const hips = local(pelvis);
  const spine = root.getObjectByName("spine_02"), neck = root.getObjectByName("neck_01");
  if (spine) save(spine);
  if (neck) save(neck);
  const limbs = (["l", "r"] as const).map(side => {
    const arm = driverArm(root, side), hand = driverHand(root, side);
    const thigh = root.getObjectByName("thigh_" + side), calf = root.getObjectByName("calf_" + side);
    const foot = root.getObjectByName("foot_" + side);
    if (!arm || !hand || !thigh || !calf || !foot) return;
    const toe = foot.children.find(child => /ball|toe/i.test(child.name));
    const start = local(foot);
    const toeDirection = toe && local(toe).sub(start);
    const sign = Math.sign(local(arm.shoulder).x - hips.x);
    [arm.shoulder, arm.elbow, arm.hand, thigh, calf, foot].forEach(save);
    for (const finger of hand.fingers) save(finger.joint);
    const grip = local(hand.middle).distanceTo(local(arm.hand)) * .72;
    return { arm, hand, thigh, calf, foot, toe, toeDirection, ankle: start.y, sign, grip };
  });
  if (!limbs[0] || !limbs[1]) return;
  const rig = [limbs[0], limbs[1]];
  let spot = initial, slot = passengerIndex(spot), progress = Number(spot.standing);
  let cloth: ReturnType<typeof cockpitWardrobe> | undefined;
  const restore = () => {
    root.position.copy(original);
    for (const [joint, rotation] of saved) joint.quaternion.copy(rotation);
  };
  const pose = () => {
    restore();
    const rotation = seat.getWorldQuaternion(new Quaternion());
    const scale = seat.getWorldScale(new Vector3()).x;
    const driving = spot === busDriverSpot;
    const cushion = bench ?? (slot < 0 ? spot : busSpot(slot, false));
    const standing = slot < 0 ? spot : busSpot(slot, true);
    const path = bench ? benchStride(bench, progress) : slot < 0 ? undefined : busStride(cushion, standing, progress);
    const rise = path?.rise ?? 0, reach = path?.reach ?? 0;
    const offset = new Vector3();
    if (path) offset.set(path.x - spot.position[0],
      cushion.position[1] + (standing.position[1] - cushion.position[1]) * rise - path.dip - spot.position[1],
      path.z - spot.position[2]);
    root.position.add(offset).addScaledVector(new Vector3(0, .10, driving ? .014 : -.015).sub(hips), 1 - rise);
    // Lean over the planted boots, counter-rotating the neck to keep looking ahead.
    if (path && (path.lean || path.turn)) {
      for (const joint of [spine, neck]) {
        if (!joint?.parent) continue;
        const relative = joint.parent.getWorldQuaternion(new Quaternion()).invert().multiply(rotation);
        const axis = new Vector3(path.lean, path.turn, 0).applyQuaternion(relative);
        const radians = axis.length() * (joint === spine ? 1 : -.8);
        joint.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(), radians));
      }
    }
    for (const { arm, hand, thigh, calf, foot, toe, toeDirection, ankle, sign, grip } of rig) {
      const boot = sign > 0 ? path?.left : path?.right;
      const target = new Vector3(boot ? boot.x - spot.position[0] : .11 * sign,
        spot.floor - spot.position[1] + ankle + (boot?.lift ?? 0), boot ? boot.z - spot.position[2] : .423);
      aimLimb(thigh, calf, foot, seat.localToWorld(target), new Vector3(.03 * sign, 0, 1).applyQuaternion(rotation));
      if (toe && toeDirection) aimDriverJoint(foot, toe, toeDirection.clone().applyQuaternion(rotation));
      const strap = sign < 0 ? reach : 0;
      const direction = driving ? new Vector3(0, .25, 1) : new Vector3(-.32 * sign, -.1, 1)
        .lerp(new Vector3(0, -1, .12), rise).lerp(new Vector3(-.2, .75, .65), strap);
      direction.normalize().applyQuaternion(rotation);
      const palm = new Vector3(...(sign > 0 ? cushion.left : cushion.right))
        .lerp(new Vector3(.19 * sign, .89, .11), rise).lerp(new Vector3(...standing.right), strap).add(offset);
      const pole = new Vector3(.48 * sign, -.9, -.55).lerp(new Vector3(.65, -.90, .3), strap);
      const wrist = seat.localToWorld(palm).addScaledVector(direction, -grip * scale);
      if (bench && rise < 1) {
        // Place the wrist above the posed thigh. The knee angle changes with
        // both the character's leg length and the bench's seat height.
        const hip = local(thigh), knee = local(calf);
        const slope = (knee.y - hip.y) / Math.max(.1, knee.z - hip.z);
        const lap = hip.lerp(knee, Math.max(.43, Math.min(.49, .55 + .4 * slope)));
        lap.y += .113;
        wrist.lerp(seat.localToWorld(lap), 1 - rise);
        direction.lerp(new Vector3(-.05 * sign, Math.max(-.28, Math.min(0, slope - .07)), 1)
          .normalize().applyQuaternion(rotation), 1 - rise).normalize();
      }
      aimLimb(arm.shoulder, arm.elbow, arm.hand, wrist, pole.applyQuaternion(rotation));
      aimDriverJoint(arm.hand, hand.middle, direction);
      if (bench && rise < 1) {
        const rest = arm.hand.quaternion.clone();
        alignJointNormal(arm.hand, direction, hand.palm, new Vector3(0, -1, 0).applyQuaternion(rotation));
        arm.hand.quaternion.slerp(rest, rise);
      }
      for (const finger of hand.fingers) {
        const curl = finger.name === "thumb" ? .32 : finger.segment === 0 ? .54 : .79;
        const angle = bench ? .11 - (finger.name === "thumb" ? .15 : .19) * (1 - rise)
          : .11 + (curl - .11) * (driving ? 1 : strap);
        finger.joint.rotateOnAxis(finger.axis, angle);
      }
    }
    if (rise < 1) {
      cloth ??= cockpitWardrobe(root);
      cloth.sample(seat, offset.add(new Vector3(0, .50, .09)), .225, .91 * (1 - rise));
    } else cloth?.stop();
  };
  pose();
  root.visible = true;
  return {
    update(next: BusSpot, deltaSeconds: number, reducedMotion = false, progressOverride?: number) {
      const index = next === spot ? slot : passengerIndex(next);
      const phase = bench ? progressOverride ?? progress : index < 0 || index !== slot ? Number(next.standing) :
        progressOverride ?? advanceBusMotion(progress, next.standing, deltaSeconds, reducedMotion);
      if (next === spot && phase === progress) return progress;
      spot = next;
      slot = index;
      progress = phase;
      pose();
      return progress;
    },
    stop() {
      cloth?.stop();
      restore();
      root.visible = visible;
    },
  };
}
