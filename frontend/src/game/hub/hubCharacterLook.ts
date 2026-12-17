import { CHARACTERS, ROOK_ID, VILLAGER_ID, characterLook, type CharacterChoice, type CharacterLook } from "../characters/characterCatalog";
import type { DriverAppearance } from "../characters/driverAppearance";

const fallbackRook: CharacterChoice = { id: ROOK_ID, outfit: "night-run" };
const fallbackVesper: CharacterChoice = { id: VILLAGER_ID, outfit: "dockwear" };
const npcChoices: Record<"uri" | "inez", CharacterChoice> = {
  uri: { id: ROOK_ID, outfit: "race-crew" },
  inez: { id: VILLAGER_ID, outfit: "shop-crew" },
};

function isHeroChoice(choice: CharacterChoice | null | undefined): choice is CharacterChoice {
  return Boolean(choice && (choice.id === ROOK_ID || choice.id === VILLAGER_ID)
    && CHARACTERS.find(character => character.id === choice.id)?.outfits.some(outfit => outfit.id === choice.outfit));
}

/** Full server identity wins. Callers may supply the saved local choice only for
 * the local actor; a legacy peer's coarse colors cannot identify its wardrobe.
 */
export function hubCharacterChoice({ authoritative, local, appearance }: {
  authoritative?: CharacterChoice | null; local?: CharacterChoice | null; appearance?: DriverAppearance;
} = {}): CharacterChoice {
  if (isHeroChoice(authoritative)) return authoritative;
  if (isHeroChoice(local)) return local;
  return appearance?.body === "female" ? fallbackVesper : fallbackRook;
}

/** Coarse colors are used only for authored NPCs or older peers without a full
 * descriptor. Never apply them over a saved choice's face, hair or clothing.
 */
export function hubCharacterLook(choice: CharacterChoice, appearance?: DriverAppearance): CharacterLook {
  const look = characterLook(hubCharacterChoice({ authoritative: choice, appearance }))!;
  if (!appearance) return look;
  const item_colors = { ...look.appearance.item_colors };
  for (const piece of ["coat", "corset", "sleeves", "shirt"] as const) {
    item_colors[`${look.outfit.id}:${piece}`] = { color: appearance.top };
  }
  for (const piece of ["pants", "skirt", "underskirt", "shorts"] as const) {
    item_colors[`${look.outfit.id}:${piece}`] = { color: appearance.bottom };
  }
  item_colors[`${look.outfit.id}:hat`] = { color: appearance.headwearColor };
  return {
    ...look, skin: appearance.skin, hair: appearance.hair, fabric: appearance.top,
    appearance: {
      ...look.appearance, skin: appearance.skin, hair_color: appearance.hair,
      hair_palette: { base: appearance.hair, roots: appearance.hair, highlights: appearance.hair, tips: appearance.hair,
        highlightStrength: 0, tipBlend: 0 },
      hair: appearance.hairStyle === "long" ? "natural" : "cropped",
      headwear: appearance.headwear, color: appearance.top, item_colors,
    },
  };
}

/** NPC identity is authored independently of whichever career is signed in. */
export function hubNpcCharacter(id: "uri" | "inez", appearance: DriverAppearance): CharacterLook {
  return hubCharacterLook(npcChoices[id], appearance);
}
