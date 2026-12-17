import { MeshStandardMaterial, type Material } from "three";

const pointedBriefs = new Set(["04", "09", "11", "12", "13", "14", "15"].map(style => `wardrobe-vesper-swim-${style}-bottom`));

/** Ease the photographed inner-thigh crease beside the pointed briefs on Vesper's fitted body. */
export function preparePointedBriefSkin(material: Material | Material[], garment: string) {
  if (!pointedBriefs.has(garment) || !(material instanceof MeshStandardMaterial) || material.name !== "MAT_SkinBody") return;
  const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
  const previousKey = cacheKey.call(material);
  const varying = "varying float vBriefSkinBlend;\n";
  const fit: typeof compile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    // Bind-space positions keep the falloff attached to the skin as the rig poses.
    shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vBriefSkinBlend = (1.0 - smoothstep(.017, .053, abs(position.x)))
        * smoothstep(.793, .823, position.y) * (1.0 - smoothstep(.848, .885, position.y))
        * smoothstep(.006, .038, position.z);`);
    shader.fragmentShader = varying + shader.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        #ifdef USE_MAP
          diffuseColor.rgb *= 1.0 + .34 * vBriefSkinBlend;
        #endif`)
      .replace("#include <normal_fragment_maps>", `vec3 briefBaseNormal = normal;
        #include <normal_fragment_maps>
        normal = normalize(mix(normal, briefBaseNormal, .34 * vBriefSkinBlend));`)
      .replace("#include <aomap_fragment>", `vec3 briefIndirect = reflectedLight.indirectDiffuse;
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, briefIndirect, .46 * vBriefSkinBlend);`);
  };
  material.onBeforeCompile = fit;
  material.customProgramCacheKey = () => previousKey + "|vesper-pointed-brief-skin";
  material.needsUpdate = true;
  return () => {
    if (material.onBeforeCompile !== fit) return;
    material.onBeforeCompile = compile;
    material.customProgramCacheKey = cacheKey;
    material.needsUpdate = true;
  };
}
