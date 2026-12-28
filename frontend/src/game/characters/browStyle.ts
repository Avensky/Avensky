import { Color, ShaderChunk, Vector3, Vector4, type MeshStandardMaterial } from "three";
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

// Vesper's face color map also contains painted brow strands. The two arches
// occupy mirror-image strips of the original 1024² atlas, above the lashes.
const vesperSkin = ShaderChunk.map_fragment.replace("vec4 sampledDiffuseColor = texture2D( map, vMapUv );", `
  vec2 browUv = vMapUv;
  float fromCenter = abs(browUv.x - 0.5);
  float strip = smoothstep(0.022, 0.037, fromCenter) * (1.0 - smoothstep(0.150, 0.170, fromCenter));
  float browLine = mix(0.520, 0.491, smoothstep(0.038, 0.142, fromCenter));
  if (strip > 0.0) {
    vec3 offset = eyebrowTransform(fromCenter * 0.34);
    float dy = browUv.y - browLine;
    // A narrow brow must never sample the neighbouring eyelash strip.
    float area = strip * (1.0 - (dy < 0.0 ? smoothstep(0.032, 0.046, -dy) : smoothstep(0.023, 0.032, dy)));
    float desired = (dy + offset.y * 3.2) / offset.z;
    float bounded = clamp(desired, min(-0.020, dy), max(0.020, dy));
    browUv.x -= sign(browUv.x - 0.5) * offset.x / 0.34 * area;
    browUv.y += (bounded - dy) * area;
  }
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
  const curve = { value: new Vector3() }, size = { value: new Vector4(1, 0, 0, 0) };
  for (const material of materials) {
    if (material === fitted) continue;
    const baked = female && !dorian && material.name === "MAT_SkinFace";
    if (!baked && material.name !== (dorian ? "Rook_Brows" : "MAT_LashBrow")) continue;
    // The female strand atlas separates lashes (U=.56–.72) from brows (U=.84–1).
    const browMask = dorian ? "1.0" : female ? "step(0.8, uv.x)" : "smoothstep(1.730, 1.736, position.y)";
    const centre = dorian ? 1.676 : female ? 1.575 : 1.737;
    const previous = material.onBeforeCompile.bind(material);
    const previousKey = material.customProgramCacheKey();
    material.customProgramCacheKey = () => previousKey + "|brow-style-v2-" + (baked ? "skin" : dorian ? "dorian" : female ? "vesper" : "villager");
    material.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      Object.assign(shader.uniforms, { browStyleStrength: strength, browCurve: curve, browSize: size });
      if (baked) {
        Object.assign(shader.uniforms, { bakedBrowTint: tint, bakedBrowTintStrength: tintStrength });
        shader.fragmentShader = browUniforms + "uniform float bakedBrowTintStrength;\nuniform vec3 bakedBrowTint;\n"
          + shader.fragmentShader.replace("#include <map_fragment>", vesperSkin);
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
