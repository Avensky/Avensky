import { Matrix4 } from "three";

// Match the existing safe fitting-camera heading; the imported actor faces +Z.
// Actor and camera must agree after cancelling the vehicle's parent transform.
export const FITTING_STAGE_YAW = Math.PI / 2;

export function createFittingActorTransform() {
  return new Matrix4().makeRotationY(FITTING_STAGE_YAW).setPosition(0, .023, 0);
}
