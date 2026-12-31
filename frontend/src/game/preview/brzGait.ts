import { MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { aimLimb, driverArm } from "../characters/garageEmotes";

type PathSample = (distance: number, position: Vector3, forward: Vector3) => void;

/** Walk in the garage frame so a planted shoe stays fixed while the pelvis travels. */
export function prepareBrzGait(root: Object3D, car: Object3D, length: number, samplePath: PathSample, finalFacing: Vector3) {
  const parent = root.parent;
  if (length < .04 || !parent) return undefined;
  const legs = (["l", "r"] as const).flatMap(side => {
    const thigh = root.getObjectByName(`thigh_${side}`), calf = root.getObjectByName(`calf_${side}`), foot = root.getObjectByName(`foot_${side}`);
    return thigh && calf && foot ? [{ thigh, calf, foot }] : [];
  });
  if (legs.length !== 2) return undefined;
  const arms = [driverArm(root, "l"), driverArm(root, "r")];
  const chest = root.getObjectByName("spine_02");
  const joints = [...legs.flatMap(leg => [leg.thigh, leg.calf, leg.foot]), ...arms.flatMap(arm => arm ? [arm.shoulder, arm.elbow] : []),
    ...(chest ? [chest] : [])];
  const rest = joints.map(joint => ({ joint, rotation: joint.quaternion.clone() }));
  const height = root.position.y, up = new Vector3(0, 1, 0);
  const rootRotation = root.getWorldQuaternion(new Quaternion());
  const footBaseline = legs.map(leg => rootRotation.clone().invert().multiply(leg.foot.getWorldQuaternion(new Quaternion())));
  const home = legs.map(leg => car.worldToLocal(leg.foot.getWorldPosition(new Vector3())));
  const hipHeight = root.worldToLocal(legs[0].thigh.getWorldPosition(new Vector3())).y;
  // Standstill starts and stops need less travel than a full passing step.
  // Budget two short steps and let the middle ones use a relaxed stride.
  const stride = MathUtils.clamp(hipHeight * .68, .40, .66);
  const endStep = .60;
  const count = Math.max(2, Math.ceil(length / stride + 2 * (1 - endStep)));
  const span = length / (count - 2 + 2 * endStep);
  const phaseAt = (distance: number) => {
    const steps = MathUtils.clamp(distance, 0, length) / span;
    if (steps < endStep) return steps / endStep;
    if (steps > count - 2 + endStep) return count - (length / span - steps) / endStep;
    return steps + 1 - endStep;
  };
  const width = MathUtils.clamp(home[0].distanceTo(home[1]) / 2, .065, .11);
  // Land each of the last two steps in the actual standing pose. Stopping
  // the walk can then release the knees without sliding either planted shoe.
  const origin = car.worldToLocal(root.getWorldPosition(new Vector3()));
  const startTurn = car.getWorldQuaternion(new Quaternion()).invert().multiply(rootRotation);
  const forward = new Vector3(0, 0, 1).applyQuaternion(startTurn);
  const landingTurn = new Quaternion().setFromAxisAngle(up, Math.atan2(finalFacing.x, finalFacing.z)).multiply(startTurn.invert());
  const points = home.map(position => ({ position, yaw: Math.atan2(forward.x, forward.z) }));
  const frames = Array.from({ length: count }, (_, index) => {
    const side = index % 2;
    const to = new Vector3(), direction = new Vector3();
    const final = index >= count - 2;
    samplePath(final ? length : span * (index + endStep + .5), to, direction);
    if (final) {
      direction.copy(finalFacing);
      to.add(home[side].clone().sub(origin).applyQuaternion(landingTurn));
    } else to.addScaledVector(new Vector3().crossVectors(up, direction), side === 0 ? width : -width);
    to.y = home[side].y;
    const from = points[side], planted = points[1 - side];
    const yaw = Math.atan2(direction.x, direction.z);
    const turn = Math.atan2(Math.sin(yaw - from.yaw), Math.cos(yaw - from.yaw));
    points[side] = { position: to, yaw };
    return { side, from, planted, to, turn };
  });
  const targets = legs.map(leg => {
    const toParent = (joint: Object3D) => parent.worldToLocal(joint.getWorldPosition(new Vector3()));
    const knee = toParent(leg.calf);
    return {
      reach: knee.distanceTo(toParent(leg.thigh)) + knee.distanceTo(toParent(leg.foot)),
      ankle: new Vector3(),
      yaw: 0,
    };
  });
  const hip = new Vector3(), relative = new Vector3(), pole = new Vector3(), localAxis = new Vector3();
  const rotation = new Quaternion(), inverse = new Quaternion(), groundRotation = new Quaternion();
  const shoe = new Quaternion(), roll = new Quaternion(), carAxis = new Quaternion();
  const reset = () => { root.position.y = height; rest.forEach(({ joint, rotation }) => joint.quaternion.copy(rotation)); };
  return {
    footfall(distance: number) { return Math.min(count, Math.floor(phaseAt(distance) + 1e-7)); },
    sample(distance: number) {
      reset();
      const progress = phaseAt(distance);
      const index = Math.min(count - 1, Math.floor(progress));
      const phase = MathUtils.clamp(progress - index, 0, 1);
      const swing = frames[index];
      const settle = MathUtils.smoothstep(length - distance, 0, .23);
      const arc = Math.sin(Math.PI * phase);
      const lift = arc * arc * settle;
      const momentum = MathUtils.smoothstep(distance, 0, .25) * settle * Math.min(1, span / .40);
      let drop = (.047 + .017 * Math.cos(2 * Math.PI * phase)) * momentum;
      for (const [side, target] of targets.entries()) {
        if (side === swing.side) {
          const travel = MathUtils.smoothstep(phase, 0, 1);
          target.ankle.lerpVectors(swing.from.position, swing.to, travel);
          target.ankle.y += lift * Math.min(.072, span * .14);
          target.yaw = swing.from.yaw + travel * swing.turn;
        } else {
          target.ankle.copy(swing.planted.position);
          target.yaw = swing.planted.yaw;
        }
        car.localToWorld(target.ankle);
        parent.worldToLocal(legs[side].thigh.getWorldPosition(hip));
        parent.worldToLocal(relative.copy(target.ankle)).sub(hip);
        // Lower the pelvis just enough for the farther shoe to stay within reach.
        const vertical = Math.sqrt(Math.max(0, (target.reach - .002 * settle) ** 2 - relative.x ** 2 - relative.z ** 2));
        drop = Math.max(drop, -relative.y - vertical);
      }
      root.position.y -= drop;
      car.getWorldQuaternion(carAxis);
      root.getWorldQuaternion(rotation);
      for (const [side, leg] of legs.entries()) {
        const target = targets[side];
        pole.set(side === 0 ? .13 : -.13, 0, 1).applyQuaternion(rotation);
        aimLimb(leg.thigh, leg.calf, leg.foot, target.ankle, pole);
        shoe.setFromAxisAngle(up, target.yaw);
        localAxis.set(1, 0, 0);
        roll.setFromAxisAngle(localAxis, side === swing.side ? .14 * Math.sin(2 * Math.PI * phase) * lift : 0);
        groundRotation.copy(carAxis).multiply(shoe).multiply(roll).multiply(footBaseline[side]);
        leg.foot.quaternion.copy(leg.calf.getWorldQuaternion(inverse).invert().multiply(groundRotation));
      }
      // The shoulder opposite the advancing foot leads. Transfer a little
      // upper-body weight over the planted shoe without moving either anchor.
      const sideSign = swing.side === 0 ? 1 : -1;
      const counter = -Math.cos(phase * Math.PI) * sideSign * momentum;
      if (chest?.parent) {
        chest.parent.getWorldQuaternion(inverse).invert();
        localAxis.copy(up).applyQuaternion(rotation).applyQuaternion(inverse);
        chest.quaternion.premultiply(roll.setFromAxisAngle(localAxis, counter * .065));
        localAxis.set(0, 0, 1).applyQuaternion(rotation).applyQuaternion(inverse);
        chest.quaternion.premultiply(roll.setFromAxisAngle(localAxis, sideSign * arc * momentum * .032));
      }
      const swingAngle = counter * .245;
      for (const [side, arm] of arms.entries()) if (arm?.shoulder.parent) {
        localAxis.set(1, 0, 0).applyQuaternion(rotation).applyQuaternion(arm.shoulder.parent.getWorldQuaternion(inverse).invert());
        arm.shoulder.quaternion.premultiply(roll.setFromAxisAngle(localAxis, side === 0 ? swingAngle : -swingAngle));
        arm.elbow.rotateZ((side === 0 ? 1 : -1) * .06 * momentum);
      }
    },
    stop: reset,
  };
}
