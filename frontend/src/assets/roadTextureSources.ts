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

type DecodedRoadImage = {
  source: Texture["source"];
  image: HTMLImageElement;
  url: string;
};

function shareTexture(texture: Texture, digest: string, incoming: DecodedRoadImage) {
  const { source, image, url } = incoming;
  if (texture.source !== source || source.data !== image || !source.dataReady || texture.mipmaps?.length ||
      !image.complete || image.src !== url || !url.startsWith("blob:") || !image.naturalWidth || !image.naturalHeight) return;
  const key = [digest, image.naturalWidth, image.naturalHeight,
    texture.wrapS, texture.wrapT, texture.magFilter, texture.minFilter, texture.anisotropy,
    texture.internalFormat, texture.format, texture.type, texture.generateMipmaps, texture.premultiplyAlpha,
    texture.flipY, texture.unpackAlignment, texture.colorSpace].join("/");
  const entry = sources.get(key), existing = entry?.source.deref(), original = entry?.image.deref();
  if (existing?.dataReady && original && existing.data === original && original.complete &&
      original.src === entry!.url && original.naturalWidth === image.naturalWidth &&
      original.naturalHeight === image.naturalHeight) {
    texture.source = existing;
    return;
  }
  // Cap the weak pool across asset-release updates in long-lived editing sessions.
  if (sources.size >= 72) sources.delete(sources.keys().next().value!);
  sources.set(key, {source: new WeakRef(source), image: new WeakRef(image), url});
}

/** Hash only requested road images, in parallel with their original decode. GLTFLoader's
 * ready callback never waits for a digest. Once the scene is ready its sources stay fixed. */
export function prepareRoadTextureSources(parser: RoadParser) {
  if (!/\/models\/roads\/Road_(?:Narrow_Oneway|Wide_Twoway)\/$/.test(parser.options.path) ||
      typeof HTMLImageElement === "undefined" || typeof WeakRef === "undefined" || !globalThis.crypto?.subtle) return;
  const requested = new Map<number, { digest?: string; decoded?: DecodedRoadImage }>();
  let closed = false;
  return {
    start(index: number, decoding: Promise<Texture>) {
      const image = parser.json.images?.[index];
      if (closed || requested.has(index) || image?.mimeType !== "image/webp" || !images.has(image.name) ||
          !Number.isInteger(image.bufferView) || !parser.json.bufferViews?.[image.bufferView]) return;
      const record: { digest?: string; decoded?: DecodedRoadImage } = {};
      requested.set(index, record);
      decoding.then(texture => {
        const original = texture.image;
        if (!closed && original instanceof HTMLImageElement) {
          record.decoded = {source: texture.source, image: original, url: original.src};
        }
      }, () => {});
      return imageDigest(parser, image.bufferView).then(digest => { record.digest = digest; }, () => {});
    },
    apply() {
      closed = true;
      for (const [texture, association] of parser.associations) {
        if (!(texture instanceof Texture) || texture.constructor !== Texture || association.textures === undefined) continue;
        const index = parser.json.textures?.[association.textures]?.extensions?.EXT_texture_webp?.source;
        const record = requested.get(index);
        if (record?.digest && record.decoded) shareTexture(texture, record.digest, record.decoded);
      }
      requested.clear();
    },
  };
}
