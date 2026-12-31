import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js";

type Parser = Pick<GLTFParser, "json" | "getDependency"> & {
  loadMesh?: (index: number) => Promise<unknown>;
};

// Xeno has two transparent lamp surfaces at the same depth. Three breaks a
// transparent depth tie by object creation order. A warm housing map can
// otherwise put the housing below the emissive layer instead of above it.
export function preserveXenoLampOrder(parser: Parser, id: string) {
  const wide = id === "review-gr86-zn8-xeno-wide";
  if ((!wide && id !== "review-gr86-zn8-xeno-rz") || !parser.loadMesh) return;
  const json = parser.json;
  function layer(mesh: number, material: number, image: number) {
    const primitives = json.meshes?.[mesh]?.primitives;
    const surface = json.materials?.[material];
    const map = surface?.pbrMetallicRoughness?.baseColorTexture;
    if (primitives?.length !== 1 || primitives[0].material !== material ||
        surface?.alphaMode !== "BLEND" || json.textures?.[map?.index]?.source !== image) return;
    return json.accessors?.[primitives[0].attributes?.POSITION];
  }
  const emissive = layer(21, wide ? 9 : 8, 8), housing = layer(41, 27, 38);
  if (!emissive?.count || emissive.count !== housing?.count ||
      !emissive.min || !emissive.max || JSON.stringify([emissive.min, emissive.max]) !==
      JSON.stringify([housing.min, housing.max])) return;

  const load = parser.loadMesh.bind(parser);
  parser.loadMesh = index => {
    if (index !== 41) return load(index);
    // Keep both material decodes concurrent. Only the second mesh constructor
    // waits. The parser memoizes the first mesh and both material requests.
    return Promise.all([parser.getDependency("mesh", 21), parser.getDependency("material", 27)])
      .then(() => load(index));
  };
}
