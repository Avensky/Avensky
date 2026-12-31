import { miataBaseId, miataBaseReady } from "../../vehicles/miataBase";
import { electraReleaseReady, isPoliceElectra, touringElectraReady } from "../../vehicles/electraFleet";
import { ae86Edition } from "../../vehicles/ae86Installed";
import { bajaDetail } from "../../vehicles/tacomaBaja";
import { WRX_STI, rallyDonor } from "../../vehicles/cosmetics/wrxRallyChoice";
import { stagingCraftModels } from "../../vehicles/stagingCraftModels";
import { assetAvailable, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import type { SocialView } from "../../store/social/socialStore";
import { electraGlides, isFleetGround, normalizedRoad, roadMetadata, stagingTestVehicles, workshopTrucks } from "../../vehicles/stagingTestVehicles";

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
    ? [...stagingTestVehicles,...normalizedRoad].filter(craft => !ae86Edition(craft.id) && (craft.motion !== "ground" || isFleetGround(craft)) && assetAvailable(craft.url) && (craft.id !== miataBaseId || miataBaseReady(assetAvailable)))
    : [];
}

// Workshop pickups depart through the garage into the main room.
// Keep marina, flight and editor selectors on their own inventory.
export function availableGarageFleet() {
  if (!stagingAssetsEnabled) return [];
  return [...availableFleet(), ...workshopTrucks.filter(truck => assetAvailable(truck.url)),
    ...electraGlides.filter(bike => isPoliceElectra(bike.id)
      ? electraReleaseReady(assetAvailable) : touringElectraReady(assetAvailable))];
}

// Keep source IDs, portraits and saved references addressable. Only the
// player-facing lists retire the inspiration car on a complete release.
export function showFleetChoice(id: string, reviewId?: string | null) {
  if (ae86Edition(id)) return false;
  if (id !== "review-wrx-sti-spec-c" || id === reviewId || !stagingAssetsEnabled) return true;
  const sti = roadMetadata.get(WRX_STI), baja = roadMetadata.get("review-tacoma-baja");
  return !(sti && rallyDonor(sti.id, sti.sha256) && assetAvailable(sti.url) && baja && bajaDetail(baja));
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
