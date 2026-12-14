import catalog from "../../../../avenlab-server/src/assets/models/garage-workshop.json" with { type: "json" };
import type { ShopModel } from "./garageShop.ts";

// The garage keeps its existing numeric codes and saved shop-code-copy IDs.
// Labels, sizes, roots and source revisions now share the world catalog.
const categories = new Map<string, ShopModel[]>();
for (const asset of catalog.assets) {
  const models = categories.get(asset.shop_category) ?? [];
  models.push({ code: asset.shop_code, label: asset.label, node: asset.source_node,
    size: asset.size as ShopModel["size"], url: asset.lods[0].url });
  categories.set(asset.shop_category, models);
}
export const workshopPropCategories = [...categories].map(([label, models]) => ({ label, models }));
