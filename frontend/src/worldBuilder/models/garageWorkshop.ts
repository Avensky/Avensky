import catalog from "../../../../avenlab-server/src/assets/models/garage-workshop.json" with { type: "json" };
import type { ModelAsset } from "./modelCatalog.ts";

export type GarageWorkshopAsset = ModelAsset & { shop_code: number };
export const garageWorkshopAssets = catalog.assets as unknown as GarageWorkshopAsset[];
export const isGarageWorkshopAsset = (id: string) => id.startsWith("garage-workshop-");

/** Furnishings have a separate nearby budget from large building shells. */
export function nearbyGarageWorkshop(candidates: readonly { id: string; distance: number }[],
  detail: "low" | "auto" | "high", active: ReadonlySet<string>) {
  const radius = detail === "low" ? 16 : 40;
  return candidates.filter(item => item.distance < radius + (active.has(item.id) ? 4 : 0))
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(0, detail === "low" ? 12 : 32).map(item => item.id);
}
