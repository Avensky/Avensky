import fit from "../../../../avenlab-server/src/assets/models/times-square.json" with { type: "json" };
import type { V3 } from "../document/layoutDocument.ts";
import type { ModelAsset } from "./modelCatalog.ts";

export type CityBuilding = { id: string; label: string; min: V3; max: V3 };
export const timesSquareFit = fit as unknown as {
  source: { origin: V3; scale: number; size: V3; rawSize: V3; url: string; sha256: string };
  streetY: number;
  assets: ModelAsset[];
  placements: { asset: string; position: V3 }[];
  buildings: CityBuilding[];
};
export const fittedCityModels = new Map(timesSquareFit.assets.map(asset => [asset.id, asset]));
export const fittedCityBuildings = new Map(timesSquareFit.buildings.map(building => [building.id, building]));
