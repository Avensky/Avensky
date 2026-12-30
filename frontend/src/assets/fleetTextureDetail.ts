import { LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, SRGBColorSpace, Texture } from "three";
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { ASSET_ROUTE } from "./assetPaths.ts";

type Parser = Pick<GLTFParser, "json" | "associations"> & {
  options: Pick<GLTFParser["options"], "path">;
};

// Names are scoped to the normalized export's asset ID. In particular the two
// Model 3s label the same two body maps, sidewall and repeating tread differently.
const colorSlots = new Map<string, string[]>([
  ["model-3-realistic-graphics", ["primary.001", "primary.002", "wheels.2", "wheels.3"]],
  ["model-3-standard-source", ["AL_MATERIAL_00013", "AL_MATERIAL_00023", "AL_MATERIAL_00004", "AL_MATERIAL_00016"]],
  ["trueno-ae86-1985", ["AE86:MI_Thick_Tire1"]],
  ["trueno-ae86-project-d", ["tire:MAT_Tyre_0014"]],
  ["corvette-stingray-c8-2019", ["Tire Treads", "Tire Sidewall", "Carbon Fiber"]],
  ["corvette-stingray-harlows", ["Main_Decal", "Second_Decal"]],
  ["camry-stock-car-nascar-2015", ["camry:Vehicle_Exterior_mm_ext1", "camry:Vehicle_Exterior_mm_tyre1"]],
]);

/** Tune the existing trilinear sampler before its first upload. A shared
 * texture must be safe on every binding, including material variants. */
export function applyFleetTextureDetail(parser: Parser, release?: string) {
  if (!release) return;
  const base = ASSET_ROUTE + "/" + release + "/models/";
  if (parser.options.path !== base + "staging-evaluation/vehicles/normalized/" &&
      parser.options.path !== base + "staging-driving/") return;
  const doc = parser.json, extras = doc.asset?.extras;
  if (extras?.avenskyPlacement?.state !== "Normalized" || extras.avenlab?.schema !== 1) return;
  const slots = colorSlots.get(extras.avenlab.assetId);
  if (!slots) return;

  const eligible = new Map<Texture, boolean>();
  for (const [material, ref] of parser.associations) {
    if (!(material instanceof MeshStandardMaterial)) continue;
    const def = ref.materials === undefined ? undefined : doc.materials?.[ref.materials];
    const index = def?.pbrMetallicRoughness?.baseColorTexture?.index;
    const texture = doc.textures?.[index];
    const image = doc.images?.[texture?.source];
    const opaque = slots.includes(def?.name) && (def.alphaMode ?? "OPAQUE") === "OPAQUE" &&
      !material.transparent && !material.alphaTest && material.opacity === 1 &&
      !texture?.extensions && image?.uri === undefined && Number.isInteger(image?.bufferView) &&
      doc.bufferViews?.[image.bufferView]?.byteLength > 0;
    for (const [role, map] of Object.entries(material)) {
      if (!(map instanceof Texture)) continue;
      const color = opaque && role === "map" && parser.associations.get(map)?.textures === index;
      eligible.set(map, color && eligible.get(map) !== false);
    }
  }
  for (const [map, safe] of eligible) {
    const image = map.image as { width: number; height: number } | null;
    if (safe && map.colorSpace === SRGBColorSpace && map.generateMipmaps &&
        map.minFilter === LinearMipmapLinearFilter && map.magFilter === LinearFilter &&
        image && image.width >= 512 && image.height >= 512 && map.anisotropy < 4)
      map.anisotropy = 4;
  }
}
