import { forgetParkedDetail } from "./vehicleBrowsePolicy";
import { Component, useLayoutEffect, useState, type ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { vehicleModelUrl } from "../../vehicles/assetCatalog";
import type { VehicleModelId } from "../../vehicles/tools/vehicleModelPaths";
import { useGarageParking } from "./garageParkingStore";
import { worldEntryFailure } from "../alpha/worldEntryLoading";

/** Preserve the cause so a failed lazy JS chunk offers the existing explicit
 * Reload action; resetting React.lazy cannot recover its cached rejection. */
export class GarageVehicleBoundary extends Component<{ model: VehicleModelId; resetKey: string; children: ReactNode },
  { resetKey: string; error: Error | null }> {
  state = { resetKey: this.props.resetKey, error: null as Error | null };
  static getDerivedStateFromProps(props: { resetKey: string }, state: { resetKey: string }) {
    return props.resetKey === state.resetKey ? null : { resetKey: props.resetKey, error: null };
  }
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    return this.state.error ? <UnavailableGarageVehicle model={this.props.model} error={this.state.error} /> : this.props.children;
  }
}

/** A cold car can take time to decode, but never strands Enter World or Drive.
 * Throw through the same boundary as a failed GLB so Retry owns a fresh attempt. */
export function LoadingGarageVehicle() {
  const [expired, setExpired] = useState(false);
  useLayoutEffect(() => {
    const timer = setTimeout(() => setExpired(true), 45000);
    return () => clearTimeout(timer);
  }, []);
  if (expired) throw Error("The detailed vehicle is still loading.");
  return null;
}

function UnavailableGarageVehicle({ model, error }: { model: VehicleModelId; error: Error }) {
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    // Clear only the unsuccessful request. A completed source remains cached
    // across garage departure and the world, and across ordinary cancellation.
    forgetParkedDetail(vehicleModelUrl(model));
    if (!worldEntryFailure(error).reloadRequired) useAssetGLTF.clear(vehicleModelUrl(model));
    useGarageParking.getState().failVehicleLoad(error);
    invalidate();
  }, [model, error, invalidate]);
  return null;
}
