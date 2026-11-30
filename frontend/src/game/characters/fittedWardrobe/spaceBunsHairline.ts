import { Color, type MeshStandardMaterial } from "three";
import type { HairPalette } from "./hairColors";

const frontCards = new Set([
  "Space Buns · Main cards",
  "Space Buns · Fringe cards",
  "Space Buns · Scalp roots",
  "Space Buns · Hairline wisps",
  "Space Buns · Root strands",
]);

export function shapeSpaceBunsFringe(material: MeshStandardMaterial) {
  if (!frontCards.has(material.name)) return;
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|space-buns-fringe";
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      // Sweep the front cards forward and down before skinning. Ease out at
      // the crown, temples and brows so the rest of each lock keeps its shape.
      float fringe = smoothstep(0.047, 0.079, position.z)
                   * (1.0 - smoothstep(0.046, 0.079, abs(position.x)))
                   * smoothstep(1.536, 1.584, position.y)
                   * (1.0 - smoothstep(1.602, 1.625, position.y));
      transformed += vec3(0.0, -0.030, 0.014) * fringe;
    `);
  };
  material.needsUpdate = true;
}

export function prepareSpaceBunsHairline(material: MeshStandardMaterial) {
  const tint = { value: new Color("#867568") };
  const base = new Color();
  const visible = { value: 0 };
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();

  material.customProgramCacheKey = () => key + "|space-buns-scalp-tint";
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { spaceBunsScalpTint: tint, spaceBunsScalpVisible: visible });
    shader.vertexShader = "varying vec3 vSpaceBunsBind;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nvSpaceBunsBind = position;",
    );
    shader.fragmentShader = `varying vec3 vSpaceBunsBind;
      uniform vec3 spaceBunsScalpTint;
      uniform float spaceBunsScalpVisible;
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      // Keep the authored cutouts and tint the real scalp visible between the
      // roots and fringe, with a feathered edge above the forehead.
      vec3 scalp = vSpaceBunsBind;
      float across = abs(scalp.x);
      float hairline = 1.611 - 0.155 * across;
      float join = smoothstep(hairline - 0.005, hairline + 0.004, scalp.y);
      join *= 1.0 - smoothstep(1.651, 1.663, scalp.y);
      join *= 1.0 - smoothstep(0.043, 0.064, across);
      join *= smoothstep(0.044, 0.067, scalp.z);
      float strands = scalp.x * 1700.0 + scalp.y * 280.0;
      float detail = sin(strands) * (1.0 - smoothstep(0.70, 2.6, fwidth(strands)));
      vec3 roots = spaceBunsScalpTint * (0.94 + 0.09 * detail);
      diffuseColor.rgb = mix(diffuseColor.rgb, roots, join * spaceBunsScalpVisible);
    `);
  };
  material.needsUpdate = true;

  return {
    setVisible: (enabled: boolean) => { visible.value = Number(enabled); },
    setPalette: (palette: HairPalette, original = false) => {
      if (original) tint.value.set("#867568");
      else tint.value.set(palette.roots).lerp(base.set(palette.base), .38);
    },
  };
}
