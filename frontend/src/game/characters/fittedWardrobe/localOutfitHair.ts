import { characterAppearance, type CharacterChoice } from "../characterCatalog";
import { restoreRetiredHair, savedHairId } from "../savedHair";
import fittedHair from "../../../../../packages/wardrobe-catalog/fitted-hair.json";
import { normalizeHairPalette, type HairPalette } from "./hairColors";
import { normalizeHairGroom, type HairGroom } from "./hairGroom";

type LegacyLocalOutfit = CharacterChoice & {
  localHair?: { id: string; palette: HairPalette; original: boolean; groom?: HairGroom };
};

function deviceHairId(id: string) {
  // The local fitting room used a separate ID for the original-card fit.
  return id === "Space_Buns_Original_Cards" ? "Space_Buns" : id;
}

/** Older device saves stored the fitting room's visible hair outside CharacterChoice. */
export function restoreLocalOutfitHair(outfit: LegacyLocalOutfit): CharacterChoice {
  if (!outfit.localHair) return restoreRetiredHair(outfit);
  const { localHair, ...choice } = outfit;
  if (choice.id !== "mara-vega") return choice;
  const appearance = characterAppearance(choice);
  if (localHair.id === "stock") return { ...choice, appearance: { ...appearance, hair: "natural", hair_groom: undefined } };
  const id = deviceHairId(localHair.id);
  const currentId = savedHairId(id);
  const style = fittedHair.find(style => style.id === currentId);
  if (!style && currentId !== "natural") return restoreRetiredHair(choice);
  // Keep the old ID until the common migration has restored its styling, including Long Waves.
  return restoreRetiredHair({ ...choice, appearance: { ...appearance, hair: id,
    hair_color: "original", hair_palette: localHair.original !== false ? undefined : normalizeHairPalette(localHair.palette),
    hair_groom: style?.editableGroom && localHair.groom ? normalizeHairGroom(localHair.groom) : undefined } });
}

export function localOutfitHairLabel(outfit: LegacyLocalOutfit) {
  const id = outfit.localHair?.id ?? outfit.appearance?.hair;
  if (!id) return;
  const hair = savedHairId(deviceHairId(id));
  return id === "stock" || (id !== "natural" && hair === "natural") ? "Long braid and bonnet"
    : fittedHair.find(style => style.id === hair)?.label;
}
