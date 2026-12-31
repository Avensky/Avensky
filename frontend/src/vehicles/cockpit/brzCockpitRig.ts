import { Mesh, Quaternion, Vector3, type Object3D } from "three";
import { GARAGE_STATIONS } from "../../game/preview/garageStations.ts";
import { applyBrzWheelCenter, brzWheelScale } from "./brzWheelFit.ts";
import { MAX_WHEEL_ANGLE } from "../../controls/wheelGeometry.ts";

/** Articulate the three authored steering meshes; never mutate the cached GLB. */
export function prepareBrzSteering(root: Object3D) {
  const station = GARAGE_STATIONS.brz;
  if (station.kind !== "wheel") return;
  root.updateWorldMatrix(true, true);
  const center = new Vector3(...station.rim);
  const rim = station.rim;
  const axis = new Vector3(0, 1, station.tilt).normalize().cross(new Vector3(1, 0, 0));
  const parts = station.steeringParts!.flatMap(name => {
    const object = root.getObjectByName(name);
    if (!(object instanceof Mesh) || !object.parent) return [];
    const pivot = object.parent.worldToLocal(root.localToWorld(center.clone()));
    const direction = object.parent.worldToLocal(root.localToWorld(center.clone().add(axis))).sub(pivot).normalize();
    // Resolve displacement in the same parent frame as steering, including
    // nested GLB rotations or scale. Keep the shared source transforms intact.
    const up = object.parent.worldToLocal(root.localToWorld(center.clone().add(new Vector3(0, 1, 0)))).sub(pivot);
    const back = object.parent.worldToLocal(root.localToWorld(center.clone().add(new Vector3(0, 0, -1)))).sub(pivot);
    const lateral = object.parent.worldToLocal(root.localToWorld(center.clone().add(new Vector3(1,0,0)))).sub(pivot).normalize();
    return [{ object, pivot, direction, lateral, up, back, position: object.position.clone(),
      rotation: object.quaternion.clone(), scale: object.scale.clone() }];
  });
  if (parts.length !== station.steeringParts!.length) return;
  const turn = new Quaternion(), tilt = new Quaternion();
  let scale = 1;
  return {
    center,
    get radius() { return .153 * scale; },
    update(steer: number, lift = 0, degrees = 0) {
      applyBrzWheelCenter(center, lift);
      scale = brzWheelScale(lift);
      // Input +1 is a right turn, clockwise when viewed from the driver's seat.
      const angle = -(Number.isFinite(steer) ? Math.max(-1, Math.min(1, steer)) : 0) * MAX_WHEEL_ANGLE * Math.PI / 180;
      for (const part of parts) {
        turn.setFromAxisAngle(part.direction, angle).premultiply(tilt.setFromAxisAngle(part.lateral, degrees * Math.PI / 180));
        part.object.position.copy(part.position).sub(part.pivot).multiplyScalar(scale).applyQuaternion(turn).add(part.pivot);
        if (lift > 0) part.object.position.addScaledVector(part.up, center.y - rim[1]).addScaledVector(part.back, rim[2] - center.z);
        part.object.scale.copy(part.scale).multiplyScalar(scale);
        part.object.quaternion.copy(turn).multiply(part.rotation);
      }
    },
    dispose() { for (const part of parts) { part.object.position.copy(part.position); part.object.quaternion.copy(part.rotation); part.object.scale.copy(part.scale); } },
  };
}
