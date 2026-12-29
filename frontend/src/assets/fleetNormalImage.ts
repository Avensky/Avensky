import { Texture } from "three";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";

import { ASSET_ROUTE } from "./assetPaths.ts";
import { assetReleaseId } from "./runtimeAssets.ts";

type Parser = Pick<GLTFParser, "json" | "textureLoader" | "loadImageSource" | "getDependency"> & {
  options: Pick<GLTFParser["options"], "path">;
};

const size = 521854;
const digest = "06d4c37a1bc741039d34af2f57b7fb493a4b50a4f26a7f73d0f63a60916c0327";
// GLTFParser receives only the parent directory. These are the audited image
// indices and texture/material pairs across the nine normalized fleet files.
const bindings = new Set(["0:0/0", "0:0/0,1/1", "0:0/0,2/1", "1:1/1", "1:1/2", "18:18/21"]);

function usesTexture(value: unknown, textures: Set<number>): boolean {
  if (!value || typeof value !== "object") return false;
  if ("index" in value && typeof value.index === "number" && textures.has(value.index)) return true;
  return Object.values(value).some(child => usesTexture(child, textures));
}

function normalOnly(json: Parser["json"], index: number) {
  const textures = new Set<number>();
  for (const [id, texture] of json.textures.entries()) {
    if (texture.extensions?.EXT_texture_webp?.source === index || texture.extensions?.KHR_texture_basisu?.source === index ||
        texture.extensions?.EXT_texture_avif?.source === index) return false;
    if (texture.source !== index) continue;
    if (texture.extensions) return false;
    const sampler = texture.sampler === undefined ? {} : json.samplers?.[texture.sampler];
    if (!sampler || (sampler.magFilter ?? 9729) !== 9729 || (sampler.minFilter ?? 9987) !== 9987 ||
        (sampler.wrapS ?? 10497) !== 10497 || (sampler.wrapT ?? 10497) !== 10497) return false;
    textures.add(id);
  }
  const pairs: string[] = [];
  for (const [id, material] of json.materials.entries()) {
    const { normalTexture: normal, ...other } = material;
    if (usesTexture(other, textures)) return false;
    if (!textures.has(normal?.index)) continue;
    if ((normal.texCoord ?? 0) !== 0 || (normal.scale ?? 1) !== 1 || normal.extensions) return false;
    pairs.push(normal.index + "/" + id);
  }
  return pairs.length === textures.size && bindings.has(index + ":" + pairs.join(","));
}

async function verified(parser: Parser, index: number) {
  try {
    const json = parser.json, image = json.images[index];
    const view = json.bufferViews?.[image.bufferView];
    if (image.mimeType !== "image/png" || image.uri !== undefined || !Number.isInteger(image.bufferView) ||
        view?.byteLength !== size || view.buffer !== 0 || view.extensions || json.buffers[0].uri !== undefined ||
        !normalOnly(json, index)) return false;
    const bytes = await parser.getDependency("bufferView", image.bufferView);
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== size) return false;
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("") === digest;
  } catch {
    return false;
  }
}

// This module belongs to one built release. Keep only a weak reference to the
// decoded pixels, never a scene, buffer, parser or mutable Texture wrapper.
let cached: { image: WeakRef<HTMLImageElement>; src: string } | undefined;
let pending: Promise<void> | undefined;

function complete(image: HTMLImageElement) {
  return image.complete && image.naturalWidth === 512 && image.naturalHeight === 512 &&
    image.src.startsWith("blob:");
}

export function installFleetNormalReuse(parser: Parser) {
  if (!assetReleaseId || typeof HTMLImageElement === "undefined" || typeof WeakRef === "undefined" ||
      !globalThis.crypto?.subtle) return;
  const root = ASSET_ROUTE + "/" + assetReleaseId + "/models/";
  const driving = parser.options.path === root + "staging-driving/";
  if (driving) {
    // Only the Corvette driving layout carries this audited normal at slot 0.
    // Still require the same digest, normal-only bindings and sampler below.
    if (parser.json.images?.length !== 33 || parser.json.images[0]?.bufferView !== 293) return;
  } else if (parser.options.path !== root + "staging-evaluation/vehicles/normalized/") return;

  const load = parser.loadImageSource.bind(parser);
  parser.loadImageSource = async (index, loader) => {
    if ((driving && index !== 0) || loader !== parser.textureLoader || !await verified(parser, index))
      return load(index, loader);

    // Coalesce concurrent decodes without retaining the first vehicle.
    while (pending) await pending;
    const image = cached?.image.deref();
    if (image && image.src === cached?.src && complete(image)) {
      // GLTFParser still assigns this vehicle's name, sampler and associations.
      const texture = new Texture(image);
      texture.userData = { ...parser.json.images[index].extras, mimeType: "image/png" };
      texture.needsUpdate = true;
      return texture;
    }
    const decoding = load(index, loader);
    pending = decoding.then(texture => {
      const original = texture.image;
      if (original instanceof HTMLImageElement && complete(original)) {
        cached = { image: new WeakRef(original), src: original.src };
      }
    }, () => {}).finally(() => { pending = undefined; });
    return decoding;
  };
}
