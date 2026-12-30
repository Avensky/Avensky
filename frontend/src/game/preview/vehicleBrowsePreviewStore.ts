import { create } from "zustand";
import type { StagingTestVehicle } from "../../vehicles/stagingTestVehicles";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";

/** A finished exterior frame, separate from the editable model's capabilities. */
export const useVehicleBrowsePreview = create<{
  inspecting: boolean;
  customizing: boolean;
  inspectionView: "Exterior" | "Dashboard" | "Seats" | "Engine" | "Rims";
  catalogLeft: boolean;
  resetView: number;
  detailFailure: VehicleModelId | null;
  visibleVehicle: VehicleModelId | null;
  fleetIllustration: boolean;
  busPassengerStanding: boolean;
  fleetVehicle: StagingTestVehicle | null;
  fleetPhase: "card" | "loading" | "ready" | "failed";
}>(() => ({ inspecting: false, customizing: false, inspectionView:"Exterior", catalogLeft:false, resetView: 0, detailFailure: null, visibleVehicle: null, fleetVehicle: null, fleetIllustration: false, fleetPhase: "card", busPassengerStanding: true }));

export function settleFleetPreview(vehicle: StagingTestVehicle, phase: "ready" | "failed") {
  useVehicleBrowsePreview.setState(state =>
    state.fleetVehicle === vehicle && state.fleetPhase === "loading" ? { fleetPhase: phase } : state);
}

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
