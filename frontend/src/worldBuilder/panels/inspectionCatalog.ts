import type { LayoutObject, V3 } from "../document/layoutDocument.ts";
import type { ModelAsset } from "../models/modelCatalog.ts";
import { interiorFurnitureItems } from "../../assets/interiorFurnitureCatalog.ts";

export const MALL_PREVIEW_PIECE = "prefab-shopping-mall-galleria";
export type InspectionModel = {
  url: string;
  label: string;
  family: string;
  lod?: number;
  placement?: { id: string; size?: number[] };
  credit?: { author: string; source: string; license: string; licenseUrl: string; changes: string };
};
type EntryDetails = {
  id: string;
  label: string;
  category: string;
  collection: string;
  description: string;
  available: boolean;
  size?: readonly number[];
};
export type InspectionEntry = EntryDetails & (
  | { kind: "prefab"; asset: ModelAsset }
  | { kind: "model"; variants: InspectionModel[] }
);

function prefabDetails(asset: ModelAsset): Pick<EntryDetails, "category" | "description" | "label"> | undefined {
  if (asset.id === "shopping-mall-galleria") return {
    label: "Shopping mall", category: "Buildings",
    description: "Two floors of shops, a food court and escalators, with the surrounding plaza. Zoom toward a shop to inspect its interior.",
  };
  const furniture = interiorFurnitureItems.find(item => item.id === asset.id);
  if (furniture) return {
    label: asset.label.replace(/^Gray House /, ""), category: "Furniture",
    description: furniture.collection + " furniture at its authored size. " +
      (furniture.worldCollision === "authored-proxy" ? "Collision uses a simple body shape; openings are not fully represented. " :
        furniture.worldCollision === "intentional-none" ? "Decorative surface without its own collision. " : "") +
      (furniture.garage.reason ?? "Also supports placement on the personal garage floor when its model is installed."),
  };
  if (asset.id.startsWith("garage-workshop-")) return {
    label: asset.label, category: "Furniture",
    description: "An individual garage workshop prop. Collision uses a conservative solid bounding box; openings are not represented.",
  };
  if (asset.id.startsWith("loft13-")) return {
    label: asset.label, category: asset.category === "props" ? "Furniture" : "Interiors",
    description: "An individual piece from Loft Interior 13, shown at its authored size.",
  };
  if (asset.id.startsWith("commercial-")) return {
    label: asset.label, category: "Buildings",
    description: "A building from " + (asset.collection ?? "the commercial collection") + ". Inspect its exterior and structural surfaces.",
  };
  if (asset.id.startsWith("lsp-")) return {
    label: asset.label.replace(/ · original$/, ""), category: "Piers",
    description: "A measured pier module with its deck, rails and supports.",
  };
  if (asset.id === "selection_garage") return {
    label: "Garage", category: "Interiors",
    description: "The garage used by the character and vehicle menus.",
  };
  // Local imports and unreviewed catalog families do not become downloadable
  // inspection models just because they have a placement definition.
  return undefined;
}

function modelCategory(model: InspectionModel) {
  return model.family === "Animated trees" ? "Trees" : model.family;
}

/** Metadata only: listing or filtering entries never starts a model request. */
export function inspectionCatalog(assets: readonly ModelAsset[], models: readonly InspectionModel[],
  available: (url: string) => boolean, mallAvailable: boolean): InspectionEntry[] {
  const prefabs: InspectionEntry[] = assets.flatMap(asset => {
    const details = prefabDetails(asset);
    if (!details || !asset.lods[0]?.url.startsWith("/models/")) return [];
    return [{ kind: "prefab" as const, id: "prefab-" + asset.id, asset, ...details,
      collection: asset.collection ?? "World models", size: asset.size,
      available: asset.id === "shopping-mall-galleria" ? mallAvailable : available(asset.lods[0].url) }];
  });
  const priority = (entry: InspectionEntry) => entry.id === MALL_PREVIEW_PIECE ? 0
    : entry.id.startsWith("prefab-gray-house-") ? 1 : 2;
  prefabs.sort((a, b) => priority(a) - priority(b) || a.category.localeCompare(b.category) || a.label.localeCompare(b.label));
  const grouped = new Map<string, InspectionModel[]>();
  for (const model of models) {
    // The mall is a streamed prefab, never a standalone shell GLB preview.
    if (model.url.startsWith("/models/world/shopping-mall/")) continue;
    const key = model.family + ":" + (model.placement?.id ?? model.label);
    const variants = grouped.get(key) ?? [];
    if (!variants.some(variant => variant.url === model.url && variant.lod === model.lod)) variants.push(model);
    grouped.set(key, variants);
  }
  const standalone: InspectionEntry[] = [...grouped].map(([key, variants]) => {
    variants.sort((a, b) => (a.lod ?? 0) - (b.lod ?? 0));
    const model = variants[0], category = modelCategory(model);
    return { kind: "model", id: "model:" + key, variants, label: model.label,
      category, collection: model.family, size: model.placement?.size,
      description: category === "Trees" ? "Inspect the tree's shape, foliage and available motion."
        : category === "City backdrops" ? "A complete city backdrop. Select a building in the preview to inspect its measured dimensions."
        : "Inspect the model's shape and materials from any angle.",
      available: variants.some(variant => available(variant.url)) };
  });
  return [...prefabs, ...standalone];
}

export function filterInspectionEntries(entries: readonly InspectionEntry[], category: string, query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(entry => (category === "All items" || entry.category === category)
    && words.every(word => `${entry.label} ${entry.category} ${entry.collection} ${entry.description}`.toLocaleLowerCase().includes(word)));
}

/** A fresh local render value; it is never inserted into an editor document. */
export function inspectionObject(asset: ModelAsset, cutaway = false): LayoutObject {
  return {
    id: "inspection-preview", name: asset.label, piece: "prefab-" + asset.id,
    position: [0, 0, 0], size: [...asset.size] as V3, yaw: 0, color: "#50769b",
    locked: false, solid: asset.solid !== false, parts: [],
    model: { asset: asset.id, source_sha256: asset.lods[0].sha256,
      visible: { floor: true, walls: true, roof: !cutaway, details: true },
      collision: { floor: true, walls: true, roof: true } },
  };
}

export function inspectionDimensions(size: readonly number[] | undefined) {
  if (!size || size.length !== 3 || !size.every(n => Number.isFinite(n) && n >= 0)) return undefined;
  const format = (n: number) => n.toLocaleString("en", {maximumFractionDigits: 2});
  return `${format(size[0])} m wide × ${format(size[2])} m deep × ${format(size[1])} m high`;
}
