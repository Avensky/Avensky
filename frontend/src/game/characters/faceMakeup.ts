import { Color } from "three";

const liners = ["none", "classic", "cat-eye", "graphic", "flick", "kohl", "azure"];

export function eyelinerStyle(id?: string) {
  return Math.max(0, liners.indexOf(id ?? "none"));
}

export function createBlush() {
  const blushPigment = { value: new Color() }, blushStrength = { value: 0 };
  return {
    uniforms: { blushPigment, blushStrength },
    select(color?: string) {
      blushStrength.value = color ? .46 : 0;
      if (color) blushPigment.value.set(color);
    },
  };
}

// Bind-space metres. Use each rig's existing lid landmarks so blush stays on
// the moving skin and the strokes follow the lashes through blinks and smiles.
export const FACE_MAKEUP_GLSL = `
  uniform vec3 blushPigment;
  uniform float blushStrength;

  vec3 cheekBlush(vec3 skin, vec3 point, vec2 eye, float front) {
    if (blushStrength <= 0.0 || point.z <= front) return skin;
    vec2 cheek = vec2(abs(point.x), point.y) - eye - vec2(0.010, -0.025);
    cheek.y -= 0.28 * cheek.x;
    float weight = 1.0 - smoothstep(0.0, 1.0, length(cheek / vec2(0.025, 0.016)));
    weight *= smoothstep(front, front + 0.014, point.z);
    // Preserve skin detail and adapt pigment to the selected complexion.
    const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
    float tone = dot(skin, luma) / (0.12 + 0.60 * dot(blushPigment, luma));
    return mix(skin, blushPigment * tone, weight * blushStrength);
  }

  // The liner begins at the upper lash margin. The native eye's inner corner
  // is shorter and its lower waterline sits above the fitted lid landmark.
  float lashLine(float u, bool dorian, bool vesper) {
    if (dorian) {
      float d = u - 0.22;
      return 0.00745 - 0.0049 * d * d - 0.00145 * smoothstep(0.70, 0.85, u);
    }
    return (vesper ? 0.0052 : 0.00565) - 0.0071 * u * u;
  }

  float waterline(float u, bool dorian, bool vesper) {
    if (dorian) return 0.0017 + 0.0035 * smoothstep(0.47, 0.85, u);
    if (vesper) return -0.00465 + 0.00375 * u * u + 0.0030 * smoothstep(0.29, 0.80, u);
    return -0.00195 + 0.0008 * u * u - 0.0010 * smoothstep(0.3, 0.8, -u) + 0.0031 * smoothstep(0.42, 0.82, u);
  }

  vec3 fittedEyeliner(vec3 skin, float style, float u, float y, float thickness, bool dorian, bool vesper) {
    float inner = dorian ? smoothstep(-0.59, -0.24, u) : smoothstep(-0.80, -0.45, u);
    float line = lashLine(u, dorian, vesper);
    if (style == 5.0) {
      // Kohl: feather both lash lines without extending into a wing.
      float top = 1.0 - smoothstep(0.0005, 0.0038, abs(y - line - 0.0005));
      float bottom = 1.0 - smoothstep(0.0004, 0.0030, abs(y - waterline(u, dorian, vesper) + 0.0003));
      float smudge = max(top, bottom * 0.88) * inner * (1.0 - smoothstep(0.66, 0.88, u));
      return mix(skin, vec3(0.008, 0.006, 0.009), 0.90 * smudge);
    }
    // Fine flick in brown, or an extended sapphire wing (#205dbb in linear RGB).
    bool fine = style == 4.0;
    vec3 ink = fine ? vec3(0.050, 0.016, 0.008) : vec3(0.01444, 0.10946, 0.49693);
    float end = fine ? 1.29 : 1.56;
    float t = clamp((u - 0.68) / (end - 0.68), 0.0, 1.0);
    float sweep = (dorian ? 0.0058 : 0.0027) + (fine ? 0.0035 : 0.0055) * t * t;
    float stroke = mix(line + (fine ? 0.0005 : 0.0011), sweep, smoothstep(0.62, 0.82, u));
    float width = mix(fine ? thickness * 0.74 : 0.0010 + thickness * 0.83, 0.0003, t);
    float mask = 1.0 - smoothstep(0.40 * width, width, abs(y - stroke));
    return mix(skin, ink, 0.92 * mask * inner * (1.0 - smoothstep(end - 0.1, end, u)));
  }

  vec3 classicEyeliner(vec3 skin, float style, float u, float y, float lid, float lowerLid, float fade,
                        bool dorian, float thickness, float outerLid) {
    // Classic, cat eye and double wing retain their original rig-specific fit.
    if (style >= 2.0) thickness += (dorian ? 0.00125 : 0.0028) * outerLid;
    float upper = (1.0 - smoothstep(thickness * (dorian ? 0.35 : 0.45), thickness, abs(lid - thickness * 0.45))) * fade;
    float wing = 0.0;
    if (style >= 2.0) {
      float t = clamp((u - 0.78) / (dorian ? 0.70 : 0.86), 0.0, 1.0);
      float extension = dorian ? smoothstep(0.76, 0.96, u) * (1.0 - smoothstep(1.38, 1.50, u))
                               : smoothstep(0.72, 0.94, u) * (1.0 - smoothstep(1.52, 1.66, u));
      float sweep = dorian ? 0.0020 + 0.0045 * t * t : 0.0038 + 0.0044 * t * t;
      float width = dorian ? 0.0018 - 0.0013 * t : 0.0024 - 0.0016 * t;
      wing = (1.0 - smoothstep(dorian ? 0.0003 : 0.0004, width, abs(y - sweep))) * extension;
      if (style == 3.0) {
        float tip = dorian ? 0.0001 + 0.0020 * t : 0.0016 + 0.0024 * t;
        float flick = mix(lowerLid, tip, smoothstep(dorian ? 0.84 : 0.85, 1.04, u));
        float stroke = 1.0 - smoothstep(dorian ? 0.00055 : 0.00095, dorian ? 0.00115 : 0.0021, abs(y - flick));
        float taper = dorian ? smoothstep(-0.30, 0.38, u) * (1.0 - smoothstep(1.35, 1.52, u))
                             : smoothstep(-0.34, 0.35, u) * (1.0 - smoothstep(1.50, 1.68, u));
        wing = max(wing, stroke * taper);
      }
    }
    vec3 ink = dorian ? vec3(0.009, 0.005, 0.008) : vec3(0.010, 0.006, 0.010);
    return mix(skin, ink, 0.92 * max(upper, wing));
  }

  vec3 eyeliner(vec3 skin, float style, float u, float y, float lid, float lowerLid, float fade, bool dorian, bool vesper) {
    float outerLid = smoothstep(dorian ? -0.90 : -0.85, 0.60, u);
    float thickness = dorian ? 0.00075 + 0.00070 * outerLid : 0.0011 + 0.0010 * outerLid;
    vec3 result = skin;
    if (style >= 4.0) result = fittedEyeliner(skin, style, u, y, thickness, dorian, vesper);
    else result = classicEyeliner(skin, style, u, y, lid, lowerLid, fade, dorian, thickness, outerLid);
    return result;
  }
`;
