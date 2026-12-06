import { Texture } from "three";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";

type RoadParser = Pick<GLTFParser, "json" | "getDependency" | "associations"> & {
  options: Pick<GLTFParser["options"], "path">;
};

const images = new Set(["MarkingRoad_BC", "asphalt_01_BC", "asphalt_01_R",
  "Sidewalk_02_BC", "Sidewalk_01_R", "Sidewalk_01_BC"]);
type RoadSource = { source: WeakRef<Texture["source"]>; image: WeakRef<HTMLImageElement>; url: string };
const sources = new Map<string, RoadSource>();

// An animated WebP with identical encoded bytes can have independent playback clocks.
function stillWebP(bytes: ArrayBuffer) {
  if (bytes.byteLength < 20) return false;
  const data = new DataView(bytes);
  if (data.getUint32(0) !== 0x52494646 || data.getUint32(8) !== 0x57454250 ||
      data.getUint32(4, true) !== bytes.byteLength - 8) return false;
  let pixels = false;
  for (let i = 12; i < bytes.byteLength;) {
    if (i + 8 > bytes.byteLength) return false;
    const tag = data.getUint32(i), length = data.getUint32(i + 4, true);
    if (i + 8 + length > bytes.byteLength || tag === 0x414e494d || tag === 0x414e4d46) return false;
    if (tag === 0x56503858 && (!length || (data.getUint8(i + 8) & 2))) return false;
    if (tag === 0x56503820 || tag === 0x5650384c) pixels = true;
    i += 8 + length + (length % 2);
  }
  return pixels;
}

async function imageDigest(parser: RoadParser, view: number) {
  const bytes = await parser.getDependency("bufferView", view);
  if (!(bytes instanceof ArrayBuffer) || !stillWebP(bytes)) return;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

/** Called by GLTFLoader before exposing the loaded scene to its consumers. The independent
 * texture wrappers retain their transforms, names and disposal events. Three owns per-context
 * GPU reference counts for the common Source and re-uploads it after context restoration. */
export async function shareRoadTextureSources(parser: RoadParser) {
  if (!/\/models\/roads\/Road_(?:Narrow_Oneway|Wide_Twoway)\/$/.test(parser.options.path) ||
      typeof HTMLImageElement === "undefined" || typeof WeakRef === "undefined" || !globalThis.crypto?.subtle) return;
  const hashes = new Map<number, Promise<string | undefined>>();
  await Promise.all(Array.from(parser.associations, async ([texture, association]) => {
    if (!(texture instanceof Texture) || texture.constructor !== Texture || association.textures === undefined) return;
    const definition = parser.json.textures?.[association.textures];
    const index = definition?.extensions?.EXT_texture_webp?.source;
    const image = parser.json.images?.[index], decoded = texture.image;
    if (image?.mimeType !== "image/webp" || !images.has(image.name) || !Number.isInteger(image.bufferView) ||
        !parser.json.bufferViews?.[image.bufferView] || !(decoded instanceof HTMLImageElement) ||
        !decoded.complete || !decoded.naturalWidth || !decoded.naturalHeight || !decoded.src.startsWith("blob:") ||
        !texture.source.dataReady || texture.mipmaps?.length) return;
    const incoming = texture.source, url = decoded.src;
    let pending = hashes.get(image.bufferView);
    if (!pending) {
      pending = imageDigest(parser, image.bufferView).catch(() => undefined);
      hashes.set(image.bufferView, pending);
    }
    const digest = await pending;
    if (!digest || texture.source !== incoming || incoming.data !== decoded || decoded.src !== url || !decoded.complete) return;
    const key = [digest, decoded.naturalWidth, decoded.naturalHeight,
      texture.wrapS, texture.wrapT, texture.magFilter, texture.minFilter, texture.anisotropy,
      texture.internalFormat, texture.format, texture.type, texture.generateMipmaps, texture.premultiplyAlpha,
      texture.flipY, texture.unpackAlignment, texture.colorSpace].join("/");
    const entry = sources.get(key), existing = entry?.source.deref(), original = entry?.image.deref();
    if (existing?.dataReady && original && existing.data === original && original.complete &&
        original.src === entry!.url && original.naturalWidth === decoded.naturalWidth &&
        original.naturalHeight === decoded.naturalHeight) {
      texture.source = existing;
      return;
    }
    // Retain only weak references. Cap keys across repeated asset-release updates in a long-lived editor.
    if (sources.size >= 72) sources.delete(sources.keys().next().value!);
    sources.set(key, {source: new WeakRef(incoming), image: new WeakRef(decoded), url});
  }));
}
