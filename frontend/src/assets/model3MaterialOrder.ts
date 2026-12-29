import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";
import { ASSET_ROUTE } from "./assetPaths.ts";

type Parser = Pick<GLTFParser, "json" | "getDependency"> & {
  options: Pick<GLTFParser["options"], "path">;
  loadMaterial?: (index: number) => Promise<unknown>;
};

// The standard Model 3 has overlapping details. Three sorts opaque draws
// by material ID, so image decode timing can change which surface wins a
// depth tie. Start its 23 used textures concurrently with geometry, then
// let the material constructors use the parser's cached texture promises.
export function orderModel3Materials(parser: Parser, release?: string) {
  if (!release || !parser.loadMaterial) return;
  const root = ASSET_ROUTE + "/" + release + "/models/";
  if (parser.options.path !== root + "staging-evaluation/vehicles/normalized/" &&
      parser.options.path !== root + "staging-driving/") return;
  const doc = parser.json;
  if (doc.meshes?.length !== 183 || doc.accessors?.length !== 532 || doc.bufferViews?.length !== 576 ||
      doc.materials?.length !== 37 || doc.materials[5]?.name !== "AL_MATERIAL_00005" ||
      doc.materials[27]?.name !== "AL_MATERIAL_00027" || doc.materials[26]?.name !== "mirror_inside.0" ||
      doc.images?.length !== 23 || doc.images[0]?.bufferView !== 553 || doc.textures?.length !== 23) return;
  const load = parser.loadMaterial.bind(parser);
  let ready: Promise<unknown[]> | undefined;
  parser.loadMaterial = index => {
    ready ??= Promise.all(Array.from({ length: 23 }, (_, i) => parser.getDependency("texture", i)));
    return ready.then(() => load(index));
  };
}
