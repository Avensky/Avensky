import { assetAvailable, assetUrl, stagingAssetsEnabled } from "../../assets/runtimeAssets";
import { chunkKey, cityEnvironmentMode, useRenderSettingsStore } from "../../store/presentation/renderSettingsStore";
import type { MapSnapshot } from "../../store/world/worldStore";
import type { LayoutObject } from "../document/layoutDocument";

// The native room keeps its collider definitions on the server. These locked
// placements have metre-scale GLBs with local origin zero, outside the editor
// catalog. Never turn a model ID or a URL supplied by a placement into a fetch.
const visuals = new Map([
  ["i5-sweetwater-river-parapet", {
    path: "/models/world/I5-Sweetwater-River-Parapet.glb",
    sha256: "879f8ecf25b1eaa566bf8a336b5d7c32afdffabd99a8825d3d5144e3d81573b0",
    nearOnly: false,
  }],
  ["silver-strand-park-undercrossing-57-0332l", {
    path: "/models/world/Silver-Strand-State-Park-Undercrossing.glb",
    sha256: "e4865774ba88a76d2040563b632bcbaa42a3e5d7dc50a5b4170c82b493e121f7",
    nearOnly: false,
  }],
  ["logan-home-05", {
    path: "/models/world/logan-home-05.glb",
    sha256: "3185d7834012a0dc46cd59d9f464add5decca023c910741d0bd46ef0e9da8650",
    nearOnly: true,
  }],
]);

export function roomModelUrl(item: LayoutObject, proxy = false) {
  if (!stagingAssetsEnabled || !item.locked || !item.model) return;
  const visual = visuals.get(item.model.asset);
  if (!visual || visual.sha256 !== item.model.source_sha256 || (proxy && visual.nearOnly)) return;
  if (assetAvailable(visual.path)) return assetUrl(visual.path);
}

// Match CityScene's effective mode. A new profile stores "collider" even
// though a first regional arrival draws the authored GLBs.
export function departureHomeUrl(map: MapSnapshot, origin: string, settings = useRenderSettingsStore.getState()) {
  if (map.map_id !== "binational_practice" || (origin !== "family_garage" && origin !== "logan_home")) return;
  const [x, z] = map.layout.kind === "fixed_grid" ? map.layout.origin : [0, 0];
  const mode = settings.chunkOverrides[chunkKey(x, z)] ?? cityEnvironmentMode(map.map_id, settings);
  if (mode !== "glb" && mode !== "hybrid") return;
  for (const item of map.authored_layout?.objects ?? []) {
    if (item.model?.asset !== "logan-home-05") continue;
    const url = roomModelUrl(item);
    if (url) return url;
  }
}
