import { MeshStandardMaterial, type Material } from "three";

/** Reuse identical embedded maps across garments in this outfit; their dyes are actor-local. */
export function shareSwimwearAtlas(atlases: Map<string, MeshStandardMaterial>, digest: string | undefined, material: Material) {
  if (!digest || !(material instanceof MeshStandardMaterial)) return;
  if (!material.map || !material.normalMap || !material.metalnessMap || !material.roughnessMap || !material.aoMap) return;
  const first = atlases.get(digest);
  if (!first) {
    atlases.set(digest, material);
    return;
  }
  material.map = first.map;
  material.normalMap = first.normalMap;
  material.metalnessMap = first.metalnessMap;
  material.roughnessMap = first.roughnessMap;
  material.aoMap = first.aoMap;
}
