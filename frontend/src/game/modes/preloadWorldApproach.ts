import { useLoader } from "@react-three/fiber";
import { GarageGLTFLoader } from "../../worldBuilder/models/garageLoader";
import { roomModelUrl } from "../../worldBuilder/models/roomModels";
import { useAssetGLTF } from "../../assets/useAssetGLTF";
import { assetAvailable } from "../../assets/runtimeAssets";
import { useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { MapSnapshot } from "../../store/world/worldStore";
import { useEditorPreferences } from "../../worldBuilder/state/editorPreferences";
import { roadAsset } from "../../worldBuilder/roads/roadCatalog";
import { HARBOR_FACADES } from "../../world/props/HarborStructures";

/** Warm a bounded set of the arriving map's live assets in the same GLTF cache
 * used by RoadModel and HarborBuildingLods. More distant detail still streams. */
export function preloadWorldApproach(map: MapSnapshot) {
  const { cityQuality, environmentMode } = useRenderSettingsStore.getState();
  if (environmentMode !== "glb" && environmentMode !== "hybrid" && !(map.map_id === "harbor_gate" && environmentMode === "collider")) return;
  const detail = useEditorPreferences.getState().detail;
  const urls = new Set<string>();
  for (const item of map.authored_layout?.objects ?? []) {
    // Facade bakes are optional in a staging release. Gameplay already has
    // authored scenery fallbacks; warming that art must not reject a valid room.
    if (item.piece === "coastal-building" && assetAvailable(HARBOR_FACADES)) urls.add(HARBOR_FACADES);
    const road = item.road?.asset ?? (item.piece === "coastal-road"
      ? (Math.min(item.size[0], item.size[2]) >= 12 ? "road_wide" : "road_narrow") : undefined);
    if (road) {
      const lod = item.road?.lod;
      const automatic = typeof lod === "number" ? lod : cityQuality === "fast" ? 1 : 0;
      const level = detail === "low" ? 2 : detail === "high" ? 0 : automatic;
      const url = roadAsset(road)?.lods[level]?.url;
      if (url && assetAvailable(url)) urls.add(url);
    }
    if (urls.size >= 3) break;
  }
  for (const url of urls) useAssetGLTF.preload(url, "/draco/");
}

// Start the same cached request used by RoomModelVisual while the garage
// still covers the world. The house is large, so never fetch it for IB.
export function preloadDepartureHome(map: MapSnapshot, origin: string) {
  if (map.map_id !== "binational_practice" || (origin !== "family_garage" && origin !== "logan_home")) return;
  const { environmentMode } = useRenderSettingsStore.getState();
  if (environmentMode !== "glb" && environmentMode !== "hybrid") return;
  for (const item of map.authored_layout?.objects ?? []) {
    if (item.model?.asset !== "logan-home-05") continue;
    const url = roomModelUrl(item);
    if (url) {
      useLoader.preload(GarageGLTFLoader, url);
      return;
    }
  }
}
