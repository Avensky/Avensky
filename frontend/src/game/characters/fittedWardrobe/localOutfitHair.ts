import { characterAppearance, type CharacterChoice } from "../characterCatalog";
import fittedHair from "../../../../../packages/wardrobe-catalog/fitted-hair.json";
import { normalizeHairPalette, type HairPalette } from "./hairColors";
import { normalizeHairGroom, type HairGroom } from "./hairGroom";

type LegacyLocalOutfit = CharacterChoice & {
  localHair?: { id: string; palette: HairPalette; original: boolean; groom?: HairGroom };
};

function fittedOutfitHair(id: string | undefined) {
  // The local fitting room used a separate ID for the original-card fit.
  const savedId = id === "hair-07" ? "Flora_01" : id === "Space_Buns_Original_Cards" ? "Space_Buns" : id;
  return fittedHair.find(style => style.id === savedId);
}

/** Older device saves stored the fitting room's visible hair outside CharacterChoice. */
export function restoreLocalOutfitHair(outfit: LegacyLocalOutfit): CharacterChoice {
  if (!outfit.localHair) return outfit;
  const { localHair, ...choice } = outfit;
  if (choice.id !== "mara-vega") return choice;
  const style = fittedOutfitHair(localHair.id);
  if (!style && localHair.id !== "stock") return choice;
  if (!style) return { ...choice, appearance: { ...characterAppearance(choice), hair: "natural", hair_groom: undefined } };
  return { ...choice, appearance: { ...characterAppearance(choice), hair: style.id, hair_color: "original",
    hair_palette: localHair.original !== false ? undefined : normalizeHairPalette(localHair.palette),
    hair_groom: localHair.id === "hair-07" ? { pieces: {}, volume: 0, thickness: 0, bangs: false, crown_braid: false }
      : style.editableGroom && localHair.groom ? normalizeHairGroom(localHair.groom) : undefined } };
}

export function localOutfitHairLabel(outfit: LegacyLocalOutfit) {
  return outfit.localHair?.id === "stock" ? "Long braid and bonnet"
    : fittedOutfitHair(outfit.localHair?.id ?? outfit.appearance?.hair)?.label;
}
