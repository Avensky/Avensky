import { supra98Ground } from "./factoryWheelFit.ts";

// Right-hand driver's sightline in the original shell. The camera node is
// attached to the rigid body, so apply the same scale and floor as the car.
export function supra98DriverEye({ originY, modelScale = 1 }: {
  originY: number; modelScale?: number;
}): [number, number, number] {
  return [-.266 * modelScale, (.815 - supra98Ground) * modelScale - originY, -.158 * modelScale];
}

// All five gauge rims fit within 0.275 units of the wheel axis per unit
// of forward depth. Keep a 5% margin on each side in portrait. Only the
// factory lens adapts to rotation, leaving the seat and manual views fixed.
export function supra98DriverFov(aspect: number, preferred: number) {
  if (!Number.isFinite(aspect) || aspect <= 0) return preferred;
  const minimum = 360 / Math.PI * Math.atan(.275 / (.90 * aspect));
  return Math.max(preferred, Math.min(110, minimum));
}
