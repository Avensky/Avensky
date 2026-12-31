import styles from "../../../../packages/wardrobe-catalog/character-styles.json";
import { CHARACTER_PERSONALITIES, type CharacterPersonality } from "./characterPersonality";
import { ROOK_ID, VILLAGER_ID, availableHairStyles, characterAppearance, isEquippableOutfit, type CharacterChoice } from "./characterCatalog";

export type CharacterBody = "female" | "male";

export const CHARACTER_STYLES = styles;

export function styleName(id: string) {
  return styles.find(style => style.id === id)?.name ?? "Original look";
}

export function attitudeName(id: string) {
  return CHARACTER_PERSONALITIES.find(attitude => attitude.id === id)?.label;
}

export function styleLook(style: typeof styles[number], body: CharacterBody) {
  const outfit = style[body];
  const outfitId = body === "male" && !isEquippableOutfit({ id: ROOK_ID, outfit: outfit.outfit })
    ? style.male.previousOutfit : outfit.outfit;
  const itemColors = outfitId === "dorian-original-06" && outfit.color !== "original" ? {
    [`${outfitId}:shirt`]: { color: outfit.color },
    [`${outfitId}:collar`]: { color: outfit.accent },
  } : undefined;
  return { id: body === "female" ? VILLAGER_ID : ROOK_ID, identity: body, outfit: outfitId,
    appearance: { hair: body === "female" ? "Village_Braid_01" : "natural", hair_color: "original", skin: "original", headwear: "none",
      color: outfit.color, accent: outfit.accent, item_colors: itemColors, personality: style.attitude as CharacterPersonality } } satisfies CharacterChoice;
}

/** Starter kits own the outfit and its emotes. Appearance choices belong to the player. */
export function applyCreatorWardrobe(starter: CharacterChoice, previous?: CharacterChoice): CharacterChoice {
  const kit = starter.appearance ?? characterAppearance(starter);
  if (!previous) return { ...starter, appearance: { ...kit, makeup: starter.id === ROOK_ID ? "none" : "rose" } };
  const previousLook = characterAppearance(previous);
  // A wardrobe change on the same rig also preserves a saved private
  // hairstyle when its assets are temporarily unavailable on this device.
  const keepSavedHair = previous.id === starter.id;
  const nextStyles = availableHairStyles(starter.id);
  const paired = nextStyles.find(style => "pairedHair" in style && style.pairedHair === previousLook.hair);
  const hair = keepSavedHair || nextStyles.some(style => style.id === previousLook.hair)
    ? previousLook.hair : paired?.id ?? (starter.id === VILLAGER_ID ? "Village_Braid_01" : "natural");
  return { ...starter, appearance: {
    ...previousLook, hair, hair_groom: hair === previousLook.hair ? previousLook.hair_groom : undefined,
    face_shape: previous.id === starter.id ? previousLook.face_shape : undefined,
    color: kit.color, accent: kit.accent, headwear: kit.headwear,
    item_colors: kit.item_colors, bra_style: kit.bra_style, briefs_style: kit.briefs_style, personality: kit.personality,
  } };
}

export function creatorChoice(styleId: string, body: CharacterBody, previous?: CharacterChoice): CharacterChoice {
  const style = styles.find(entry => entry.id === styleId) ?? styles[0];
  return applyCreatorWardrobe(styleLook(style, body), previous);
}
