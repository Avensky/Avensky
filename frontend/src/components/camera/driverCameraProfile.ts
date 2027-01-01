import { Vector3 } from "three";
import type { PhysicsEntitySnapshot } from "../../store/session/networkStore";
import { specialCameraPreset } from "../../utils/drivingViews";
import { brzDriverFrameX, starterDriverModel, starterDriverCameraPreset, type CameraPoint } from "../../utils/starterDriverCamera";
import { kayakSeatEye } from "../../vehicles/boatPropulsion";
import { readDriverEye } from "../../vehicles/drivers/driverEye";
import { modelOffset } from "../../vehicles/tools/roadLamps";
import { normalizeCameraPlacement, type CameraPlacement } from "./cameraPlacement";
import { supra98DriverEye, supra98DriverFov } from "../../vehicles/tools/supra98Eye";
import staging from "../../../../avenlab-server/src/assets/staging-test-vehicles.json" with { type: "json" };

export const DRIVER_EYE_SOCKETS: Record<string, CameraPoint> = {
  "stage-supra-1998": supra98DriverEye(staging.find(row => row.id === "stage-supra-1998")!),
  cx30: [.385, .375, .19], mini: [.34, .26, .21],
  sierra: [.38, .59, .64], fortuner: [-.38, .47, .15], landcruiser: [.4, .51, .10],
  // Aft operator position just ahead of the outboard, looking over the bow.
  "stage-harbor-rib": [.45, 1.75, -2.2],
  // Eye points measured on the centered source hulls, relative to the simulated waterline.
  "stage-marina-red-center-console": [.15, 1.49, -1.30],
  "stage-marina-classic-wood-runabout": [.225, 1.01, .32],
  "stage-marina-flybridge-cruiser": [-.98, 4.17, -2.20],
  // Starboard-side aft cockpit and aft thwart leave a clear sightline beside each sail.
  "stage-marina-cruising-catamaran": [-.9, 1.75, -2.8],
  "stage-marina-blue-sail-dinghy": [-.55, .973, -1.9],
  // The superyacht has enclosed solid glazing. Its forward deck offers an open bridge view.
  "stage-marina-stepped-glass-superyacht": [0, 6.29, -.20],
};

/** Snapshot the same seat used by the live driver camera, in rigid-body local
 * coordinates. Source-model translation is applied exactly once. */
export function driverCameraProfile(me: PhysicsEntitySnapshot, fov: number): CameraPlacement {
  const starter = starterDriverCameraPreset("FIRST_PERSON", me.vehicle_id);
  const fallback = specialCameraPreset("FIRST_PERSON", me.vehicle_id ?? null);
  const socket = kayakSeatEye(me.vehicle_id) ?? DRIVER_EYE_SOCKETS[me.vehicle_id ?? ""];
  const position = starter?.offset ?? socket ?? fallback.offset;
  const target = starter?.targetOffset ?? (socket ? [socket[0], socket[1], socket[2] + 20] : fallback.targetOffset);
  const direction = new Vector3().fromArray(target).sub(new Vector3().fromArray(position));
  const eye = new Vector3().fromArray(starter ? readDriverEye(me.id, me.vehicle_id) ?? position : position);
  if (starter) eye.add(modelOffset(me, new Vector3()));
  const aspect = typeof window === "undefined" ? 1 : window.innerWidth / window.innerHeight;
  const frameX = starterDriverModel(me.vehicle_id) === "brz" ? brzDriverFrameX(aspect, fov) : 0;
  return normalizeCameraPlacement({ x: eye.x, y: eye.y, z: eye.z,
    yaw: Math.atan2(direction.x, direction.z) * 180 / Math.PI,
    pitch: Math.atan2(direction.y, Math.hypot(direction.x, direction.z)) * 180 / Math.PI,
    fov: me.vehicle_id === "stage-supra-1998" ? supra98DriverFov(aspect, fov) : fov,
    duration: 4, roll: 0, frameX, frameY: 0 });
}
