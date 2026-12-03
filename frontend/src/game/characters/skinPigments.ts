import type { Color } from "three";

// Linear reflectance gains for the new light complexions. A normal sRGB color
// multiplier can only darken a baked skin map, even when its swatch looks pale.
// These modest gains preserve the authored pores, shading and lip variation.
const lightComplexions: Record<string, readonly [number, number, number]> = {
  alabaster: [1.42, 1.57, 1.64],
  pearl: [1.28, 1.32, 1.43],
  ivory: [1.38, 1.48, 1.39],
  "light-rose": [1.26, 1.18, 1.25],
  "light-peach": [1.30, 1.25, 1.17],
};

/** Apply only to cloned skin materials; old saved skin IDs keep their behavior. */
export function applyLightSkinTone(color: Color, id: string, authored: Color): boolean {
  const gain = lightComplexions[id];
  if (!gain) return false;
  color.setRGB(authored.r * gain[0], authored.g * gain[1], authored.b * gain[2]);
  return true;
}
