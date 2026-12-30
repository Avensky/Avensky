import { InstancedMesh, type Object3D } from "three";
import { VehicleFlags } from "../../store/input/protocol/inputMasks.ts";
import { prepareRoadLampSurface } from "./roadLampSurface.ts";
import { SERVICE_BRAKE_LAMP } from "./roadLensData.ts";
import { measureReviewLamps } from "./reviewLamps.ts";

import { completeRoadLamps } from "./completeRoadLamps.ts";

// Match the one-second cadence and separate blink phases of ExteriorMarkers.
export function prepareReviewLampDraw(id: string, root: Object3D) {
  const measured = completeRoadLamps(id, root, measureReviewLamps(id, root));
  if (!measured) return;
  const draw = prepareRoadLampSurface(measured.geometry, 1);
  if (!draw.geometry.hasAttribute("lensLocal")) {
    draw.dispose();
    return;
  }
  const mesh = new InstancedMesh(draw.geometry, draw.material, 1);
  mesh.renderOrder = 2;
  mesh.visible = false;
  return {
    mesh,
    update(mask: number, cluster: number, elapsed = 0) {
      const night = cluster & 8 ? 2 : mask & VehicleFlags.HEADLIGHTS ? 1 : 0;
      const brake = Number(measured.brakes > 0 && Boolean(cluster & SERVICE_BRAKE_LAMP));
      const phase = elapsed % 1 < .5 ? 2 : 1;
      const left = mask & (VehicleFlags.BLINKER_LEFT | VehicleFlags.HAZARDS) ? phase : 0;
      const right = mask & (VehicleFlags.BLINKER_RIGHT | VehicleFlags.HAZARDS) ? phase : 0;
      if (draw.state.getX(0) === night && draw.state.getY(0) === brake &&
          draw.state.getZ(0) === left && draw.state.getW(0) === right) return;
      mesh.visible = Boolean(night || brake || left === 2 || right === 2);
      draw.state.setXYZW(0, night, brake, left, right);
      draw.upload();
    },
    dispose() {
      mesh.dispose();
      draw.dispose();
    },
  };
}
