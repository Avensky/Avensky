import replacements from "../../../../packages/wardrobe-catalog/retired-hair.json";
import type { CharacterChoice } from "./characterCatalog";

const retired = new Map(Object.entries(replacements));

export function savedHairId(id: string) {
  return retired.get(id) ?? id;
}

export function restoreRetiredHair(choice: CharacterChoice): CharacterChoice {
  const appearance = choice.appearance;
  if (!appearance || choice.id !== "mara-vega") return choice;
  const hair = savedHairId(appearance.hair);
  if (hair === appearance.hair) return choice;
  const hair_groom = appearance.hair === "hair-07"
    ? { pieces: {}, volume: 0, thickness: 0, bangs: false, crown_braid: false } : undefined;
  return { ...choice, appearance: { ...appearance, hair, hair_groom } };
}
