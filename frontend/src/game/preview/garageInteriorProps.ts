import { garageInteriorFurniture } from "../../assets/interiorFurnitureCatalog.ts";
import type { ShopModel } from "./garageShop.ts";

const groups = new Map<string, ShopModel[]>();
for (const item of garageInteriorFurniture) {
  const models = groups.get(item.collection) ?? [];
  models.push({ code: item.garage.code, label: item.label, size: item.sizeM,
    url: item.source.url, normalization: "authored-meters" });
  groups.set(item.collection, models);
}
export const interiorPropCategories = [...groups].map(([label, models]) => ({ label, models }));
