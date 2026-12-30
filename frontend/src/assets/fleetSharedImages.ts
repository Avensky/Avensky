import { installTruckImageReuse } from "./truckTextureSources.ts";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { ASSET_ROUTE } from "./assetPaths.ts";
import { preserveXenoLampOrder } from "./fleetLampOrder.ts";
import { decodeFleetImage } from "./fleetImageCache.ts";
import { sharedImages, sharedLayouts, type SharedSlot } from "./fleetImageCatalog.ts";
import { model3TextureLayout } from "./model3MaterialOrder.ts";
import { assetReleaseId } from "./runtimeAssets.ts";

type Parser = Pick<GLTFParser, "json" | "textureLoader" | "loadImageSource" | "getDependency"> & {
  options: Pick<GLTFParser["options"], "path">;
};

function references(value: unknown, targets: Set<number>): boolean {
  if (!value || typeof value !== "object") return false;
  if ("index" in value && typeof value.index === "number" && targets.has(value.index)) return true;
  return Object.values(value).some(child => references(child, targets));
}

function bindingMatches(json: Parser["json"], [index, id, pairs]: SharedSlot) {
  const target = sharedImages[id];
  const textures = new Set(pairs.map(([texture]) => texture));
  for (const [i, tex] of json.textures.entries()) {
    if (tex.extensions && Object.values(tex.extensions).some(ext =>
      ext && typeof ext === "object" && "source" in ext && ext.source === index)) return false;
    if (tex.source !== index) continue;
    const sampler = tex.sampler === undefined ? {} : json.samplers?.[tex.sampler];
    if (!textures.has(i) || tex.extensions || !sampler || (sampler.magFilter ?? 9729) !== 9729 ||
        (sampler.minFilter ?? 9987) !== 9987 || (sampler.wrapS ?? 10497) !== 10497 ||
        (sampler.wrapT ?? 10497) !== 10497) return false;
  }
  for (const [texture, slot] of pairs) {
    const material = json.materials[slot];
    if (json.textures[texture]?.source !== index || (material.alphaMode ?? "OPAQUE") !== target.alpha) return false;
    const ref = target.role === "normalMap" ? material.normalTexture : material.pbrMetallicRoughness?.baseColorTexture;
    if (ref?.index !== texture || (ref.texCoord ?? 0) !== 0 || (ref.scale ?? 1) !== 1 || ref.extensions) return false;
  }
  for (const [slot, material] of json.materials.entries()) {
    const { normalTexture, pbrMetallicRoughness, ...rest } = material;
    const { baseColorTexture, ...packed } = pbrMetallicRoughness ?? {};
    if (references(rest, textures) || references(packed, textures)) return false;
    for (const [role, ref] of [["normalMap", normalTexture], ["map", baseColorTexture]] as const) {
      if (textures.has(ref?.index) && (target.role !== role ||
          !pairs.some(([tex, mat]) => mat === slot && tex === ref.index))) return false;
    }
  }
  return true;
}

async function verified(parser: Parser, first: number, slot: SharedSlot) {
  try {
    const [index, id] = slot, pin = sharedImages[id], json = parser.json;
    const image = json.images[index], view = json.bufferViews?.[image.bufferView];
    if (image.mimeType !== "image/png" || image.uri !== undefined || image.bufferView !== first + index ||
        view?.byteLength !== pin.size || view.buffer !== 0 || view.extensions || json.buffers[0].uri !== undefined ||
        !bindingMatches(json, slot)) return false;
    const data = await parser.getDependency("bufferView", image.bufferView);
    if (!(data instanceof ArrayBuffer) || data.byteLength !== pin.size) return false;
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    return Array.from(hash, n => n.toString(16).padStart(2, "0")).join("") === pin.sha256;
  } catch {
    return false;
  }
}

export function installFleetImageReuse(parser: Parser) {
  if (!assetReleaseId || typeof HTMLImageElement === "undefined" || typeof WeakRef === "undefined" ||
      !globalThis.crypto?.subtle) return;
  const root = ASSET_ROUTE + "/" + assetReleaseId + "/models/";
  if (parser.options.path === root + "staging-detail/trucks/") return installTruckImageReuse(parser);
  const driving = parser.options.path === root + "staging-driving/";
  if (!driving && parser.options.path !== root + "staging-evaluation/vehicles/normalized/") return;
  const images = parser.json.images;
  const layout = sharedLayouts.find(row => images?.length === row.count && images[0]?.bufferView === row.first);
  if (!layout) return;
  // Only the two reviewed Model 3 pairs share this catalog with the packed path.
  if ((driving || layout.id.startsWith("review-model-3-")) && model3TextureLayout(parser.json) !== layout.id) return;
  preserveXenoLampOrder(parser, layout.id);
  const load = parser.loadImageSource.bind(parser);
  parser.loadImageSource = async (index, loader) => {
    const slot = layout.slots.find(([image]) => image === index);
    if (!slot || loader !== parser.textureLoader || !await verified(parser, layout.first, slot))
      return load(index, loader);
    return decodeFleetImage(sharedImages[slot[1]], images[index].extras, () => load(index, loader));
  };
}
