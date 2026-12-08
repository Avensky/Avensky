import appearanceOptions from "../../../../packages/wardrobe-catalog/character-appearance.json";
import textures from "../../../../packages/wardrobe-catalog/eye-textures.json";
import type { CharacterAppearance } from "./characterCatalog";

export type EyeAppearance = { type: string; color: string };
export type EyeChannel = "eye_type" | "eye_color";

export const EYE_EFFECTS = appearanceOptions.eye_effect;
export const EYE_TYPES = appearanceOptions.eye_type;
// Texture IDs remain valid in eye_color for existing saves, but are presented
// as types in the shared editor. Opening the editor never rewrites the save.
export const EYE_COLORS = appearanceOptions.eye_color
  .filter(option => !textures.some(texture => texture.id === option.id))
  .map(option => option.id === "original" ? { ...option, label: "Original color" } : option);

export function resolveEyeAppearance(appearance: Pick<CharacterAppearance, "eye_type" | "eye_color">): EyeAppearance {
  const legacyTexture = textures.find(texture => texture.id === appearance.eye_color);
  const explicitType = EYE_TYPES.some(option => option.id === appearance.eye_type) ? appearance.eye_type : undefined;
  return {
    type: explicitType ?? legacyTexture?.id ?? "original",
    color: EYE_COLORS.some(option => option.id === appearance.eye_color) ? appearance.eye_color! : "original",
  };
}

/** Normalize only an intentional edit, carrying the other eye channel forward. */
export function eyeAppearancePatch(appearance: Pick<CharacterAppearance, "eye_type" | "eye_color">, channel: EyeChannel, value: string) {
  const current = resolveEyeAppearance(appearance);
  const options = channel === "eye_type" ? EYE_TYPES : EYE_COLORS;
  if (!options.some(option => option.id === value)) return {};
  return { eye_type: channel === "eye_type" ? value : current.type, eye_color: channel === "eye_color" ? value : current.color };
}

export function eyePigmentColor(appearance: Pick<CharacterAppearance, "eye_type" | "eye_color">, female = false) {
  const eyes = resolveEyeAppearance(appearance);
  const color = EYE_COLORS.find(option => option.id === eyes.color);
  if (color && "color" in color && color.color) return color.color;
  if (eyes.type === "rook-native") return "#68422b";
  if (eyes.type === "vesper-native") return "#8a7347";
  return textures.find(texture => texture.id === eyes.type)?.color ?? (female ? "#8a7347" : "#68422b");
}
