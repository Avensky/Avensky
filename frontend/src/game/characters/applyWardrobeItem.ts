import { characterAppearance, type CharacterChoice } from "./characterCatalog";
import { clothingColorKey } from "./clothingPieces";


export type AccessoryPreviewSlot = "glasses" | "headwear";
export type PreviewSlot = "hairstyle" | "prop" | AccessoryPreviewSlot;

// An item can be inspected over a clothing trial. Only its own fields may enter the save.
export function applyWardrobeItem(base: CharacterChoice, source: CharacterChoice, slot: PreviewSlot): CharacterChoice {
  const appearance = characterAppearance(base);
  const item = characterAppearance(source);
  if (slot === "hairstyle") {
    return { ...base, appearance: { ...appearance, hair: item.hair, hair_groom: item.hair_groom } };
  }
  const piece = slot === "prop" ? "bag" : slot === "glasses" ? "glasses" : "hat";
  const next = slot === "prop" ? { ...base, prop: source.prop, appearance }
    : { ...base, appearance: { ...appearance, [slot]: item[slot] } };
  const sourceKey = clothingColorKey(source, piece);
  // Legacy hats have outfit-scoped dyes. An accessory preview over another
  // outfit must copy its dye to the equipped outfit without equipping that trial.
  const key = clothingColorKey(next, piece);
  const colors = { ...appearance.item_colors };
  if (item.item_colors?.[sourceKey]) colors[key] = item.item_colors[sourceKey];
  else delete colors[key];
  return { ...next, appearance: { ...next.appearance,
    item_colors: Object.keys(colors).length ? colors : undefined } };
}
