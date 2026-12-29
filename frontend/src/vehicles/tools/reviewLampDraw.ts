import { InstancedMesh, type Object3D } from "three";
import { VehicleFlags } from "../../store/input/protocol/inputMasks.ts";
import { prepareRoadLampSurface } from "./roadLampSurface.ts";
import { SERVICE_BRAKE_LAMP } from "./roadLensData.ts";
import { measureReviewLamps } from "./reviewLamps.ts";

// These are independent projector and tail chambers only. No fog, turn,
// reverse, plate or moving-cover roles are inferred from the model.
export function prepareReviewLampDraw(id: string, root: Object3D) {
  const measured = measureReviewLamps(id, root);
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
    update(mask: number, cluster: number) {
      const night = cluster & 8 ? 2 : mask & VehicleFlags.HEADLIGHTS ? 1 : 0;
      const brake = Number(measured.brakes > 0 && Boolean(cluster & SERVICE_BRAKE_LAMP));
      if (draw.state.getX(0) === night && draw.state.getY(0) === brake) return;
      mesh.visible = Boolean(night || brake);
      draw.state.setXYZW(0, night, brake, 0, 0);
      draw.upload();
    },
    dispose() {
      mesh.dispose();
      draw.dispose();
    },
  };
}
