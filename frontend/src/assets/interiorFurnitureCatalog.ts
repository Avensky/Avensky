import catalog from "../../../packages/world-catalog/interior-furniture-items.json" with { type: "json" };

export type FurnitureSupport = "floor" | "surface" | "wall" | "floor-layer";
export type InteriorFurnitureItem = {
  id: string;
  worldPieceId: string;
  label: string;
  collection: string;
  sourceCatalog: string;
  source: { url: string; sha256: string };
  sizeM: [number, number, number];
  worldCollision: "measured-mesh" | "authored-proxy" | "intentional-none";
  support: FurnitureSupport;
  garage: { code: number; reason?: never } | { code?: never; reason: string };
};

// Source-safe metadata only: no collider payload, model fetch or activation.
export const interiorFurnitureItems = catalog.items as InteriorFurnitureItem[];
export const garageInteriorFurniture = interiorFurnitureItems.filter(
  (item): item is InteriorFurnitureItem & { garage: { code: number } } => item.garage.code !== undefined,
);
