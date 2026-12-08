import { Color, Mesh, MeshStandardMaterial, Vector2, Vector4, type Object3D } from "three";
import type { CharacterLook } from "./characterCatalog";
import { prepareRookIrisColors } from "./rookDorian";

/** Native Dorian POSITION coordinates, before morphs/skinning; not root-local faceFit. */
export type RookMakeupFit = {
  mouthX: number;
  lipY: number;
  lipHalfWidth: number;
  upperLip: number;
  lowerLip: number;
  lipFront: number;
  eyeX: number;
  eyeY: number;
  eyeHalfWidth: number;
  upperLid: number;
  eyeTilt: number;
  eyeFront: number;
};

// Calibrated against rook-dorian.v1.glb, including open/closed lids and smile.
// Keep native measurements together so a new source revision is calibrated as
// one face. The source root-local anchors are 0.040159m below these bind values.
export const ROOK_MAKEUP_FIT: Readonly<RookMakeupFit> = Object.freeze({
  mouthX: .0000543, lipY: 1.6073, lipHalfWidth: .0238,
  upperLip: .0054, lowerLip: .0095, lipFront: .125,
  eyeX: .0271, eyeY: 1.6610, eyeHalfWidth: .0145,
  upperLid: .0060, eyeTilt: .0010, eyeFront: .108,
});

/** Only call on a prepared actor: its dyed materials are already owned clones. */
export function prepareRookFaceColors(root: Object3D, fit: Readonly<RookMakeupFit> = ROOK_MAKEUP_FIT) {
  const eyes = prepareRookIrisColors(root);
  const lipPigment = { value: new Color() }, lipStrength = { value: 0 };
  const shadowPigment = { value: new Color() }, shadowStrength = { value: 0 };
  const linerStyle = { value: 0 };
  const lipShape = { value: new Vector4(fit.lipY, fit.lipHalfWidth, fit.upperLip, fit.lowerLip) };
  const lipPlacement = { value: new Vector2(fit.mouthX, fit.lipFront) };
  const lidShape = { value: new Vector4(fit.eyeX, fit.eyeY, fit.eyeHalfWidth, fit.upperLid) };
  const lidPlacement = { value: new Vector2(fit.eyeTilt, fit.eyeFront) };
  const browPigment = { value: new Color() }, browStrength = { value: 0 };
  const brows: { material: MeshStandardMaterial; authored: Color }[] = [];
  const prepared = new Set<MeshStandardMaterial>();

  root.traverse(part => {
    if (!(part instanceof Mesh)) return;
    for (const material of Array.isArray(part.material) ? part.material : [part.material]) {
      if (!(material instanceof MeshStandardMaterial) || prepared.has(material)) continue;
      const face = material.name === "Rook_SkinFace", brow = material.name === "Rook_Brows";
      if (!face && !brow) continue;
      prepared.add(material);
      const previous = material.onBeforeCompile;
      const previousKey = material.customProgramCacheKey();
      material.customProgramCacheKey = () => `${previousKey}|rook-native-${face ? "makeup" : "brow"}-v1`;
      if (brow) {
        brows.push({ material, authored: material.color.clone() });
        material.onBeforeCompile = (shader, renderer) => {
          previous.call(material, shader, renderer);
          Object.assign(shader.uniforms, { rookBrowPigment: browPigment, rookBrowStrength: browStrength });
          shader.fragmentShader = "uniform vec3 rookBrowPigment;\nuniform float rookBrowStrength;\n"
            + shader.fragmentShader.replace("#include <map_fragment>", `
              #include <map_fragment>
              if (rookBrowStrength > 0.0) {
                // A pigment over the native strands makes blonde visible even
                // though the source RGB is dark. Keep texture alpha untouched.
                float strand = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                float detail = 0.45 + 0.90 * sqrt(clamp(strand * 8.0, 0.0, 1.0));
                diffuseColor.rgb = rookBrowPigment * detail;
              }
            `);
        };
        continue;
      }
      material.onBeforeCompile = (shader, renderer) => {
        previous.call(material, shader, renderer);
        Object.assign(shader.uniforms, {
          rookLipPigment: lipPigment, rookLipStrength: lipStrength,
          rookShadowPigment: shadowPigment, rookShadowStrength: shadowStrength,
          rookLinerStyle: linerStyle, rookLipShape: lipShape, rookLipPlacement: lipPlacement,
          rookLidShape: lidShape, rookLidPlacement: lidPlacement,
        });
        shader.vertexShader = "varying vec3 vRookFaceBind;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\nvRookFaceBind = position;",
        );
        shader.fragmentShader = `varying vec3 vRookFaceBind;
          uniform vec3 rookLipPigment, rookShadowPigment;
          uniform float rookLipStrength, rookShadowStrength, rookLinerStyle;
          uniform vec4 rookLipShape, rookLidShape;
          uniform vec2 rookLipPlacement, rookLidPlacement;
        ` + shader.fragmentShader.replace("#include <map_fragment>", `
          #include <map_fragment>
          float rookFaceDetail = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          #ifdef USE_MAP
            // Preserve the authored creases and lip seam independently of skin
            // pigment. A linear transfer keeps deep texture detail dark.
            rookFaceDetail = dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          #endif
          if ((rookShadowStrength > 0.0 || rookLinerStyle > 0.0) && vRookFaceBind.z > rookLidPlacement.y) {
            float u = (abs(vRookFaceBind.x) - rookLidShape.x) / rookLidShape.z;
            float y = vRookFaceBind.y - rookLidShape.y;
            float arch = max(0.0, 1.0 - u * u);
            float lid = y - (rookLidShape.w * arch + rookLidPlacement.x * u);
            float fade = 1.0 - smoothstep(0.88, 1.16, abs(u));
            if (rookShadowStrength > 0.0) {
              float shadow = smoothstep(-0.0007, 0.0010, lid)
                * (1.0 - smoothstep(0.0020, 0.0090, lid)) * fade;
              vec3 pigment = rookShadowPigment * (rookFaceDetail / 0.07);
              diffuseColor.rgb = mix(diffuseColor.rgb, pigment, shadow * rookShadowStrength);
            }
            if (rookLinerStyle > 0.0) {
              float outer = smoothstep(-0.90, 0.60, u);
              float thickness = 0.00075 + 0.00070 * outer;
              if (rookLinerStyle >= 2.0) thickness += 0.00125 * outer;
              float upper = (1.0 - smoothstep(thickness * 0.35, thickness, abs(lid - thickness * 0.45))) * fade;
              float wing = 0.0;
              if (rookLinerStyle >= 2.0) {
                float t = clamp((u - 0.78) / 0.70, 0.0, 1.0);
                float extension = smoothstep(0.76, 0.96, u) * (1.0 - smoothstep(1.38, 1.50, u));
                float sweep = 0.0020 + 0.0045 * t * t;
                wing = (1.0 - smoothstep(0.0003, 0.0018 - 0.0013 * t, abs(y - sweep))) * extension;
                if (rookLinerStyle > 2.0) {
                  float lower = -0.0035 * arch + rookLidPlacement.x * u;
                  float flick = mix(lower, 0.0001 + 0.0020 * t, smoothstep(0.84, 1.04, u));
                  float stroke = 1.0 - smoothstep(0.00055, 0.00115, abs(y - flick));
                  float taper = smoothstep(-0.30, 0.38, u) * (1.0 - smoothstep(1.35, 1.52, u));
                  wing = max(wing, stroke * taper);
                }
              }
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.009, 0.005, 0.008), 0.92 * max(upper, wing));
            }
          }
          if (rookLipStrength > 0.0 && vRookFaceBind.z > rookLipPlacement.y) {
            float side = abs(vRookFaceBind.x - rookLipPlacement.x) / rookLipShape.y;
            float seam = vRookFaceBind.y - rookLipShape.x;
            float height = seam > 0.0 ? rookLipShape.z : rookLipShape.w;
            float taper = max(0.0, 1.0 - side * side);
            float bow = seam > 0.0 ? 0.18 * (1.0 - smoothstep(0.0, 0.25, side)) : 0.0;
            float edge = height * taper * (1.0 - bow) - abs(seam);
            float mask = smoothstep(-0.0005, 0.0008, edge) * (1.0 - smoothstep(0.94, 1.04, side));
            vec3 pigment = rookLipPigment * (rookFaceDetail / 0.13);
            diffuseColor.rgb = mix(diffuseColor.rgb, pigment, mask * rookLipStrength);
          }
        `);
      };
    }
  });

  const apply = (look: CharacterLook) => {
    eyes(look);
    // Older male creators persisted `rose` while labelling it "No makeup".
    // Preserve those saved faces; the shared `soft-rose` choice is real pigment.
    lipStrength.value = look.lipstick && look.appearance.makeup !== "rose" ? .88 : 0;
    if (look.lipstick) lipPigment.value.set(look.lipstick);
    shadowStrength.value = look.eyeshadow ? .64 : 0;
    if (look.eyeshadow) shadowPigment.value.set(look.eyeshadow);
    const liner = look.appearance.eyeliner;
    linerStyle.value = liner === "graphic" ? 3 : liner === "cat-eye" ? 2 : liner === "classic" ? 1 : 0;
    const brow = look.brow ?? (look.appearance.hair_color !== "original" || look.appearance.hair_palette?.base ? look.hair : undefined);
    browStrength.value = brow ? 1 : 0;
    if (brow) browPigment.value.set(brow);
    // This helper runs after palette application. Neutralize its legacy brow
    // multiplier so pigment is applied once; reset keeps the exact authored RGB.
    for (const { material, authored } of brows) material.color.copy(authored);
  };
  return Object.assign(apply, { ready: eyes.ready, dispose: eyes.dispose, sampleEyeEffect: eyes.sampleEyeEffect });
}
