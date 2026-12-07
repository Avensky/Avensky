import { create } from "zustand";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";

/** A finished exterior frame, separate from the editable model's capabilities. */
export const useVehicleBrowsePreview = create<{ visibleVehicle: VehicleModelId | null; fleetVehicle: StagingTestVehicle | null }>(() => ({ visibleVehicle: null, fleetVehicle: null }));

let owner: object | null = null;

/** Each painted preview owns its publication, including when the same model
 * remounts. An older cleanup cannot hide a newer preview's reference image. */
export function publishVehicleBrowsePreview(model: VehicleModelId) {
  const publication = {};
  owner = publication;
  useVehicleBrowsePreview.setState({ visibleVehicle: model });
  return () => {
    if (owner !== publication) return;
    owner = null;
    useVehicleBrowsePreview.setState({ visibleVehicle: null });
  };
}
