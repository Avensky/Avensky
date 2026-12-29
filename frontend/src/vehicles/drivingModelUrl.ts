import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import type { StagingTestVehicle } from "./stagingTestVehicles.ts";

const source = "/models/staging-evaluation/vehicles/normalized/kawasaki-ninja-cyberpunk.glb";
const driving = "/models/staging-driving/kawasaki-ninja-cyberpunk-2k.glb";

// Only the network vehicle renderer opts in. The catalog, garage, local imports
// and trial admission keep the original URL and its independent source digest.
export function drivingModelUrl(vehicle: Pick<StagingTestVehicle, "id" | "url">) {
  return stagingAssetsEnabled && vehicle.id === "review-kawasaki-ninja-cyberpunk" &&
    vehicle.url === source && assetAvailable(source) && assetAvailable(driving) ? driving : vehicle.url;
}
