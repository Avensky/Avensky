import { Color, Vector3, Vector4, type MeshStandardMaterial } from "three";
import { removeBrowShadow } from "./browAtlas.ts";
import { browProfile, type BrowAdjustments } from "./browShape.ts";

// The same profile drives the inverse UV lookup and the fallback for rigs
// without a fit surface. Fitted strands already carry their final positions.
const browUniforms = `
  uniform float browStyleStrength;
  uniform vec3 browCurve;
  uniform vec4 browSize;
  vec3 eyebrowTransform(float x) {
    float arch = smoothstep(0.009, 0.036, x) * (1.0 - smoothstep(0.041, 0.054, x));
    float u = (x - 0.028) / 0.024;
    float bend = max(0.0, 1.0 - u * u);
    float peak = max(0.0, 1.0 - abs(x - 0.038) / (x < 0.038 ? 0.027 : 0.015));
    float tail = smoothstep(0.019, 0.051, x);
    float rise = browSize.z + browStyleStrength * arch + dot(browCurve, vec3(bend, peak, tail));
    float excess = max(0.0, -0.0035 - rise);
    return vec3(browSize.w * smoothstep(0.0, 0.006, x) * (1.0 - 0.65 * tail),
      rise + excess * excess / (0.002 + excess),
      clamp(browSize.x * (1.0 - browSize.y * tail), 0.42, 1.7));
  }
`;

/** Retain authored strand detail, skinning, facial animation and actor-owned pigment. */
export function prepareBrowStyle(materials: Iterable<MeshStandardMaterial>, female: boolean, dorian: boolean, fitted?: MeshStandardMaterial) {
  const strength = { value: 0 }, tint = { value: new Color() }, tintStrength = { value: 0 };
  const curve = { value: new Vector3() }, size = { value: new Vector4(1, 0, 0, 0) };
  const rig = dorian ? "dorian" : female ? "vesper" : "villager";
  const owned = [...materials];
  // A face-only Rook preview has no separate hairs to replace the baked brow.
  const nativeBrows = dorian && owned.some(material => material.name === "Rook_Brows");
  for (const material of owned) {
    if (material === fitted) continue;
    const skin = dorian ? nativeBrows && material.name === "Rook_SkinFace" : material.name === "MAT_SkinFace";
    if (!skin && material.name !== (dorian ? "Rook_Brows" : "MAT_LashBrow")) continue;
    // The female strand atlas separates lashes (U=.56–.72) from brows (U=.84–1).
    const browMask = dorian ? "1.0" : female ? "step(0.8, uv.x)" : "smoothstep(1.730, 1.736, position.y)";
    const centre = dorian ? 1.676 : female ? 1.575 : 1.737;
    const previous = material.onBeforeCompile.bind(material);
    const previousKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => previousKey + "|brow-style-v3-" + rig + (skin ? "-skin" : "-strands");
    material.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      if (skin && dorian) {
        shader.fragmentShader = removeBrowShadow(shader.fragmentShader, rig);
        return;
      }
      Object.assign(shader.uniforms, { browStyleStrength: strength, browCurve: curve, browSize: size });
      if (skin) {
        Object.assign(shader.uniforms, { bakedBrowTint: tint, bakedBrowTintStrength: tintStrength });
        shader.fragmentShader = browUniforms + "uniform float bakedBrowTintStrength;\nuniform vec3 bakedBrowTint;\n"
          + removeBrowShadow(shader.fragmentShader, rig);
      } else {
        shader.vertexShader = browUniforms + shader.vertexShader.replace(
          "#include <begin_vertex>", `
            #include <begin_vertex>
            vec3 browChange = eyebrowTransform(abs(position.x));
            float browWeight = ${browMask};
            float browLift = (browChange.y + (position.y - ${centre}) * (browChange.z - 1.0)) * browWeight;
            transformed.x += sign(position.x) * browChange.x * browWeight;
            transformed.y += browLift;
            transformed.z -= 0.25 * browLift;
          `,
        );
      }
    };
  }
  return (style?: string, pigment?: string, adjustments?: BrowAdjustments) => {
    const p = browProfile(style, adjustments);
    strength.value = p.arch;
    curve.value.set(p.round, p.angle, p.tail);
    size.value.set(p.thickness, p.taper, p.height, p.spacing);
    tintStrength.value = pigment ? 1 : 0;
    if (pigment) tint.value.set(pigment);
  };
}
