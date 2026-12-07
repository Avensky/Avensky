import type { V3 } from "../document/layoutDocument.ts";
import type { ModelAsset } from "./modelCatalog.ts";

export type CityBuilding = { id: string; label: string; min: V3; max: V3 };
export declare const timesSquareFit: {
  source: { origin: V3; scale: number; size: V3; rawSize: V3; url: string; sha256: string };
  streetY: number;
  assets: ModelAsset[];
  placements: { asset: string; position: V3 }[];
  buildings: CityBuilding[];
};
export declare const fittedCityModels: ReadonlyMap<string, ModelAsset>;
export declare const fittedCityBuildings: ReadonlyMap<string, CityBuilding>;
