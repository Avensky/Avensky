import type { CharacterChoice } from "../characters/characterCatalog";
import { validRookWardrobe } from "../characters/rookWardrobeValidation";
import characters from "../../../../packages/wardrobe-catalog/characters.json";
import appearanceOptions from "../../../../packages/wardrobe-catalog/character-appearance.json";
import fittedHair from "../../../../packages/wardrobe-catalog/fitted-hair.json";
import wardrobe from "../../../../packages/wardrobe-catalog/character-wardrobe.json";
import garments from "../../../../packages/wardrobe-catalog/character-garments.json";
import village from "../../../../packages/wardrobe-catalog/character-village-pieces.json";
import discovered from "../../../../packages/wardrobe-catalog/discovered-wardrobe-garments.json";
import fitted from "../../../../packages/wardrobe-catalog/fitted-garments.json";
import swimwear from "../../../../packages/wardrobe-catalog/swimwear-exports.json";
import pieces from "../../../../packages/wardrobe-catalog/character-clothing-pieces.json";
import drivers from "../../../../packages/wardrobe-catalog/vehicle-drivers.json";

// Public rooms currently admit ten players; leave bounded room for future
// capacity changes. Cosmetic records never contain asset URLs or profile data.
export const MAX_HUB_CHARACTERS = 64;
const choiceKeys = ["id", "outfit", "driver_id", "appearance", "prop", "wardrobe", "garments", "wardrobeTrial", "wardrobeEase", "removedClothing", "bra", "rookWardrobe"];
const appearanceKeys = [...Object.keys(appearanceOptions), "accent", "item_colors", "animation_fit", "bra_style", "briefs_style", "hair_palette", "hair_groom", "brow_adjustments"];
const browKeys = ["thickness", "height", "spacing", "curvature"];
const requiredAppearance = ["hair", "hair_color", "skin", "headwear", "color"];
const hairPieces = ["crown", "bangs", "left-side", "right-side", "left-braid", "right-braid", "nape", "bun", "ponytail"];
const removals = ["top", "corset", "skirt", "shoes", "socks", "hat", "bow", "bonnet-bow", "harness", "bracer", "dress", "sleeves", "belt", "underskirt", "village-skirt", "outer-skirt", "coat"];
const garmentCatalog: { id: string; slot: string; piece: string; retired?: boolean }[] = [...garments, ...village, ...discovered, ...fitted, ...swimwear];
const garmentSlots = [...new Set(garmentCatalog.map(item => item.slot))];
const paletteKeys = ["base", "roots", "highlights", "tips", "highlightStrength", "tipBlend"];
const dyeKeys = ["color", "accent", "panel", "lining", "hardware", "laces", "closure", "finish"];

type RecordValue = Record<string, unknown>;
function record(value: unknown): value is RecordValue {
  return Boolean(value && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null));
}
function keys(value: unknown, allowed: readonly string[]): value is RecordValue {
  return record(value) && Object.keys(value).length <= allowed.length && Object.keys(value).every(key => allowed.includes(key));
}
const oneOf = (value: unknown, values: readonly string[]) => typeof value === "string" && values.includes(value);
const numberIn = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const hex = (value: unknown) => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value);
const optional = (value: unknown, valid: (value: unknown) => boolean) => value === undefined || valid(value);
export const hubActorId = (value: unknown): value is string => typeof value === "string"
  && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value) && !["constructor", "prototype", "__proto__"].includes(value);

function palette(value: unknown): boolean {
  return keys(value, paletteKeys) && ["base", "roots", "highlights", "tips"].every(key => hex(value[key]))
    && numberIn(value.highlightStrength, 0, 1) && numberIn(value.tipBlend, 0, 1);
}
function groom(value: unknown): boolean {
  return keys(value, ["pieces", "volume", "thickness", "bangs", "crown_braid"])
    && keys(value.pieces, hairPieces) && Object.values(value.pieces).every(palette)
    && numberIn(value.volume, 0, 1) && numberIn(value.thickness, -1, 1)
    && optional(value.bangs, flag => typeof flag === "boolean") && optional(value.crown_braid, flag => typeof flag === "boolean");
}
function itemColors(value: unknown, character: string): boolean {
  if (!record(value) || Object.keys(value).length > 128) return false;
  return Object.entries(value).every(([key, color]) => {
    if (key.length > 160) return false;
    const [variant, piece, extra] = key.split(":");
    if (extra !== undefined || !pieces.some(item => item.id === piece)) return false;
    const set = wardrobe.find(item => item.id === variant);
    const known = ["bra", "briefs"].includes(piece) ? character === "mara-vega" && (variant === "underwear"
      || garmentCatalog.some(item => item.id === variant && item.slot === piece && item.piece === piece))
      : characters.find(item => item.id === character)?.outfits.some(item => item.id === variant)
        || (character === "mara-vega" && (set || garmentCatalog.some(item => item.id === variant && item.piece === piece)))
        || (piece === "glasses" && ["round", "aviator"].includes(variant)) || (piece === "bag" && variant === "shop-bag");
    return Boolean(known) && keys(color, dyeKeys) && Object.entries(color).every(([field, entry]) =>
      field === "finish" ? oneOf(entry, ["original", "matte", "satin", "glossy"]) : hex(entry));
  });
}
function appearance(value: unknown, character: string): boolean {
  if (!keys(value, appearanceKeys) || requiredAppearance.some(key => typeof value[key] !== "string")) return false;
  const female = character === "mara-vega";
  for (const [field, options] of Object.entries(appearanceOptions)) {
    const entry = value[field];
    if (entry === undefined) continue;
    if (field === "color" && hex(entry)) continue;
    if (field === "hair" && fittedHair.some(item => item.id === entry
      && ((item.characterId ?? "mara-vega") === character || item.alsoFits === character))) continue;
    if (!options.some(item => item.id === entry && (!("characterId" in item) || !item.characterId || item.characterId === character))) return false;
  }
  if (!optional(value.accent, hex) || !optional(value.hair_palette, palette)
    || !optional(value.brow_adjustments, brow => keys(brow, browKeys) && browKeys.every(key => numberIn(brow[key], -1, 1)))
    || !optional(value.item_colors, colors => itemColors(colors, character))
    || !optional(value.animation_fit, fit => oneOf(fit, ["auto", "full", "fitted"]))
    || !optional(value.bra_style, style => female && style === "push-up")
    || !optional(value.briefs_style, style => female && oneOf(style, ["briefs", "boxer-briefs"]))) return false;
  if (value.hair_groom !== undefined) {
    if (!female || !fittedHair.some(item => item.id === value.hair && "editableGroom" in item && item.editableGroom)
      || !groom(value.hair_groom)) return false;
    const hair = value.hair_groom as RecordValue;
    if (value.hair !== "Flora_01" && (hair.bangs !== undefined || hair.crown_braid !== undefined)) return false;
  }
  return true;
}
function wardrobeChoice(value: unknown): boolean {
  return keys(value, ["set", "shirt", "waist", "cut"]) && wardrobe.some(item => item.id === value.set)
    && oneOf(value.shirt, ["none", "under", "over"]) && oneOf(value.waist, ["tucked", "over"])
    && optional(value.cut, cut => cut === "original" && value.set === "gothic-04" && value.waist === "over");
}

/** Accept the shared catalogs even when a particular device has no installed
 * model/LOD. A loading fallback must not rewrite another player's saved look. */
export function publicHubCharacter(value: unknown): value is CharacterChoice {
  if (!keys(value, choiceKeys) || !characters.some(item => item.id === value.id && item.outfits.some(outfit => outfit.id === value.outfit))) return false;
  const female = value.id === "mara-vega";
  if (!optional(value.driver_id, driver => {
    if (typeof driver !== "string" || driver.length > 80) return false;
    const suffix = female ? "-female" : "-male";
    if (!driver.endsWith(suffix)) return false;
    const vehicle = driver.slice(0, -suffix.length);
    return Object.hasOwn(drivers, vehicle) || /^custom-[a-f0-9]{32}$/i.test(vehicle);
  }) || !optional(value.appearance, look => appearance(look, value.id as string))
    || !optional(value.prop, prop => prop === "shop-bag")
    || !optional(value.wardrobe, choice => female && wardrobeChoice(choice))
    || !optional(value.wardrobeTrial, choice => female && wardrobeChoice(choice))
    || !optional(value.rookWardrobe, wardrobe => value.id === "jules-okafor" && validRookWardrobe(wardrobe))
    || !optional(value.bra, flag => female && typeof flag === "boolean")) return false;
  if (value.garments !== undefined && (!female || !keys(value.garments, garmentSlots)
    || !Object.entries(value.garments).every(([slot, id]) => garmentCatalog.some(item => !item.retired && item.slot === slot && item.id === id)))) return false;
  if (value.removedClothing !== undefined && (!Array.isArray(value.removedClothing) || value.removedClothing.length > removals.length
    || (!female && value.removedClothing.length > 0) || new Set(value.removedClothing).size !== value.removedClothing.length
    || !value.removedClothing.every(item => oneOf(item, removals)))) return false;
  if (value.wardrobeEase !== undefined) {
    const selected = value.wardrobeTrial ?? value.wardrobe;
    if (!female || ![1, 2].includes(value.wardrobeEase as number) || !record(selected) || selected.waist !== "over") return false;
  }
  return true;
}

export function decodeHubCharacters(message: RecordValue, room: number | null | undefined) {
  const { world_id: world, revision, characters: rows } = message;
  if (!Number.isSafeInteger(world) || (world as number) < 0 || world !== room
    || !Number.isSafeInteger(revision) || (revision as number) < 0 || !Array.isArray(rows) || rows.length > MAX_HUB_CHARACTERS) return null;
  const characters: Record<string, CharacterChoice> = Object.create(null);
  for (const row of rows) {
    if (!keys(row, ["id", "character"]) || !hubActorId(row.id) || Object.hasOwn(characters, row.id) || !publicHubCharacter(row.character)) return null;
    characters[row.id] = row.character;
  }
  return { world: world as number, revision: revision as number, characters };
}
