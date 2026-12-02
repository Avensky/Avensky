import { Box3, MathUtils, Vector3, type Group } from "three";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import { fitPreviewToPlatform } from "./previewPlacement";
import { GARAGE_STATIONS } from "./garageStations";
import type { VehiclePreviewDriverFit } from "./VehiclePreviewModel";

const boundsCache = new WeakMap<Group, { bounds: Box3; centering: Box3 }>();

/** Fleet vertices already contain the source transforms and floor offset.
 * Their primitive boxes give exact axis-aligned placement without revisiting
 * every full-resolution vertex or preparing doors, steering and cockpit rigs. */
export function fleetVehicleLayout(source: Group, model: VehicleModelId, platform: readonly [number, number]) {
  let measurements = boundsCache.get(source);
  if (!measurements) {
    const bounds = new Box3().setFromObject(source);
    const hull = model === "tank" ? source.getObjectByName("trim") : undefined;
    measurements = { bounds, centering: hull ? new Box3().setFromObject(hull) : bounds };
    boundsCache.set(source, measurements);
  }
  const { bounds, centering } = measurements;
  const display = fitPreviewToPlatform({ bounds, support: bounds, centering, marine: false }, platform);
  const { min, max } = bounds, { scale, position } = display;
  const x = Math.max(Math.abs(min.x * scale + position[0]), Math.abs(max.x * scale + position[0]));
  const z = Math.max(Math.abs(min.z * scale + position[2]), Math.abs(max.z * scale + position[2]));
  const showroomBounds = { radius: Math.hypot(x, z), halfHeight: (max.y - min.y) * scale / 2,
    centerY: (max.y + min.y) * scale / 2 + position[1] };
  const station = GARAGE_STATIONS[model];
  const side = station.kind === "wheel" ? Math.sign(station.seat[0]) || -1 : -1;
  const across = side < 0 ? min.x : max.x;
  const along = station.kind === "wheel" ? MathUtils.clamp(station.seat[2], min.z, max.z) : centering.getCenter(new Vector3()).z;
  const driver: VehiclePreviewDriverFit = {
    model, position: [(across + side * .27) * scale + position[0], .023, along * scale + position[2]],
    scale, yaw: side * Math.PI / 2,
  };
  return { bounds, display, showroomBounds, driver };
}
