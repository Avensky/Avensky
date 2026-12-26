import { Color, Vector2, type MeshStandardMaterial } from "three";
import type { HairPalette } from "./hairColors";

/** The shared cuts use vertical, masked cards on both actors. Their UVs follow
 * each lock from scalp to tip even on a fringe, a tied length or a raised tuft.
 * The opaque underlayer samples one patch of the same atlas, not a full lock. */
export function prepareSharedCutDye(material: MeshStandardMaterial, swept = false, rookSwept = false) {
  // Natural has its own darker atlas and a single base control.
  const natural = material.name === "Rook_Hair";
  const backing = material.name === "Under strands";
  // Swept Layers exposes the backing between locks. Use the selected pigment
  // directly there so one dark atlas sample cannot tint the entire crown.
  // Preserve more strand coverage in filtered mip levels. Only the actor's
  // cloned, masked cards change. The opaque backing and shared atlas stay intact.
  if (rookSwept && material.name === "Chestnut STRAIGHT" && material.alphaTest > 0) {
    material.alphaTest = Math.min(material.alphaTest, .21);
  }
  // Rook 01 median visible fiber is sRGB (78, 47, 30), converted to linear below.
  const uniforms = {
    cutBase: { value: new Color() }, cutRoots: { value: new Color() },
    cutLights: { value: new Color() }, cutTips: { value: new Color() },
    cutMix: { value: new Vector2() }, cutOriginal: { value: 1 },
  };
  material.customProgramCacheKey = () => (rookSwept ? "rook-swept-v3" : "shared-cut-dye-v1") + (swept ? "-swept" : "") + (natural ? "-natural" : backing ? "-backing" : "");
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = `
      uniform vec3 cutBase, cutRoots, cutLights, cutTips;
      uniform vec2 cutMix;
      uniform float cutOriginal;
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      // Linear median of the visible chestnut fibers is ~0.037. Use the
      // filtered map once, retaining alpha coverage and the original mip chain.
      float lightness = dot(sampledDiffuseColor.rgb, vec3(.2126, .7152, .0722));
      float fiber = clamp((lightness - ${natural ? ".029" : ".037"}) / (.023 + lightness), -.78, .72);
      float along = clamp(vMapUv.y, 0., 1.);
      float root = ${backing ? swept ? ".24" : ".72" : "1. - smoothstep(.025, .34, along)"};
      float detail = ${backing ? swept ? "0." : ".42" : rookSwept ? ".46" : "1. + .28 * root"};
      if (cutOriginal > .5) {
        ${rookSwept ? (backing ? "diffuseColor.rgb = vec3(.076, .0284, .013);" : "diffuseColor.rgb = mix(vec3(.076, .0284, .013), diffuseColor.rgb, .78);") : swept && backing ? "diffuseColor.rgb = vec3(.037, .018, .011);" : natural ? "" : "diffuseColor.rgb *= max(.18, 1. + 1.38 * fiber * detail);"}
      } else {
        vec3 pigment = mix(cutBase, cutRoots, root);
        ${natural ? "pigment = cutBase;" : backing ? swept ? "" : "pigment *= .66;" : `
          pigment = mix(pigment, cutTips, cutMix.y * smoothstep(.58, .98, along));
          float glint = smoothstep(-.12, .40, fiber) * (1. - .65 * root);
          pigment = mix(pigment, cutLights, cutMix.x * glint);
        `}
        diffuseColor.rgb = pigment * max(${swept ? ".38" : ".16"}, 1. + ${natural ? "1.45" : "2.55"} * fiber * detail);
      }
    `).replace("#include <lights_physical_fragment>", `
      #include <lights_physical_fragment>
      // Retain thin reflections in black hair without a grey sheen over
      // the entire card, including where neighboring fibers are in shadow.
      material.specularColor *= ${natural ? "1." : rookSwept ? (backing ? ".24" : "clamp(.42 + .9 * fiber, .18, .68)") : backing ? ".16" : "clamp(.55 + 2.1 * fiber, .12, 1.2)"};
    `);
  };
  material.needsUpdate = true;
  return (palette: HairPalette, original = false) => {
    uniforms.cutOriginal.value = Number(original);
    uniforms.cutBase.value.set(palette.base);
    uniforms.cutRoots.value.set(palette.roots);
    uniforms.cutLights.value.set(palette.highlights);
    uniforms.cutTips.value.set(palette.tips);
    uniforms.cutMix.value.set(palette.highlightStrength, palette.tipBlend);
  };
}
