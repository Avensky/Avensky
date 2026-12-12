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

const read = file => JSON.parse(readFileSync(file, "utf8"));
const registry = read("frontend/scripts/staging-private-asset-catalogs.json");
const approved = collectApprovedPrivateAssets(registry.map(file => {
  if (!/^(?:frontend\/scripts|packages\/wardrobe-catalog)\/[a-z0-9_.-]+\.json$/.test(file)) {
    throw Error("Unexpected private asset catalog path");
  }
  return read(file);
}));
const files = new Map();
const sizes = new Map();

function include(id, source, digest) {
  if (source.startsWith("local:")) return; // User-installed transport pack.
  const url = source.split(/[?#]/, 1)[0];
  if (!isAssetPath(url) || !url.endsWith(".glb")) throw Error("Invalid model path for " + id);
  const entry = approved[url];
  if (!entry) {
    if (existsSync(localAsset(url))) return; // Tracked GLB or LFS pointer.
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

function includeModel(id, asset, seen = new Set()) {
  if (!asset?.lods.length || seen.has(asset.id)) throw Error("Invalid model or fallback for " + id);
  seen.add(asset.id);
  for (const lod of asset.lods) {
    if (!/^[0-9a-f]{64}$/.test(lod.sha256)) throw Error("Invalid model digest for " + id);
    include(id, lod.url, lod.sha256);
  }
  if (asset.fallbackAsset) includeModel(id, modelAsset(asset.fallbackAsset), seen);
}

for (const { id, artId } of searchWorldProps("")) {
  const piece = pieceById(id);
  // Pending source metadata is reviewable before the private publish/readback.
  // Activation adds the mandatory shell to the ordinary GLB delivery checks;
  // the mall publisher separately verifies every chunk, texture and collider.
  if (piece.model?.asset === SHOPPING_MALL_ID && !shoppingMallDescriptor.ready) continue;
  if (piece.model) includeModel(id, modelAsset(piece.model.asset));
  if (piece.road) includeModel(id, roadAsset(piece.road.asset));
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
console.log(JSON.stringify([...files.keys()].sort().map(url => {
  const row = files.get(url);
  return { ...row, items: [...row.items].sort() };
})));
