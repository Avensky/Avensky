import { Color } from "three";
import appearanceOptions from "../../../../packages/wardrobe-catalog/character-appearance.json";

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

/** Apply only to cloned skin materials; retain the accepted light complexions. */
export function applyLightSkinTone(color: Color, id: string, authored: Color): boolean {
  const gain = lightComplexions[id];
  if (!gain) return false;
  color.setRGB(authored.r * gain[0], authored.g * gain[1], authored.b * gain[2]);
  return true;
}

const neutralToneIds = new Set(["sand", "beige", "olive", "golden", "warm", "umber", "deep", "mahogany", "espresso", "ebony"]);
const pigments = new Map(appearanceOptions.skin.filter(tone => neutralToneIds.has(tone.id)).map(tone => [tone.id, new Color(tone.color)]));
// The skin maps already contain warm pigmentation. Cancel that shared cast in
// linear light before adding the selected pigment, rather than multiplying two
// warm colors. These linear ratios come from neutral skin samples in the two
// authored maps (excluding Vesper's cheek blush). Keep local detail intact.
const skinReference = {
  rook: [1, .65, .57],
  villager: [1, .67, .56],
} as const;

export function applySkinTone(color: Color, id: string, authored: Color, rig: keyof typeof skinReference): boolean {
  if (applyLightSkinTone(color, id, authored)) return true;
  const pigment = pigments.get(id);
  if (!pigment) return false;
  const reference = skinReference[rig];
  color.setRGB(authored.r * pigment.r / reference[0], authored.g * pigment.g / reference[1], authored.b * pigment.b / reference[2]);
  return true;
}
