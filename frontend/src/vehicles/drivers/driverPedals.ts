import { Quaternion, Vector3, type Object3D } from "three";
import { aimLimb } from "../../game/characters/garageEmotes";
import { createGaragePedalRig } from "../../game/preview/garagePedalRig";
import { GARAGE_STATIONS } from "../../game/preview/garageStations";
import type { createDriverShift } from "./driverShift";

const axle = new Vector3(1, 0, 0);
type Pose = ReturnType<ReturnType<typeof createDriverShift>>;

/** The installed GLB's pedals_a1 socket is empty. Use the measured garage
 * linkage in the same vehicle-local frame as the calibrated seated hero. */
export function prepareDriverPedals(root: Object3D, frame: Object3D) {
  const station = GARAGE_STATIONS.brz;
  if (station.kind !== "wheel" || !station.drivingSet) return;
  const car = frame.getWorldQuaternion(new Quaternion()), inverse = car.clone().invert();
  const soleDepth = root.getObjectByName("wardrobe-local-wave-wedges") ? .034 : .012;
  const legs = (["l", "r"] as const).flatMap(side => {
    const hip = root.getObjectByName("thigh_" + side), knee = root.getObjectByName("calf_" + side);
    const foot = root.getObjectByName("foot_" + side), ball = root.getObjectByName("ball_" + side);
    if (!hip || !knee || !foot || !ball) return [];
    const orientation = foot.getWorldQuaternion(new Quaternion()).premultiply(inverse);
    const contact = frame.worldToLocal(ball.getWorldPosition(new Vector3()))
      .sub(frame.worldToLocal(foot.getWorldPosition(new Vector3()))).add(new Vector3(0, -soleDepth, 0));
    return [{ hip, knee, foot, contact, orientation, left: side === "l",
      rest: [hip, knee, foot].map(joint => joint.quaternion.clone()) }];
  });
  if (legs.length !== 2) return;
  const pedals = createGaragePedalRig(frame, new Vector3(...station.pedals), station.drivingSet);
  const stage = frame.getObjectByName("garage-drive-pedals")!;
  const clutch = stage.getObjectByName("garage-pedal-clutch")!;
  stage.visible = false;
  const ankle = new Vector3(), offset = new Vector3(), pole = new Vector3();
  const pitch = new Quaternion(), orientation = new Quaternion();
  let lastGas = -1, lastBrake = -1, lastClutch = -1, lastFoot = -1;
  const restore = ({ hip, knee, foot, rest }: typeof legs[number]) => {
    hip.quaternion.copy(rest[0]); knee.quaternion.copy(rest[1]); foot.quaternion.copy(rest[2]);
  };
  return {
    update(pose: Pose, active: boolean, manual: boolean) {
      if (!active) {
        if (stage.visible) legs.forEach(restore);
        stage.visible = false;
        return;
      }
      const leftChanged = !stage.visible || manual !== clutch.visible || lastClutch !== pose.clutch;
      const rightChanged = !stage.visible || lastGas !== pose.throttle || lastBrake !== pose.brake || lastFoot !== pose.brakeFoot;
      if (!leftChanged && !rightChanged) return;
      stage.visible = true; clutch.visible = manual;
      lastGas = pose.throttle; lastBrake = pose.brake; lastFoot = pose.brakeFoot; lastClutch = pose.clutch;
      frame.getWorldQuaternion(car);
      for (const leg of legs) {
        const { hip, knee, foot, left, contact } = leg;
        if (!(left ? leftChanged : rightChanged)) continue;
        restore(leg);
        if (left && !manual) continue;
        if (left) ankle.copy(pedals.clutch(pose.clutch));
        else {
          ankle.copy(pedals.throttle(pose.throttle)).lerp(pedals.brake(pose.brake), pose.brakeFoot);
          ankle.z -= .035 * Math.sin(Math.PI * pose.brakeFoot);
        }
        pitch.setFromAxisAngle(axle, left ? .12 * pose.clutch : .13 * pose.throttle + .12 * pose.brake);
        ankle.sub(offset.copy(contact).applyQuaternion(pitch));
        frame.localToWorld(ankle);
        pole.set(left ? .1 : -.1, .86, .23).applyQuaternion(car);
        aimLimb(hip, knee, foot, ankle, pole);
        orientation.copy(leg.orientation).premultiply(pitch).premultiply(car);
        foot.quaternion.copy(knee.getWorldQuaternion(pitch).invert().multiply(orientation));
      }
    },
    dispose() { legs.forEach(restore); pedals.dispose(); },
  };
}
