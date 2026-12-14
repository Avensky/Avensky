import cast from "../../../../packages/wardrobe-catalog/characters.json" with { type: "json" };
import options from "../../../../packages/wardrobe-catalog/character-appearance.json" with { type: "json" };
import wardrobe from "../../../../packages/wardrobe-catalog/character-wardrobe.json" with { type: "json" };
import type { CharacterChoice } from "./characterCatalog";
import { requiresVillageBonnet } from "./hairHeadwear.ts";
import { rookDriverDye } from "./rookWardrobeValidation.ts";

/** Gameplay LOD: only the silhouette and its broad color regions cross the wire. */
export type DriverAppearance = {
  body: "female" | "male" | "neutral";
  skin: string;
  hair: string;
  hairStyle: "short" | "long" | "none";
  headwear: "none" | "hat";
  headwearColor: string;
  top: string;
  bottom: string;
};

const hex = (value: unknown): value is string => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);

/** Validate once when accepting a snapshot, never in the animation loop. */
export function isDriverAppearance(value: unknown): value is DriverAppearance {
  if (!value || typeof value !== "object") return false;
  const item = value as DriverAppearance;
  return ["female", "male", "neutral"].includes(item.body)
    && ["short", "long", "none"].includes(item.hairStyle)
    && ["none", "hat"].includes(item.headwear)
    && [item.skin, item.hair, item.headwearColor, item.top, item.bottom].every(hex);
}

/** Match equipped profile colors without importing the fitting/GLB pipeline.
 * The server uses the same catalog and rules in alpha/character/driver.rs.
 */
export function driverAppearance(choice: CharacterChoice | null | undefined): DriverAppearance | null {
  const character = cast.find(item => item.id === choice?.id);
  const outfit = character?.outfits.find(item => item.id === choice?.outfit);
  if (!choice || !character || !outfit) return null;
  const female = character.id !== "jules-okafor";
  const appearance = choice.appearance;
  const requiresBonnet = character.id === "mara-vega" && requiresVillageBonnet(appearance?.hair);
  const optionColor = (field: "color" | "skin" | "hair_color", fallback: string) => {
    const id = appearance?.[field];
    if (field === "color" && hex(id)) return id;
    return options[field].find(item => item.id === id && id !== "original")?.color ?? fallback;
  };
  const fabric = optionColor("color", outfit.jacket);
  const original = !appearance || appearance.color === "original";
  const authored = wardrobe.find(item => item.id === choice.wardrobe?.set)?.gameplayColors;
  const variant = choice.wardrobe?.set ?? choice.outfit;
  const pieceColor = (piece: string, fallback = fabric) => {
    const key = requiresBonnet && piece === "hat" ? "village-bonnet:hat" : `${variant}:${piece}`;
    const color = appearance?.item_colors?.[key]?.color;
    return hex(color) ? color : fallback;
  };
  const dress = female && !choice.wardrobe && !["dockwear", "shop-crew"].includes(choice.outfit);
  // Classic includes its bonnet unless the effective full gown covers the head.
  // Saved replacements suppress the outfit gown even when those pieces are hidden.
  const outfitHood = choice.outfit === "medieval-05"
    && !wardrobe.some(set => set.id === choice.wardrobe?.set && !set.retired) && !choice.wardrobeTrial
    && !choice.garments?.top && !choice.garments?.skirt && !choice.garments?.pants && !choice.garments?.dress;
  const hood = (choice.garments?.dress === "medieval-05" || outfitHood)
    && !choice.removedClothing?.some(slot => ["dress", "top", "skirt", "outer-skirt"].includes(slot));
  const hat = requiresBonnet ? !hood : !dress && (character.id === "mara-vega" || appearance?.headwear === "hat");
  const top = pieceColor(dress ? "dress" : female ? "corset" : "coat", original ? authored?.top ?? fabric : fabric);
  return {
    body: female ? "female" : "male",
    skin: optionColor("skin", female ? "#d49673" : "#95553d"),
    hair: appearance?.hair_palette?.base ?? optionColor("hair_color", female ? "#7c573c" : "#2b2127"),
    hairStyle: female && appearance?.hair !== "cropped" ? "long" : "short",
    headwear: hat ? "hat" : "none",
    headwearColor: pieceColor("hat", "#e7cda0"),
    // Rook's starter shirt and legacy coat share the saved top color.
    top: female ? top : rookDriverDye(choice.rookWardrobe, "top") ?? pieceColor("shirt", top),
    bottom: rookDriverDye(choice.rookWardrobe, "bottom") ?? pieceColor(dress ? "dress" : female ? "skirt" : "pants", original ? authored?.bottom ?? fabric : fabric),
  };
}
