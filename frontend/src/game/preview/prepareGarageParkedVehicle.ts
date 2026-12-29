import { Vector3, type Group } from "three";
import type { HeroAppearance } from "../../vehicles/cosmetics/heroLoadouts";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import { prepareVehicleVisual } from "../../vehicles/tools/vehicleMaterials";
import { prepareBrzGarageWheels } from "../../vehicles/tools/brzWheelRig";
import { createHubVehicleRig } from "../hub/hubVehicleRig";
import { applyShowroomHighlights, applyShowroomPaint, prepareGarageVehiclePaint } from "./garageVehiclePaint";
import { prepareGaragePointLights } from "./garagePointLights";
import { measurePreviewBounds } from "./previewPlacement";

/** The departure car shares the world's decoded GLB, geometry and textures.
 * Only its transient materials and door pivots belong to the garage. */
export function prepareGarageParkedVehicle(scene: Group, model: VehicleModelId) {
  const doorRig = model === "brz" || model === "camaro" ? createHubVehicleRig(scene, model) : undefined;
  const visual = doorRig ?? prepareVehicleVisual(scene, model);
  const measurements = measurePreviewBounds(visual.root, model);
  const { bounds, support } = measurements;
  if (bounds.isEmpty()) { visual.dispose(); throw Error("The garage vehicle has no visible body."); }
  const center = bounds.getCenter(new Vector3()), size = bounds.getSize(new Vector3());
  prepareGarageVehiclePaint(visual.root, model);
  prepareGaragePointLights(visual.root);
  return {
    ...visual, measurements,
    hinges: doorRig?.hinges,
    wheels: model === "brz" ? prepareBrzGarageWheels(visual.root) : undefined,
    offset: [-center.x, -support.min.y, -center.z] as [number, number, number],
    footprint: { width: size.x, length: size.z, height: bounds.max.y - support.min.y },
    driverDoor(side: 1 | -1) { return doorRig?.door(side); },
    paint(appearance: HeroAppearance) {
      applyShowroomPaint(visual.root, model, "factory", /^#[0-9a-f]{6}$/i.test(appearance.body) ? appearance.body : undefined);
      applyShowroomHighlights(visual.root, .45, appearance.finish, appearance.metallic, model);
    },
  };
}
