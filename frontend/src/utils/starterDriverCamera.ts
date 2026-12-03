import { GARAGE_STATIONS } from "../game/preview/garageStations.ts";

export type CameraPoint = [number, number, number];
const brzNames = new Set(["brz", "subaru-brz", "frs", "fr-s", "scion-frs", "scion-fr-s", "gt86", "toyota-gt86"]);
export function starterDriverModel(vehicle: string | null | undefined): "brz" | "ae86" | undefined {
  const name = vehicle?.trim().toLowerCase().replaceAll("_", "-") ?? "";
  if (name === "ae86" || name === "toyota-ae86") return "ae86";
  return brzNames.has(name) ? "brz" : undefined;
}

/** Defaults are authored in the same full-GLB frame as the seated hero. Saved
 * camera profiles already use rigid-body coordinates and must bypass this. */
export function starterDriverCameraPreset(mode: string, vehicle: string | null | undefined, hasSavedProfile = false) {
  const model = starterDriverModel(vehicle);
  if (mode !== "FIRST_PERSON" || hasSavedProfile || !model) return;
  const station = GARAGE_STATIONS[model];
  if (station.kind !== "wheel") return;
  // Measured from the authored female rig after the same seated fit used by
  // the live actor. Once it is ready, PlayerCameraControls replaces this
  // fallback with that character's calibrated eyes (including native Rook).
  // Viewport changes never slide the camera sideways out of the driver's head.
  const eyeX = station.seat[0], eyeY = station.roof - .1610097145;
  const eyeZ = station.seat[2] + .0646380308;
  // The BRZ mirror/console sit to the driver's right. Turn the view 11 degrees
  // toward them, keeping the actual eye, preferred FOV and exact 15-degree
  // downward pitch. This leaves the physical wheel on the left for touch.
  const yaw = model === "brz" ? -11 * Math.PI / 180 : 0;
  const forward = 20 - eyeZ, horizontal = forward / Math.cos(yaw);
  return { offset: [eyeX, eyeY, eyeZ] as CameraPoint,
    targetOffset: [eyeX + Math.tan(yaw) * forward, eyeY - Math.tan(15 * Math.PI / 180) * horizontal, 20] as CameraPoint };
}

/** Convert both points before the shared follower applies the displayed body
 * rotation/translation. Callers own the tuples; driving allocates nothing. */
export function translateSourceCamera(position: CameraPoint, target: CameraPoint,
  translation: { x: number; y: number; z: number }, outPosition: CameraPoint, outTarget: CameraPoint,
  measuredEye?: CameraPoint) {
  const eye = measuredEye ?? position;
  outPosition[0] = eye[0] + translation.x;
  outPosition[1] = eye[1] + translation.y;
  outPosition[2] = eye[2] + translation.z;
  outTarget[0] = target[0] + eye[0] - position[0] + translation.x;
  outTarget[1] = target[1] + eye[1] - position[1] + translation.y;
  outTarget[2] = target[2] + eye[2] - position[2] + translation.z;
}
