import { characterAppearance, type CharacterChoice } from "./characterCatalog";
import { clothingColorKey } from "./clothingPieces";


export type PreviewSlot = "hairstyle" | "prop";

// An item can be inspected over a clothing trial. Only its own fields may enter the save.
export function applyWardrobeItem(base: CharacterChoice, source: CharacterChoice, slot: PreviewSlot): CharacterChoice {
  const appearance = characterAppearance(base);
  const item = characterAppearance(source);
  if (slot === "hairstyle") {
    return { ...base, appearance: { ...appearance, hair: item.hair, hair_groom: item.hair_groom } };
  }
  const key = clothingColorKey(source, "bag");
  const colors = { ...appearance.item_colors };
  if (item.item_colors?.[key]) colors[key] = item.item_colors[key];
  else delete colors[key];
  return { ...base, prop: source.prop, appearance: { ...appearance,
    item_colors: Object.keys(colors).length ? colors : undefined } };
}
