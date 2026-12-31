// Run from the repository root. No LFS downloads or frontend build required.
import { existsSync, readFileSync } from "node:fs";
import { collectApprovedPrivateAssets, localAsset } from "../frontend/scripts/staging-release.mjs";
import { isAssetPath } from "../frontend/src/assets/assetPaths.ts";
import { pieceById } from "../frontend/src/worldBuilder/document/layoutDocument.ts";
import { kitAsset } from "../frontend/src/worldBuilder/mapKit/catalog.ts";
import { modelAsset } from "../frontend/src/worldBuilder/models/modelCatalog.ts";
import { SHOPPING_MALL_ID, shoppingMallDescriptor } from "../frontend/src/worldBuilder/models/shoppingMallCatalog.ts";
import { stagingSceneryFor } from "../frontend/src/worldBuilder/props/stagingScenery.ts";
import { searchWorldProps } from "../frontend/src/worldBuilder/props/worldPropCatalog.ts";
import { roadAsset } from "../frontend/src/worldBuilder/roads/roadCatalog.ts";

const read = file => JSON.parse(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
const registry = read("frontend/scripts/staging-private-asset-catalogs.json");
const registered = collectApprovedPrivateAssets(registry.map(file => {
  if (!/^(?:frontend\/scripts|packages\/wardrobe-catalog)\/[a-z0-9_.-]+\.json$/.test(file)) {
    throw Error("Unexpected private asset catalog path");
  }
  return read(file);
}));
// Exact candidate metadata can exempt unplaced definitions when their assets
// are withheld. Approved registrations always take precedence and enter the
// delivery scope; candidate metadata never satisfies a saved-world dependency.
const pending = collectApprovedPrivateAssets([
  read("frontend/scripts/staging-loft-interior-13.json"),
  read("frontend/scripts/pending-corner-hotel-access.json"),
  read("frontend/scripts/pending-modern-house-16.json"),
]);

export function installedWorldLayouts() {
  // Reuse the installed map catalog, as audit-scene-work.mjs does. Do not scan
  // archived examples or candidate scene templates as if they were live worlds.
  return read("frontend/src/store/selection/generated/maps.json").flatMap(({ id }) => {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error("Invalid installed map id");
    const map = read(`avenlab-server/src/assets/blocks/${id}_colliders.json`);
    if (map.schema_version !== 2 || map.map_id !== id) throw Error("Invalid installed map " + id);
    if (!map.authored_layout) return [];
    if (map.authored_layout.map_id !== id || !Array.isArray(map.authored_layout.objects)) {
      throw Error("Invalid installed authored layout " + id);
    }
    return [map.authored_layout];
  });
}

export function collectWorldDeliveryScope({
  approved = registered,
  pendingAssets = pending,
  layouts = installedWorldLayouts(),
  definitions = searchWorldProps(""),
  hasLocal = url => existsSync(localAsset(url)),
} = {}) {
    const files = new Map();
    const sizes = new Map();

    function include(id, source, digest, allowPending = false) {
      if (source.startsWith("local:")) return; // User-installed transport pack.
      const url = source.split(/[?#]/, 1)[0];
      if (!isAssetPath(url) || !url.endsWith(".glb")) throw Error("Invalid model path for " + id);
      const entry = approved[url];
      if (!entry) {
        if (hasLocal(url)) return; // Tracked GLB or LFS pointer.
        if (allowPending && digest !== undefined && pendingAssets[url]?.sha256 === digest) return;
        throw Error("No private registration or local model for " + id + " at " + url);
      }
      const { sha256, size } = entry;
      if (digest !== undefined && digest !== sha256) throw Error("Catalog digest mismatch for " + url);
      if (sizes.has(sha256) && sizes.get(sha256) !== size) throw Error("Conflicting sizes for " + sha256);
      sizes.set(sha256, size);
      // Keep URL aliases separate because the gateway also resolves named objects.
      if (!files.has(url)) files.set(url, { url, sha256, size, items: new Set() });
      files.get(url).items.add(id);
    }

    function includeModel(id, asset, allowPending = false, seen = new Set()) {
      if (!asset?.lods.length || seen.has(asset.id)) throw Error("Invalid model or fallback for " + id);
      seen.add(asset.id);
      for (const lod of asset.lods) {
        if (!/^[0-9a-f]{64}$/.test(lod.sha256)) throw Error("Invalid model digest for " + id);
        include(id, lod.url, lod.sha256, allowPending);
      }
      if (asset.fallbackAsset) includeModel(id, modelAsset(asset.fallbackAsset), allowPending, seen);
    }

    // A saved world makes a model (and its fallbacks) mandatory, even if the model
    // is also an unpublished palette candidate. Validate these dependencies first.
    for (const layout of layouts) {
      for (const object of layout.objects) {
        for (const [kind, resolve] of [["model", modelAsset], ["road", roadAsset]]) {
          const placement = object[kind];
          if (!placement) continue;
          const id = `world:${layout.map_id}:${object.id}`;
          const asset = resolve(placement.asset);
          if (!asset?.lods.length || placement.source_sha256 !== asset.lods[0].sha256) {
            throw Error("Placed model revision mismatch for " + id);
          }
          includeModel(id, asset);
        }
      }
    }

    for (const { id, artId } of definitions) {
      const piece = pieceById(id);
      // Preserve the mall publisher's activation boundary for definitions only.
      // Its own publisher verifies every chunk, texture and collider; activation
      // adds the mandatory shell to these ordinary GLB delivery checks.
      if (piece.model?.asset === SHOPPING_MALL_ID && !shoppingMallDescriptor.ready) continue;
      if (piece.model) includeModel(id, modelAsset(piece.model.asset), true);
      if (piece.road) includeModel(id, roadAsset(piece.road.asset), true);
      const stage = stagingSceneryFor(id);
      const kit = kitAsset(id);
      if (stage) {
        for (const url of stage.urls) include(id, url);
      } else if (kit) {
        for (const file of kit.lodFiles) include(id, "/models/roads/" + file);
      } else if (artId.startsWith("mesh:")) {
        include(id, artId.slice(5)); // Vehicle or named street prop node.
      }
    }
    if (!files.size) throw Error("Empty private World Builder scope");
    return [...files.keys()].sort().map(url => {
      const row = files.get(url);
      return { ...row, items: [...row.items].sort() };
    });
}

if (import.meta.main) console.log(JSON.stringify(collectWorldDeliveryScope()));
