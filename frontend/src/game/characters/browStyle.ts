import { Color, ShaderChunk, type MeshStandardMaterial } from "three";

export const browLift = { arched: .0045, straight: -.0035 } as const;

// Vesper's face color map also contains painted brow strands. The two arches
// occupy mirror-image strips of the original 1024² atlas, above the lashes.
const vesperSkin = ShaderChunk.map_fragment.replace("vec4 sampledDiffuseColor = texture2D( map, vMapUv );", `
  vec2 browUv = vMapUv;
  float fromCenter = abs(browUv.x - 0.5);
  float strip = smoothstep(0.030, 0.041, fromCenter) * (1.0 - smoothstep(0.147, 0.165, fromCenter));
  float browLine = mix(0.520, 0.491, smoothstep(0.038, 0.142, fromCenter));
  float browArea = strip * (1.0 - smoothstep(0.017, 0.043, abs(browUv.y - browLine)));
  float browX = fromCenter * 0.34;
  float browArch = smoothstep(0.009, 0.036, browX) * (1.0 - smoothstep(0.041, 0.054, browX));
  // Sample the original brow at the inverse of its fitted vertical offset.
  browUv.y += browStyleStrength * 2.7 * browArch * browArea;
  vec4 sampledDiffuseColor = texture2D(map, browUv);
  if (bakedBrowTintStrength > 0.0 && strip > 0.0 && abs(browUv.y - browLine) < 0.024) {
    vec3 nearbySkin = texture2D(map, vec2(browUv.x, browLine - 0.024)).rgb;
    vec3 luminance = vec3(0.2126, 0.7152, 0.0722);
    float strand = clamp(dot(sampledDiffuseColor.rgb, luminance) / max(0.01, dot(nearbySkin, luminance)), 0.0, 1.0);
    float ink = (1.0 - smoothstep(0.36, 0.88, strand)) * strip
      * (1.0 - smoothstep(0.013, 0.024, abs(browUv.y - browLine)));
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, bakedBrowTint * (0.40 + sqrt(strand)), ink);
  }
`);

/** Retain authored strand detail, skinning, facial animation and actor-owned pigment. */
export function prepareBrowStyle(materials: Iterable<MeshStandardMaterial>, female: boolean, dorian: boolean, fitted?: MeshStandardMaterial) {
  const strength = { value: 0 }, tint = { value: new Color() }, tintStrength = { value: 0 };
  for (const material of materials) {
    const baked = female && !dorian && material.name === "MAT_SkinFace";
    if (!baked && material.name !== (dorian ? "Rook_Brows" : "MAT_LashBrow")) continue;
    // The female strand atlas separates lashes (U=.56–.72) from brows (U=.84–1).
    const browMask = dorian ? "1.0" : female ? "step(0.8, uv.x)" : "smoothstep(1.730, 1.736, position.y)";
    const fittedStrands = material === fitted;
    const previous = material.onBeforeCompile.bind(material);
    const previousKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => previousKey + (fittedStrands ? "|brow-fit-" : "|brow-style-") + (baked ? "skin" : dorian ? "dorian" : female ? "vesper" : "villager");
    material.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      shader.uniforms.browStyleStrength = strength;
      if (baked) {
        Object.assign(shader.uniforms, { bakedBrowTint: tint, bakedBrowTintStrength: tintStrength });
        shader.fragmentShader = "uniform float browStyleStrength, bakedBrowTintStrength;\nuniform vec3 bakedBrowTint;\n"
          + shader.fragmentShader.replace("#include <map_fragment>", vesperSkin);
      } else if (fittedStrands) {
        // The three depth corrections are per style. The arch mask and all three
        // corrections are zero on lashes sharing the same material.
        shader.vertexShader = "attribute vec4 browFit;\nuniform float browStyleStrength;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", `
            #include <begin_vertex>
            transformed.y += browStyleStrength * browFit.x;
            transformed.z += browStyleStrength > 0.0 ? browFit.z : (browStyleStrength < 0.0 ? browFit.w : browFit.y);
          `,
        );
      } else {
        shader.vertexShader = "uniform float browStyleStrength;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", `
            #include <begin_vertex>
            float browX = abs(position.x);
            float browArch = smoothstep(0.009, 0.036, browX) * (1.0 - smoothstep(0.041, 0.054, browX));
            float browLift = browStyleStrength * browArch * ${browMask};
            transformed.y += browLift;
            transformed.z -= 0.25 * browLift;
          `,
        );
      }
    };
  }
  return (style?: string, pigment?: string) => {
    strength.value = style === "arched" ? browLift.arched : style === "straight" ? browLift.straight : 0;
    tintStrength.value = pigment ? 1 : 0;
    if (pigment) tint.value.set(pigment);
  };
}
