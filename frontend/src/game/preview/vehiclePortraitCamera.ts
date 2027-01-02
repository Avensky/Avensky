import { MathUtils, OrthographicCamera, Vector3, type Box3 } from "three";
import { VEHICLE_PORTRAIT } from "./vehiclePortraitFrame.ts";
export { VEHICLE_PORTRAIT } from "./vehiclePortraitFrame.ts";

// Raw garage meshes, before any world rig. Hawaii's propellers are at +Z,
// Louisiana's at -Z. The rescue helicopter is authored nose-first along -X.
export function vehiclePortraitForwardYaw(id: string, placementYaw = 0) {
  if (id === "hawaii-rescue") return 180;
  if (id === "stage-rescue-helicopter") return -90;
  if (id === "stage-uss-nimitz") return 90;
  return placementYaw ? -placementYaw : 0;
}

/**
 * Frame a centered, Y-up vehicle. Its nose points toward screen-right and
 * the camera, even when the source uses an axis other than +Z. Orbit the
 * camera so asymmetric equipment and lettering keep their handedness.
 * Source yaw is measured about Y from +Z toward +X in degrees.
 */
export function vehiclePortraitCamera(centeredBounds: Box3, forwardYawDegrees = 0,
  elevationDegrees: number = VEHICLE_PORTRAIT.elevationDegrees) {
  const { width, height, widthFill, heightFill, yawDegrees } = VEHICLE_PORTRAIT;
  const aspect = width / height;
  const span = centeredBounds.getSize(new Vector3());
  const distance = Math.max(1, span.length());
  const camera = new OrthographicCamera(-aspect, aspect, 1, -1, distance * .1, distance * 2);
  camera.position.setFromSphericalCoords(distance, MathUtils.degToRad(90 - elevationDegrees),
    MathUtils.degToRad(forwardYawDegrees - yawDegrees));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  centeredBounds.clone().applyMatrix4(camera.matrixWorldInverse).getSize(span);
  camera.zoom = Math.min(2 * aspect * widthFill / span.x, 2 * heightFill / span.y);
  camera.updateProjectionMatrix();
  return camera;
}
