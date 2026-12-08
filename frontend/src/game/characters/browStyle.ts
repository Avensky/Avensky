import type { MeshStandardMaterial } from "three";

/** Deform the existing brow strands in bind space before skinning and expressions. */
export function prepareBrowStyle(materials: Iterable<MeshStandardMaterial>, female: boolean, dorian: boolean) {
  const strength = { value: 0 };
  for (const material of materials) {
    if (material.name !== (dorian ? "Rook_Brows" : "MAT_LashBrow")) continue;
    // Vesper's shared atlas places the lashes at U=.56–.72 and brows at U=.84–1.
    // The legacy male material uses the vertical separation on his own head.
    const browMask = dorian ? "1.0" : female ? "step(0.8, uv.x)" : "smoothstep(1.730, 1.736, position.y)";
    const previous = material.onBeforeCompile.bind(material);
    const previousKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => previousKey + "|brow-style-" + (dorian ? "dorian" : female ? "vesper" : "villager");
    material.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      shader.uniforms.browStyleStrength = strength;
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
    };
  }
  return (style?: string) => {
    strength.value = style === "arched" ? .0045 : style === "straight" ? -.0035 : 0;
  };
}
