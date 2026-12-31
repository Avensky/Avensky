import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { ASSET_ROUTE } from "./assetPaths.ts";

type Parser = Pick<GLTFParser, "json" | "getDependency"> & {
  options: Pick<GLTFParser["options"], "path">;
  loadMaterial?: (index: number) => Promise<unknown>;
};

// Geometry packing changes byte offsets but preserves image and material slots.
// Both the control and the shared-image parser must use the same draw order.
export function model3TextureLayout(doc: Parser["json"]) {
  if (doc.meshes?.length === 183 && doc.accessors?.length === 532 && doc.bufferViews?.length === 576 &&
      doc.materials?.length === 37 && doc.materials[5]?.name === "AL_MATERIAL_00005" &&
      doc.materials[27]?.name === "AL_MATERIAL_00027" && doc.materials[26]?.name === "mirror_inside.0" &&
      doc.images?.length === 23 && doc.images[0]?.bufferView === 553 && doc.textures?.length === 23)
    return "review-model-3-standard-source";
  if (doc.meshes?.length === 176 && doc.accessors?.length === 727 && doc.bufferViews?.length === 47 &&
      doc.materials?.length === 58 && doc.materials[9]?.name === "primary.001" &&
      doc.materials[38]?.name === "glass.0" && doc.materials[39]?.name === "glass.1" &&
      doc.images?.length === 22 && doc.images[0]?.bufferView === 25 && doc.textures?.length === 22)
    return "review-model-3-realistic-graphics";
}

// Three sorts opaque draws by material ID, so image decode timing can
// change which surface wins a depth tie. Load only the textures used by
// the measured models in parallel and let constructors use cached promises.
export function orderFleetMaterials(parser: Parser, release?: string) {
  if (!release || !parser.loadMaterial) return;
  const root = ASSET_ROUTE + "/" + release + "/models/";
  if (parser.options.path !== root + "staging-evaluation/vehicles/normalized/" &&
      parser.options.path !== root + "staging-driving/") return;
  const doc = parser.json;
  const tacoma = doc.meshes?.length === 152 && doc.accessors?.length === 846 &&
    doc.bufferViews?.length === 669 && doc.materials?.length === 24 &&
    doc.materials[4]?.name === "Clear polycarbonate lamp cover" && doc.materials[21]?.name === "Tire_Truck" &&
    doc.images?.length === 10 && doc.images[0]?.bufferView === 659 && doc.textures?.length === 10;
  if (!tacoma && !model3TextureLayout(doc)) return;
  // Texture zero is unbound in the Tacoma. Do not decode it on a normal load.
  const first = tacoma ? 1 : 0;
  const load = parser.loadMaterial.bind(parser);
  let ready: Promise<unknown[]> | undefined;
  parser.loadMaterial = index => {
    ready ??= Promise.all(Array.from({ length: doc.textures.length - first },
      (_, i) => parser.getDependency("texture", first + i)));
    return ready.then(() => load(index));
  };
}

