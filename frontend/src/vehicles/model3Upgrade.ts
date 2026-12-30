import { assetAvailable, stagingAssetsEnabled } from "../assets/runtimeAssets.ts";
import { roadMetadata, type StagingTestVehicle } from "./stagingTestVehicles.ts";

// The two released exports have identical measured axles, track, wheel radius
// and body origin. Switch only the visual asset, keeping each save's own ID,
// paint, tint and server-controlled acceleration and mass.
export function model3Upgrade(vehicle: Pick<StagingTestVehicle, "id" | "url">) {
  if (vehicle.id !== "review-model-3-standard-source" || !stagingAssetsEnabled ||
      vehicle.url !== "/models/staging-evaluation/vehicles/normalized/model-3-standard-source.glb" ||
      !assetAvailable(vehicle.url)) return;
  const base = roadMetadata.get(vehicle.id);
  const donor = roadMetadata.get("review-model-3-realistic-graphics");
  if (base?.url === vehicle.url && base.size === 15382124 &&
      base.sha256 === "cdf65b2f993d67bfa09c6f299aebfdc82d5e638a51c81184260fafe58a2775ef" &&
      donor?.id === "review-model-3-realistic-graphics" && donor.size === 22854732 &&
      donor.sha256 === "ef3ae199a8ee2468f0fd45299c5f1452c217b9573f6ae4574b75abb63dc20461" &&
      donor.url === "/models/staging-evaluation/vehicles/normalized/model-3-realistic-graphics.glb" &&
      assetAvailable(donor.url)) return donor;
}
