/** Native Rook pigment reference, in sRGB like the saved eye-color palette. */
export const NATIVE_IRIS_REFERENCE = "#68422b";

/** Vesper's existing bind-space iris, shared by both adapters. */
export const VESPER_IRIS_GLSL = `
  vec3 vesperIris(vec2 eye, vec3 color) {
    float radial = length(eye);
    float streak = sin(atan(eye.y, eye.x + 0.00001) * 31.0 + radial * 14.0);
    vec3 pigment = color * (0.78 + 0.14 * streak);
    pigment *= 1.0 - 0.73 * smoothstep(0.78, 1.0, radial);
    return mix(vec3(0.0015), pigment, smoothstep(0.36, 0.44, radial));
  }
`;

/** Recolor the authored fibers; keep the artist's pupil, rim and catchlights. */
export const AUTHORED_IRIS_TINT_GLSL = `
  vec3 tintIrisPigment(vec3 sourceRgb, vec3 targetRgb, vec3 referenceRgb, float neutralPigment) {
    vec3 source = clamp(sourceRgb, vec3(0.0), vec3(1.0));
    vec3 target = clamp(targetRgb, vec3(0.001), vec3(0.999));
    vec3 reference = clamp(referenceRgb, vec3(0.001), vec3(0.999));
    // A monotonic transfer keeps the source's fine contrast. Unlike a pigment
    // brightness floor, black stays black and white stays white.
    vec3 gain = target * (vec3(1.0) - reference)
      / (reference * (vec3(1.0) - target));
    vec3 transferred = source * gain / (vec3(1.0) - source + source * gain);
    float brightest = max(source.r, max(source.g, source.b));
    float darkest = min(source.r, min(source.g, source.b));
    float chroma = (brightest - darkest) / max(brightest, 0.00001);
    float detail = dot(source, vec3(0.2126, 0.7152, 0.0722));
    // Neutral reflections and the deep pupil/rim remain the original pixels.
    float pigment = mix(smoothstep(0.04, 0.20, chroma), 1.0, neutralPigment)
      * smoothstep(0.002, 0.018, detail)
      * (1.0 - smoothstep(0.45, 0.90, darkest));
    return mix(sourceRgb, transferred, pigment);
  }
  vec3 tintAuthoredIris(vec3 sourceRgb, vec3 targetRgb, vec3 referenceRgb) {
    return tintIrisPigment(sourceRgb, targetRgb, referenceRgb, 0.0);
  }
`;

const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const smooth = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};
const fromSrgb = (value: number) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
const toSrgb = (value: number) => value <= .0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - .055;
const rgb = (hex: string) => [1, 3, 5].map(offset => fromSrgb(parseInt(hex.slice(offset, offset + 2), 16) / 255));

/** The same linear-light transfer as the actor shader, for cached 2D thumbnails. */
export function tintNativeIrisPixels(source: Uint8ClampedArray, color: string): Uint8ClampedArray {
  return tintIrisPixels(source, color, NATIVE_IRIS_REFERENCE);
}

/** Authored gray irises have neutral pigment too; bright glints and pupils stay intact. */
export function tintIrisPixels(source: Uint8ClampedArray, color: string, referenceColor: string, neutralPigment = false): Uint8ClampedArray {
  const output = source.slice();
  if (!/^#[\da-f]{6}$/i.test(color) || !/^#[\da-f]{6}$/i.test(referenceColor)) return output;
  const reference = rgb(referenceColor).map(value => clamp(value, .001, .999)), target = rgb(color).map(value => clamp(value, .001, .999));
  const gain = target.map((value, i) => value * (1 - reference[i]) / (reference[i] * (1 - value)));
  for (let offset = 0; offset < source.length; offset += 4) {
    const red = fromSrgb(source[offset] / 255), green = fromSrgb(source[offset + 1] / 255), blue = fromSrgb(source[offset + 2] / 255);
    const brightest = Math.max(red, green, blue), darkest = Math.min(red, green, blue);
    const chroma = (brightest - darkest) / Math.max(brightest, .00001);
    const detail = .2126 * red + .7152 * green + .0722 * blue;
    const pigment = (neutralPigment ? 1 : smooth(.04, .20, chroma)) * smooth(.002, .018, detail) * (1 - smooth(.45, .90, darkest));
    if (pigment === 0) continue;
    for (let channel = 0; channel < 3; channel++) {
      const value = channel === 0 ? red : channel === 1 ? green : blue;
      const transferred = value * gain[channel] / (1 - value + value * gain[channel]);
      output[offset + channel] = Math.round(255 * toSrgb(clamp(value + (transferred - value) * pigment)));
    }
  }
  return output;
}
