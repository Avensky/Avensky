import { create } from "zustand";
import { usePreviewZoom } from "./previewZoomStore.ts";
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
  fleetSpec?: {name:string; length:number};
  fleetPhase: "card" | "loading" | "ready" | "failed";
}>(() => ({ inspecting: false, customizing: false, inspectionView:"Exterior", catalogLeft:false, resetView: 0, detailFailure: null, visibleVehicle: null, fleetVehicle: null, fleetIllustration: false, fleetPhase: "card", busPassengerStanding: true }));

/** Reset the orbit, turntable and zoom together, even when the view name is unchanged. */
export function selectVehicleView(inspectionView: ReturnType<typeof useVehicleBrowsePreview.getState>["inspectionView"]) {
  usePreviewZoom.setState({level:0});
  useVehicleBrowsePreview.setState(state => ({inspectionView, resetView:state.resetView + 1}));
}

// Publish variant dimensions with the frame that actually reached the
// turntable. A late download cannot relabel the next vehicle.
export function settleFleetPreview(vehicle: StagingTestVehicle, phase: "ready" | "failed",
  spec?: {name:string; length:number}) {
  useVehicleBrowsePreview.setState(state =>
    state.fleetVehicle === vehicle && state.fleetPhase === "loading" ? { fleetPhase: phase, fleetSpec: phase === "ready" ? spec : undefined } : state);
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
