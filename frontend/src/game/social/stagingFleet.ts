import { stagingCraftModels } from "../../vehicles/stagingCraftModels";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import type { SocialView } from "../../store/social/socialStore";
import { isFleetGround, normalizedRoad, stagingTestVehicles } from "../../vehicles/stagingTestVehicles";

export function currentStagingMarina(view?: SocialView | null) {
  if (!stagingAssetsEnabled) return undefined;
  return view?.worlds.find(world => world.id === view.current_world_id && world.staging_marina);
}

export function currentFleetWorld(view?: SocialView | null) {
  if (!stagingAssetsEnabled) return undefined;
  return view?.worlds.find(world=>world.id===view.current_world_id && (world.staging_marina || world.regional_flight));
}

export function availableFleet() {
  return stagingAssetsEnabled
    ? [...stagingTestVehicles,...normalizedRoad].filter(craft => (craft.motion !== "ground" || isFleetGround(craft)) && assetAvailable(craft.url))
    : [];
}

export function availableMarinaPreviews() {
  if (!stagingAssetsEnabled) return [];
  return stagingCraftModels.flatMap(({ placement, label, urls }) => {
    if (!urls || !placement.id.startsWith("stage-marina-")) return [];
    const [helm, dock, distant] = urls;
    const url = [dock, helm, distant].find(path => path && assetAvailable(path));
    return url ? [{ id: placement.id, label, url }] : [];
  });
}

export type MarinaPreview = ReturnType<typeof availableMarinaPreviews>[number];
