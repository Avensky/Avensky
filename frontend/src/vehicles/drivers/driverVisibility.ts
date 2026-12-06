import type { Sphere, Vector3 } from "three";
import type { VehicleViewFrame } from "./vehicleViewFrames";

/** Test a character against the main view and active mirrors using the actual
 * scale of its standing silhouette or calibrated vehicle seat. */
export function visibleInCharacterViews(views: readonly VehicleViewFrame[], sphere: Sphere, eye: Vector3,
  height: number, previous: boolean, lowDetail: boolean) {
  return views.some(view => {
    eye.copy(sphere.center).applyMatrix4(view.camera.matrixWorldInverse);
    const projection = view.camera.projectionMatrix.elements, depth = -eye.z;
    const pixels = height * view.height * .5 * projection[5] / (projection[15] === 0 ? Math.max(.01, depth) : 1);
    return driverVisible(pixels, depth > 0 && view.frustum.intersectsSphere(sphere), previous, lowDetail);
  });
}

/** Screen-space hysteresis avoids tiny occupants and flickering at a distance.
 * Perspective, orthographic, and scoped cameras all use the same pixel test. */
export function driverVisible(pixels: number, inView: boolean, previous: boolean, lowDetail = false) {
  if (!inView || !Number.isFinite(pixels)) return false;
  const enter = lowDetail ? 12 : 8;
  return pixels >= enter * (previous ? .72 : 1);
}
