import { MeshStandardMaterial, ShaderChunk } from "three";

/** The opaque dress and open weave share the same green RGBA atlas. */
export function prepareTennisFabric(material: MeshStandardMaterial) {
  if (!material.map) return;
  const dyed = { value: 0 };
  const compile = material.onBeforeCompile;
  const cacheKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => cacheKey + "|tennis-weave";
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.tennisDyed = dyed;
    shader.vertexShader = "varying vec3 vTennisRest; varying vec3 vTennisPosed;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvTennisRest = position;",
    ).replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvTennisPosed = transformed;");
    // The folded underarm UVs sample streaks in the atlas padding. Borrow a
    // continuous swatch from the bodice, feathered back into the original cloth.
    shader.fragmentShader = "varying vec3 vTennisRest; varying vec3 vTennisPosed;\nuniform float tennisDyed;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>", ShaderChunk.map_fragment.replace("diffuseColor *= sampledDiffuseColor;", `
        float side = abs(vTennisRest.x);
        float skirt = smoothstep(.748, .82, vTennisRest.y) * (1.0 - smoothstep(.929, .95, vTennisRest.y))
          * smoothstep(.022, .067, vTennisRest.z) * (1.0 - smoothstep(.112, .177, side));
        float sleeve = smoothstep(.076, .114, side) * (1.0 - smoothstep(.211, .246, side))
          * smoothstep(1.13, 1.175, vTennisRest.y) * (1.0 - smoothstep(1.32, 1.36, vTennisRest.y))
          * (1.0 - smoothstep(.072, .112, vTennisRest.z));
        float repair = max(.88 * skirt, sleeve);
        vec2 projected = vec2(vTennisPosed.x + .63 * vTennisPosed.z, vTennisPosed.y + .31 * vTennisPosed.z);
        vec2 weaveUv = vec2(.742, .642) + .016 * abs(fract(mix(vMapUv, projected, sleeve) * 31.25) * 2.0 - 1.0);
        if (repair > 0.0) {
          vec3 knit = texture2D(map, weaveUv).rgb;
          float knitLight = dot(knit, vec3(.2126, .7152, .0722));
          knit = mix(knit, vec3(.77, 1.1, .86) * knitLight, sleeve);
          sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, knit, repair);
        }
        if (tennisDyed > 0.5) {
          float tone = dot(sampledDiffuseColor.rgb, vec3(.2126, .7152, .0722));
          sampledDiffuseColor.rgb = vec3(min(tone / .15, 1.65));
        }
        diffuseColor *= sampledDiffuseColor;
      `),
    ).replace("#include <normal_fragment_maps>", ShaderChunk.normal_fragment_maps.replace(
      "mapN.xy *= normalScale;", `
        #ifdef USE_MAP
          if (repair > 0.0) {
            vec3 knitN = texture2D(normalMap, weaveUv).xyz * 2.0 - 1.0;
            mapN = normalize(mix(mapN, vec3(knitN.xy * .35, 1.0), repair));
          }
        #endif
        mapN.xy *= normalScale;
      `));
  };
  return dyed;
}
