import { DoubleSide, MeshDepthMaterial, MeshLambertMaterial, RGBADepthPacking, Vector3 } from "three";
import type { BufferGeometry } from "three";
import type { CoastalFoliageSpecies } from "../worldBuilder/generation/regionalCoastalFoliage.ts";
import { pineGeometry } from "../worldBuilder/scene/pineGeometry.ts";
import { streetTree } from "../worldBuilder/scene/streetTree.ts";
import { coastalPlantGeometry } from "./coastalPlantGeometry.ts";

/** Source-safe opaque fallback palette. A future verified asset palette can
 * replace these specimens without changing habitat ownership or roots. */
export function createCoastalFoliageResources(coarse = false) {
  const rush = coastalPlantGeometry("rush");
  const geometries: Record<CoastalFoliageSpecies, BufferGeometry> = {
    "marsh-reed": rush,
    "meadow-grass": rush,
    "dune-grass": rush,
    sage: coastalPlantGeometry("sage"),
    buckwheat: coastalPlantGeometry("buckwheat"),
    "inland-broadleaf": streetTree(coarse, 139),
    "inland-pine": pineGeometry(false, coarse),
  };
  const owned = [...new Set(Object.values(geometries))];
  const motion = new Vector3();
  const bend: MeshLambertMaterial["onBeforeCompile"] = shader => {
    shader.uniforms.coastalFoliageMotion = { value: motion };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      uniform vec3 coastalFoliageMotion;`).replace("#include <begin_vertex>", `#include <begin_vertex>
      float rootHeight = clamp(position.y, 0.0, 1.0);
      float coastalGust = 0.77 + 0.23 * sin(coastalFoliageMotion.z * 1.6 + dot(instanceMatrix[3].xz, vec2(.09, .07)));
      vec2 localBend = vec2(dot(coastalFoliageMotion.xy, normalize(instanceMatrix[0].xz)),
        dot(coastalFoliageMotion.xy, normalize(instanceMatrix[2].xz)));
      transformed.xz += localBend * rootHeight * rootHeight * coastalGust;`);
  };
  const material = new MeshLambertMaterial({ side: DoubleSide, vertexColors: true });
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  material.onBeforeCompile = bend;
  depth.onBeforeCompile = bend;
  material.customProgramCacheKey = depth.customProgramCacheKey = () => "u4-coastal-foliage-v1";
  const triangles = Object.fromEntries(Object.entries(geometries).map(([species, geometry]) =>
    [species, (geometry.index?.count ?? geometry.attributes.position.count) / 3])) as Record<CoastalFoliageSpecies, number>;
  const geometryBytes = owned.reduce((sum, geometry) => sum + (geometry.index?.array.byteLength ?? 0) +
    Object.values(geometry.attributes).reduce((bytes, attribute) => bytes + attribute.array.byteLength, 0), 0);
  return { geometries, material, depth, motion, triangles, geometryBytes, geometryCount: owned.length,
    dispose() {
      owned.forEach(geometry => geometry.dispose());
      material.dispose();
      depth.dispose();
    },
  };
}
