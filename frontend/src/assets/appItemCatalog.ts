import { garageCategories, shopModels, type ShopModel } from "../game/preview/garageShop.ts";
import { GARAGE_PROP_IDS, GARAGE_PROP_LABELS } from "../game/preview/garageServiceLayout.ts";
import { PIECES, type Piece } from "../worldBuilder/document/layoutDocument.ts";
import { kitAsset } from "../worldBuilder/mapKit/catalog.ts";
import { garageWorkshopAssets } from "../worldBuilder/models/garageWorkshop.ts";
import { modelAsset } from "../worldBuilder/models/modelCatalog.ts";
import { SHOPPING_MALL_ID, shoppingMallDescriptor } from "../worldBuilder/models/shoppingMallCatalog.ts";
import { cornerHotelDescriptor, cornerHotelRequiredModels, isCornerHotelAccessAsset } from "../worldBuilder/models/cornerHotelAccess.ts";
import { stagingSceneryFor } from "../worldBuilder/props/stagingScenery.ts";
import { streetProp } from "../worldBuilder/props/streetPropCatalog.ts";
import { searchWorldProps } from "../worldBuilder/props/worldPropCatalog.ts";
import { roadAsset } from "../worldBuilder/roads/roadCatalog.ts";
import { vehicleAsset } from "../worldBuilder/vehicles/vehicleCatalog.ts";
import { SURFACE_FINISH_CATALOG, type SurfaceFinishTarget } from "./surfaceFinishCatalog.ts";
import { garageInteriorFurniture, interiorFurnitureItems, type FurnitureSupport } from "./interiorFurnitureCatalog.ts";

export type ItemContext = "world-layout" | "personal-garage";
export type ItemCollision = "measured-mesh" | "authored-proxy" | "authored-parts" | "private-catalog" | "placement-footprint" | "inherit-host" | "intentional-none" | "missing";
export type ItemBinding = {
  context: ItemContext;
  /** The existing saved identifier, never a replacement save schema. */
  reference: string;
  collision: ItemCollision;
};
export type AppItem = {
  id: string;
  aliases?: string[];
  label: string;
  kind: "object" | "finish";
  collection: string;
  category: string;
  artId: string;
  sizeM?: readonly number[];
  placementSupport?: FurnitureSupport;
  unsupportedContexts?: Partial<Record<ItemContext, string>>;
  bindings: ItemBinding[];
  requiredAssets: string[];
  optionalAssets: string[];
  /** Each group needs at least one installed alternative, as the renderer does. */
  alternativeAssets?: string[][];
  /** Declared dependencies are engineering metadata, not a visual acceptance. */
  dependencyStatus: "declared" | "unverified";
  localPack: boolean;
  privateCollision?: { sha256: string; url: string; active: boolean };
  targets?: readonly SurfaceFinishTarget[];
};

// External URIs read from the committed open-art garage glTF documents. Keep
// these explicit: an installed JSON file alone does not provide its geometry.
const garageGltfDependencies: Readonly<Record<string, readonly string[]>> = {
  "/open-art/garage/metal-tool-chest/metal-tool-chest.gltf": [
    "geometry-188eaa04a752.bin", "map-cb27e9a1411e.jpg", "map-38218d81a4bf.jpg", "map-9274739c262d.jpg",
  ],
  "/open-art/garage/metal-shelf/metal-shelf.gltf": [
    "geometry-8a45396aeb69.bin", "map-0181e720bd81.jpg", "map-4109ec3386e1.jpg",
  ],
  "/open-art/garage/service-tire/service-tire.gltf": [
    "geometry-ae0caca43fe7.bin", "map-90542e3e664f.jpg", "map-0bc868e4b74a.jpg", "map-3f1f738ccfbc.jpg",
  ],
};
type Dependencies = Pick<AppItem, "requiredAssets" | "optionalAssets" | "alternativeAssets" | "dependencyStatus">;
function dependencies(required: readonly string[], optional: readonly string[] = [], alternatives: string[][] = []): Dependencies {
  const requiredAssets = [...required];
  let dependencyStatus: Dependencies["dependencyStatus"] = "declared";
  for (const url of required) {
    if (!url.endsWith(".gltf")) continue;
    const resources = garageGltfDependencies[url];
    if (resources) requiredAssets.push(...resources.map(uri => url.slice(0, url.lastIndexOf("/") + 1) + uri));
    else dependencyStatus = "unverified";
  }
  // No renderer currently declares a glTF alternative group. Refuse to infer
  // a future external-resource closure from an unchecked filename.
  if (alternatives.some(group => group.some(url => url.endsWith(".gltf")))) dependencyStatus = "unverified";
  return { requiredAssets: [...new Set(requiredAssets)], optionalAssets: [...new Set(optional)],
    ...(alternatives.length ? { alternativeAssets: alternatives } : {}), dependencyStatus };
}

/** Source catalog only. Constructing/searching it never loads a model or texture. */
function pieceDependencies(piece: Piece): Dependencies {
  if (piece.model && isCornerHotelAccessAsset(piece.model.asset)) {
    // Runtime admission hydrates the three structural definitions together and
    // requires the complete furnished kit. Keep that same private dependency
    // boundary in the shared inventory without embedding source triangles.
    return dependencies([...cornerHotelRequiredModels.map(asset => asset.lods[0].url),
      ...(cornerHotelDescriptor.collision ? [cornerHotelDescriptor.collision.url] : [])]);
  }
  if (piece.model?.asset === SHOPPING_MALL_ID) {
    const asset = shoppingMallDescriptor.assets[0];
    return dependencies(asset ? [...asset.chunks.map(chunk => chunk.url), ...asset.textures.map(texture => texture.url),
      ...(shoppingMallDescriptor.collision ? [shoppingMallDescriptor.collision.url] : [])] : []);
  }
  const model = piece.model && modelAsset(piece.model.asset);
  const road = piece.road && roadAsset(piece.road.asset);
  if (model) return dependencies([model.lods.find(lod => lod.lod === 0)!.url], model.lods.filter(lod => lod.lod !== 0).map(lod => lod.url));
  if (road) return dependencies(road.lods.map(lod => lod.url));
  const kit = kitAsset(piece.id);
  if (kit) return dependencies([...kit.lodFiles, kit.collisionFile].filter(Boolean).map(file => "/models/roads/" + file));
  const stage = stagingSceneryFor(piece.id);
  if (stage) return dependencies([], [], stage.urls.length ? [[...stage.urls]] : []);
  const street = streetProp(piece.id);
  if (street) return dependencies(street.source ? [street.source] : []);
  const vehicle = piece.vehicle && vehicleAsset(piece.vehicle.asset);
  return dependencies(vehicle ? [vehicle.url] : []);
}

function shopEntry(model: ShopModel, collection: string): AppItem {
  return {
    id: "garage-shop:" + model.code, label: model.label, kind: "object", collection,
    category: "garage-props", artId: (model.displayLift ? "garage-display-lift:" : "mesh:") + model.url + "#" + (model.node ?? "scene"),
    sizeM: model.size,
    bindings: [{ context: "personal-garage", reference: String(model.code), collision: "placement-footprint" }],
    ...dependencies([model.url]), localPack: false,
  };
}

function buildCatalog(): AppItem[] {
  const pieces = new Map(PIECES.map(piece => [piece.id, piece]));
  const workshop = new Map(garageWorkshopAssets.map(asset => ["prefab-" + asset.id, asset.shop_code]));
  const interiors = new Map(interiorFurnitureItems.map(item => [item.worldPieceId, item]));
  const sharedShopCodes = new Set([...workshop.values(), ...garageInteriorFurniture.map(item => item.garage.code)]);
  const objects: AppItem[] = searchWorldProps("").map(prop => {
    const piece = pieces.get(prop.id)!;
    const privateDescriptor = piece.model?.asset === SHOPPING_MALL_ID ? shoppingMallDescriptor
      : piece.model && isCornerHotelAccessAsset(piece.model.asset) ? cornerHotelDescriptor : null;
    const privateCollision = privateDescriptor?.collision ? {
      sha256: privateDescriptor.collision.sha256, url: privateDescriptor.collision.url, active: privateDescriptor.ready,
    } : undefined;
    const bindings: ItemBinding[] = [{ context: "world-layout", reference: piece.id,
      collision: piece.solid === false ? "intentional-none" : privateCollision ? "private-catalog" : prop.collision === "none" ? "missing" : prop.collision }];
    const interior = interiors.get(piece.id);
    const shopCode = workshop.get(piece.id) ?? interior?.garage.code;
    if (shopCode !== undefined) bindings.push({ context: "personal-garage", reference: String(shopCode), collision: "placement-footprint" });
    return { id: prop.id, ...(shopCode !== undefined ? { aliases: ["garage-shop:" + shopCode] } : {}),
      label: prop.sourceLabel, kind: "object", collection: prop.collection,
      category: prop.category, artId: prop.artId, sizeM: prop.sizeM, bindings,
      ...(interior ? { placementSupport: interior.support,
        ...(interior.garage.reason ? { unsupportedContexts: { "personal-garage": interior.garage.reason } } : {}) } : {}),
      ...pieceDependencies(piece), localPack: prop.delivery === "local-pack",
      ...(privateCollision ? { privateCollision } : {}) };
  });
  for (const group of garageCategories) for (const model of group.models) {
    if (sharedShopCodes.has(model.code)) continue;
    const entry = shopEntry(model, group.label);
    // Only combine an exact source/node and authored-size match. Preserve both
    // original save bindings and distinct collision contracts. Composite lifts
    // have their own identity and cannot collapse into a parked vehicle.
    const same = objects.filter(candidate => candidate.artId === entry.artId && candidate.sizeM?.every((size, i) => size === entry.sizeM?.[i]));
    if (same.length === 1) {
      same[0].bindings.push(...entry.bindings);
      same[0].aliases = [...(same[0].aliases ?? []), entry.id];
    } else objects.push(entry);
  }
  // These are the six existing station/layout anchors. Their optional visual
  // replacements are separate cataloged shop items, not a new saved anchor ID.
  for (const id of GARAGE_PROP_IDS) objects.push({
    id: "garage-fixture:" + id, label: GARAGE_PROP_LABELS[id], kind: "object",
    collection: "Garage stations", category: "garage-fixtures", artId: "garage-fixture:" + id,
    bindings: [{ context: "personal-garage", reference: id, collision: "placement-footprint" }],
    ...dependencies([]), localPack: false,
  });
  const finishes: AppItem[] = SURFACE_FINISH_CATALOG.map(finish => ({
    id: "finish:" + finish.id, label: finish.label, kind: "finish", collection: "Surface finishes",
    category: "finishes", artId: "finish:" + finish.id, targets: finish.targets,
    bindings: finish.contexts.map(context => ({ context, reference: finish.garage?.savedValue ?? finish.id, collision: finish.collision })),
    ...dependencies([], finish.texture ? [finish.texture.path] : []), localPack: false,
  }));
  return [...objects, ...finishes].sort((a, b) => a.id.localeCompare(b.id, "en"));
}

let cached: AppItem[] | undefined;
export const appItemCatalog = (): readonly AppItem[] => cached ??= buildCatalog();
export const appItem = (id: string): AppItem | undefined => appItemCatalog().find(item => item.id === id || item.aliases?.includes(id));
export function searchAppItems(query: string, options: { context?: ItemContext; kind?: AppItem["kind"]; target?: SurfaceFinishTarget } = {}) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return appItemCatalog().filter(item => (!options.context || item.bindings.some(binding => binding.context === options.context))
    && (!options.kind || item.kind === options.kind)
    && (!options.target || item.targets?.includes(options.target))
    && terms.every(term => `${item.id} ${(item.aliases ?? []).join(" ")} ${item.label} ${item.collection} ${item.category}`.toLowerCase().includes(term)));
}

export type ItemAvailability = "available" | "unsupported-context" | "needs-collider" | "needs-local-pack" | "missing-assets" | "delivery-unverified" | "activation-pending" | "collision-unverified" | "dependencies-unverified";
/** Registration and delivery are independent. Supply an installed-release
 * predicate to establish declared file availability; omitting it never approves
 * bytes. Available is not visual, contact, multiplayer or device acceptance. */
export function appItemAvailability(item: AppItem, context: ItemContext, options: {
  hasAsset?: (url: string) => boolean;
  installedLocalPieces?: ReadonlySet<string>;
  verifiedCollisionHashes?: ReadonlySet<string>;
  target?: SurfaceFinishTarget;
} = {}): { status: ItemAvailability; missingAssets: string[]; collision?: ItemCollision; reason?: string } {
  const binding = item.bindings.find(candidate => candidate.context === context);
  if (!binding || (options.target && !item.targets?.includes(options.target))) return {
    status: "unsupported-context", missingAssets: [],
    ...(item.unsupportedContexts?.[context] ? { reason: item.unsupportedContexts[context] } : {}),
  };
  const collision = binding.collision;
  if (collision === "missing") return { status: "needs-collider", missingAssets: [], collision };
  if (item.privateCollision && !item.privateCollision.active) return { status: "activation-pending", missingAssets: [], collision };
  if (item.localPack && !options.installedLocalPieces?.has(binding.reference)) return { status: "needs-local-pack", missingAssets: [], collision };
  if (item.dependencyStatus !== "declared") return { status: "dependencies-unverified", missingAssets: [], collision };
  const paths = item.requiredAssets.filter(path => !path.startsWith("local:"));
  const alternatives = item.alternativeAssets ?? [];
  if ((paths.length || alternatives.length) && !options.hasAsset) return { status: "delivery-unverified", missingAssets: [], collision };
  const missingAssets = [...paths.filter(path => !options.hasAsset!(path)),
    ...alternatives.filter(group => !group.some(path => options.hasAsset!(path))).flat()];
  if (missingAssets.length) return { status: "missing-assets", missingAssets, collision };
  if (item.privateCollision && !options.verifiedCollisionHashes?.has(item.privateCollision.sha256)) return { status: "collision-unverified", missingAssets: [], collision };
  return { status: "available", missingAssets: [], collision };
}

/** Catalog coverage and contract checks, not a visual or runtime acceptance. */
export function auditAppItemCatalog() {
  const entries = appItemCatalog(), issues: { id: string; issue: string }[] = [];
  const identities = new Set<string>(), bindings = new Set<string>(), aliases = new Set<string>();
  for (const entry of entries) {
    if (identities.has(entry.id)) issues.push({ id: entry.id, issue: "duplicate-id" });
    identities.add(entry.id);
    for (const alias of entry.aliases ?? []) {
      if (aliases.has(alias) || entries.some(candidate => candidate.id === alias)) issues.push({ id: entry.id, issue: "duplicate-alias" });
      aliases.add(alias);
    }
    if (!entry.label || !entry.artId || !entry.bindings.length) issues.push({ id: entry.id, issue: "incomplete-record" });
    if (entry.sizeM && (entry.sizeM.length !== 3 || !entry.sizeM.every(value => Number.isFinite(value) && value > 0))) issues.push({ id: entry.id, issue: "invalid-size" });
    if ([...entry.requiredAssets, ...entry.optionalAssets, ...(entry.alternativeAssets ?? []).flat()]
      .some(path => typeof path !== "string" || !path.length || !(path.startsWith("/") || path.startsWith("local:"))))
      issues.push({ id: entry.id, issue: "invalid-asset-path" });
    if (entry.alternativeAssets?.some(group => !group.length)) issues.push({ id: entry.id, issue: "empty-asset-alternatives" });
    if (entry.dependencyStatus !== "declared") issues.push({ id: entry.id, issue: "unverified-dependencies" });
    for (const binding of entry.bindings) {
      const key = entry.kind + ":" + binding.context + ":" + binding.reference;
      if (bindings.has(key)) issues.push({ id: entry.id, issue: "duplicate-context-binding" });
      bindings.add(key);
      if (binding.collision === "missing") issues.push({ id: entry.id, issue: "missing-collider" });
      if (entry.kind === "finish" && binding.collision !== "inherit-host") issues.push({ id: entry.id, issue: "finish-adds-collider" });
      if (entry.unsupportedContexts?.[binding.context]) issues.push({ id: entry.id, issue: "contradictory-context-support" });
    }
  }
  const world = entries.filter(entry => entry.kind === "object" && entry.bindings.some(binding => binding.context === "world-layout"));
  const garageCodes = new Set(entries.flatMap(entry => entry.kind === "object" ? entry.bindings.filter(binding => binding.context === "personal-garage" && /^\d+$/.test(binding.reference)).map(binding => Number(binding.reference)) : []));
  if (world.length !== PIECES.length) issues.push({ id: "world-layout", issue: "incomplete-world-coverage" });
  if (garageCodes.size !== shopModels.size || [...shopModels.keys()].some(code => !garageCodes.has(code))) issues.push({ id: "personal-garage", issue: "incomplete-shop-coverage" });
  return { schemaVersion: 1, counts: { entries: entries.length, worldObjects: world.length, garageShopItems: garageCodes.size,
    garageFixtures: GARAGE_PROP_IDS.length, finishes: SURFACE_FINISH_CATALOG.length,
    sharedWorkshopItems: garageWorkshopAssets.length,
    sharedInteriorFurnitureItems: garageInteriorFurniture.length,
    restrictedInteriorFurnitureItems: interiorFurnitureItems.length - garageInteriorFurniture.length,
    sharedSourceItems: world.filter(entry => entry.bindings.some(binding => binding.context === "personal-garage")).length - garageWorkshopAssets.length }, issues };
}
