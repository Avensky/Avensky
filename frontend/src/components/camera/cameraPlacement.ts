import { PerspectiveCamera } from "three";

/** Vehicle-local eye and aim. Framing is an off-axis projection shift, in
 * percent of the viewport; it never moves the seat or the vehicle model. */
export type CameraPlacement = {
  x: number; y: number; z: number; yaw: number; pitch: number;
  fov: number; duration: number; roll?: number; frameX?: number; frameY?: number; wheelHeight?: number; wheelTilt?: number;
  leftMirrorYaw?: number; leftMirrorPitch?: number; centerMirrorYaw?: number; centerMirrorPitch?: number;
  rightMirrorYaw?: number; rightMirrorPitch?: number;
};
export type CameraField = keyof CameraPlacement;
export const CAMERA_FIELDS = {
  yaw: { label: "Look left / right", unit: "°", min: -180, max: 180, step: 1 },
  pitch: { label: "Look up / down", unit: "°", min: -80, max: 80, step: 1 },
  roll: { label: "Level / tilt", unit: "°", min: -45, max: 45, step: .5 },
  fov: { label: "Field of view", unit: "°", min: 30, max: 110, step: 1 },
  x: { label: "Eye left / right", unit: "m", min: -4, max: 4, step: .01 },
  y: { label: "Eye height", unit: "m", min: -2, max: 5, step: .01 },
  z: { label: "Eye forward / back", unit: "m", min: -6, max: 6, step: .01 },
  frameX: { label: "Frame left / right", unit: "%", min: -45, max: 45, step: 1 },
  frameY: { label: "Frame up / down", unit: "%", min: -35, max: 35, step: 1 },
  wheelHeight: { label: "Steering wheel height", unit: "mm", min: -25, max: 25, step: 1 },
  leftMirrorYaw: { label: "Left mirror left / right", unit: "°", min: -15, max: 15, step: 1 },
  leftMirrorPitch: { label: "Left mirror up / down", unit: "°", min: -10, max: 10, step: 1 },
  centerMirrorYaw: { label: "Center mirror left / right", unit: "°", min: -15, max: 15, step: 1 },
  centerMirrorPitch: { label: "Center mirror up / down", unit: "°", min: -10, max: 10, step: 1 },
  rightMirrorYaw: { label: "Right mirror left / right", unit: "°", min: -15, max: 15, step: 1 },
  rightMirrorPitch: { label: "Right mirror up / down", unit: "°", min: -10, max: 10, step: 1 },
  wheelTilt: { label: "Steering wheel tilt", unit: "°", min: -7, max: 7, step: 1 },
  duration: { label: "Approach time", unit: "s", min: 1, max: 12, step: .25 },
} as const;

export const BASE_CAMERA: CameraPlacement = { x: -.32, y: .4, z: .25, yaw: 0, pitch: 0, fov: 70, duration: 4 };

export function cameraValue(profile: CameraPlacement, field: CameraField) {
  return profile[field] ?? 0;
}
export function boundedCameraValue(field: CameraField, value: number, fallback = 0) {
  const { min, max } = CAMERA_FIELDS[field];
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : fallback));
}
export function normalizeCameraPlacement(value: Partial<CameraPlacement> | null | undefined,
  fallback: CameraPlacement = BASE_CAMERA): CameraPlacement {
  const result = { ...fallback };
  for (const field of Object.keys(CAMERA_FIELDS) as CameraField[]) {
    if ((field.startsWith("wheel") || field.includes("Mirror")) && value?.[field] === undefined && fallback[field] === undefined) continue;
    result[field] = boundedCameraValue(field, value?.[field] ?? cameraValue(fallback, field), cameraValue(fallback, field));
  }
  return result;
}

/** Keep one projection owner. The aspect-sized virtual viewport is equivalent
 * to pixel offsets at every DPR, without reading the DOM during a frame. */
export function applyCameraFraming(camera: PerspectiveCamera, frameX = 0, frameY = 0) {
  const x = boundedCameraValue("frameX", frameX) / 100;
  const y = boundedCameraValue("frameY", frameY) / 100;
  const view = camera.view;
  if (!x && !y) {
    if (view?.enabled) camera.clearViewOffset();
    return;
  }
  const aspect = camera.aspect;
  if (!Number.isFinite(aspect) || aspect <= 0) return;
  if (view?.enabled && view.fullWidth === aspect && view.fullHeight === 1 &&
    view.offsetX === x * aspect && view.offsetY === y && view.width === aspect && view.height === 1) return;
  camera.setViewOffset(aspect, 1, x * aspect, y, aspect, 1);
}
