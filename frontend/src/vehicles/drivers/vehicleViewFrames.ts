import { Frustum, Matrix4, type Camera } from "three";
import { readSecondaryVehicleViews } from "./secondaryVehicleViews.ts";

export type VehicleViewFrame = { camera: Camera; height: number; secondary: boolean; frustum: Frustum };

/** One working set per fleet. Rebuild planes only at the caller's visibility
 * poll, retaining the same frustum objects while cars and cameras move. */
export function createVehicleViewFrames() {
  const frames: VehicleViewFrame[] = [], projection = new Matrix4();
  return (main: Camera, height: number): readonly VehicleViewFrame[] => {
    const secondary = readSecondaryVehicleViews(), count = 1 + secondary.length;
    for (let i = 0; i < count; i++) {
      const camera = i === 0 ? main : secondary[i - 1].camera;
      const pixels = i === 0 ? height : secondary[i - 1].height;
      const view = frames[i] ?? { camera, height: pixels, secondary: i > 0, frustum: new Frustum() };
      view.camera = camera; view.height = pixels; view.secondary = i > 0;
      camera.updateWorldMatrix(true, false);
      view.frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      frames[i] = view;
    }
    frames.length = count;
    return frames;
  };
}
