import { Texture } from "three";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";

type ImageParser = Pick<GLTFParser, "json" | "getDependency" | "associations"> & {
  options: Pick<GLTFParser["options"], "path">;
};

const images = new Set(["MarkingRoad_BC", "asphalt_01_BC", "asphalt_01_R",
  "Sidewalk_02_BC", "Sidewalk_01_R", "Sidewalk_01_BC"]);
type ImageSource = { source: WeakRef<Texture["source"]>; image: WeakRef<HTMLImageElement>; url: string };
const roadSources = new Map<string, ImageSource>();
const vestSources = new Map<string, ImageSource>();
// Only the two verified still PNGs shared by the rebuilt Underbust Vest cuts.
// An updated export, including animated PNG data, falls back to its own image.
const vestImages = new Map([
  ["normal", "4fbf5c46064a99ff863b0c392e1af3ce1b6957842cbb4eecf07ff004e6901aee"],
  ["Facing-Cloth", "1e8587bdef58d3c7a2591afceb8d3db69d18047a576bdead5e4710c5c5170042"],
]);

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

async function imageDigest(parser: ImageParser, view: number, expected?: string) {
  const bytes = await parser.getDependency("bufferView", view);
  if (!(bytes instanceof ArrayBuffer) || (!expected && !stillWebP(bytes))) return;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const digest = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  return !expected || digest === expected ? digest : undefined;
}

type DecodedImage = {
  source: Texture["source"];
  image: HTMLImageElement;
  url: string;
};

function shareTexture(texture: Texture, digest: string, incoming: DecodedImage, sources: Map<string, ImageSource>) {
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

export function prepareRoadTextureSources(parser: ImageParser) {
  if (/\/models\/roads\/Road_(?:Narrow_Oneway|Wide_Twoway)\/$/.test(parser.options.path)) {
    return prepareSources(parser, "road");
  }
}

export function prepareUnderbustTextureSources(parser: ImageParser) {
  if (parser.options.path?.endsWith("/models/characters/female/wardrobe/corsets/") &&
      parser.json.nodes?.some((node: { name?: string }) => node.name === "UNDERBUST_SOURCE_REFIT")) {
    return prepareSources(parser, "vest");
  }
}

/** Hash only requested images alongside their original decode. GLTFLoader's ready
 * callback never waits for a digest. Once the scene is ready its sources stay fixed. */
function prepareSources(parser: ImageParser, kind: "road" | "vest") {
  if (typeof HTMLImageElement === "undefined" || typeof WeakRef === "undefined" || !globalThis.crypto?.subtle) return;
  const sources = kind === "vest" ? vestSources : roadSources;
  const requested = new Map<number, { digest?: string; decoded?: DecodedImage }>();
  let closed = false;
  return {
    start(index: number, decoding: Promise<Texture>) {
      const image = parser.json.images?.[index];
      if (closed || requested.has(index) || !Number.isInteger(image?.bufferView) ||
          !parser.json.bufferViews?.[image.bufferView]) return;
      const expected = kind === "vest" ? vestImages.get(image.name) : undefined;
      if (kind === "vest" ? image.mimeType !== "image/png" || !expected
        : image.mimeType !== "image/webp" || !images.has(image.name)) return;
      const record: { digest?: string; decoded?: DecodedImage } = {};
      requested.set(index, record);
      decoding.then(texture => {
        const original = texture.image;
        if (!closed && original instanceof HTMLImageElement) {
          record.decoded = {source: texture.source, image: original, url: original.src};
        }
      }, () => {});
      return imageDigest(parser, image.bufferView, expected).then(digest => { record.digest = digest; }, () => {});
    },
    apply() {
      closed = true;
      for (const [texture, association] of parser.associations) {
        if (!(texture instanceof Texture) || texture.constructor !== Texture || association?.textures === undefined) continue;
        const definition = parser.json.textures?.[association.textures];
        const index = kind === "vest" ? definition?.source : definition?.extensions?.EXT_texture_webp?.source;
        const record = requested.get(index);
        if (record?.digest && record.decoded) shareTexture(texture, record.digest, record.decoded, sources);
      }
      requested.clear();
    },
  };
}
