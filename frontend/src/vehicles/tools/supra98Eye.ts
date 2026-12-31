import { supra98Ground } from "./factoryWheelFit.ts";

// Right-hand driver's sightline in the original shell. The camera node is
// attached to the rigid body, so apply the same scale and floor as the car.
export function supra98DriverEye({ originY, modelScale = 1 }: {
  originY: number; modelScale?: number;
}): [number, number, number] {
  return [-.211 * modelScale, (.795 - supra98Ground) * modelScale - originY, -.138 * modelScale];
}
