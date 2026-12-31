import grayHouse from "../../../../avenlab-server/src/assets/models/gray-house.json" with { type: "json" };
import threeCities from "../../../../avenlab-server/src/assets/models/tricity-buildings.json" with { type: "json" };
import transport from "../../../../avenlab-server/src/assets/models/transport.json" with { type: "json" };
import data from "../../../../avenlab-server/src/assets/models/placement-colliders.json" with { type: "json" };
import commercialBuildings from "../../../../avenlab-server/src/assets/models/commercial-buildings.json" with { type: "json" };
import landingStagePier from "../../../../avenlab-server/src/assets/models/landing-stage-pier.json" with { type: "json" };
import { modernHouse16Assets } from "./modernHouse16.ts";
import { loftInterior13Assets } from "./loftInterior13.ts";
import { cornerHotelAccessAssets } from "./cornerHotelAccess.ts";
import { garageWorkshopAssets } from "./garageWorkshop.ts";
import { fittedCityModels } from "./timesSquareFit.mjs";
import type { Bounds, Vec3 } from "../roadKit/roadKitCore.ts";
import type { ModelRole } from "./modelRoles.ts";
import { shoppingMallAssets } from "./shoppingMallCatalog.ts";
export type ModelMask = {
  floor: boolean;
  walls: boolean;
  roof: boolean;
  details: boolean;
};
export type ModelPlacement = {
  asset: string;
  source_sha256: string;
  visible: ModelMask;
  collision: { floor: boolean; walls: boolean; roof: boolean };
};
export type ModelAsset = {
  id: string;
  label: string;
  solid?: boolean;
  paths?: {width:number; points:Vec3[]}[];
  category?: "structures" | "buildings" | "garages" | "roads" | "road-rails" | "tunnels" | "props" | "city-props" | "greenery" | "prefabs";
  collection?: string;
  source?: string;
  source_node?: string;
  normalization?: "named-node-bounds";
  /** Only trusted catalog entries opt into exported avenskyRole mesh extras. */
  render_roles?: "mesh-extras";
  collision_kind?: "measured-mesh" | "authored-proxy";
  fallbackAsset?: string;
  description?: string;
  lods: { url: string; sha256: string; lod: number }[];
  source_scale: number;
  origin: Vec3;
  size: Vec3;
  bounds: Bounds;
  colliders: {
    role: "floor" | "walls" | "roof";
    vertices: Vec3[];
    indices: [number, number, number][];
  }[];
};
export const transportAssets = transport.assets as unknown as ModelAsset[];
export const MODEL_ASSETS = [
  ...(data.assets as unknown as ModelAsset[]),
  ...(commercialBuildings.assets as unknown as ModelAsset[]),
  ...(threeCities.assets as unknown as ModelAsset[]),
  ...transportAssets,
  ...(landingStagePier.assets as unknown as ModelAsset[]),
  ...loftInterior13Assets,
  ...modernHouse16Assets,
  ...cornerHotelAccessAssets,
  ...(grayHouse.assets as unknown as ModelAsset[]),
  ...garageWorkshopAssets,
  ...shoppingMallAssets,
];
const modelsById = new Map(MODEL_ASSETS.map((asset) => [asset.id, asset]));
// The Times Square project carries its fitted surfaces with the full scene.
// Its locked survey objects are not independent placeable art assets.
export const modelAsset = (id: string) => modelsById.get(id) ?? fittedCityModels.get(id);
export const newModel = (asset: ModelAsset): ModelPlacement => ({
  asset: asset.id,
  source_sha256: asset.lods[0].sha256,
  visible: { floor: true, walls: true, roof: true, details: true },
  collision: { floor: true, walls: true, roof: true },
});
export function validateModel(value: unknown): asserts value is ModelPlacement {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid prefab");
  const m = value as ModelPlacement,
    a = modelAsset(m.asset);
  if (!a || m.source_sha256 !== a.lods[0].sha256)
    throw Error("Prefab asset revision does not match its collision catalog");
  if (!m.visible || !m.collision) throw Error("Invalid prefab surface masks");
  for (const key of ["floor", "walls", "roof", "details"] as const)
    if (typeof m.visible[key] !== "boolean")
      throw Error("Invalid prefab visibility");
  for (const key of ["floor", "walls", "roof"] as const)
    if (typeof m.collision[key] !== "boolean")
      throw Error("Invalid prefab collision");
}
export function modelVisible(role: ModelRole, m: ModelPlacement) {
  if (role === "omit") return false;
  if (role === "floor-detail") return m.visible.floor && m.visible.details;
  if (role === "roof-detail") return m.visible.roof && m.visible.details;
  return m.visible[role];
}
export const modelSolid = (
  role: "floor" | "walls" | "roof",
  m: ModelPlacement,
) => m.visible[role] && m.collision[role];
