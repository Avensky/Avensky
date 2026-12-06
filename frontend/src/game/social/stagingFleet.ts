import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import type { SocialView } from "../../store/social/socialStore";
import { isFleetTruck, stagingTestVehicles } from "../../vehicles/stagingTestVehicles";

export function currentStagingMarina(view?: SocialView | null) {
  if (!stagingAssetsEnabled) return undefined;
  return view?.worlds.find(world => world.id === view.current_world_id && world.staging_marina);
}

export function availableFleet() {
  return stagingAssetsEnabled
    ? stagingTestVehicles.filter(craft => (craft.motion !== "ground" || isFleetTruck(craft)) && assetAvailable(craft.url))
    : [];
}
