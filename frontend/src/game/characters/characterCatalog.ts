import type { BrowAdjustments } from "./browShape";
import { getRookLayer, rookLayerAvailable, type RookWardrobe } from "./rookWardrobe";
import { validRookWardrobe } from "./rookWardrobeValidation";
import type { HairPalette } from "./fittedWardrobe/hairColors";
import type { HairGroom } from "./fittedWardrobe/hairGroom";
import type { PieceColors } from "./clothingPieces";
import type { BriefsStyle } from "./wardrobeUnderwear";
import type { AnimationFit, CharacterPersonality } from "./characterPersonality";
import { restoreRetiredHair } from "./savedHair";
import { requiresVillageBonnet } from "./hairHeadwear";
import catalog from "../../../../packages/wardrobe-catalog/characters.json";
import appearanceOptions from "../../../../packages/wardrobe-catalog/character-appearance.json";
import fittedHair from "../../../../packages/wardrobe-catalog/fitted-hair.json";
import { corsetModelUrl, hasSeparateWardrobeTop, resolveWardrobe, wardrobeOverEase, type WardrobeChoice } from "./wardrobe";
import type { OverSkirtEase } from "./overSkirtEase";
import { getWardrobeGarment, removedWardrobeLayers, visibleWardrobeGarments, wardrobeGarmentModelUrl, type WardrobeGarmentChoice, type WardrobeRemoval } from "./wardrobeGarments";
import { findVehicleDriver, type VehicleDriver } from "./driverRoster";
import { eyePigmentColor } from "./eyeAppearance";

export const CHARACTERS = catalog.filter(item => item.id !== "niko-park");
export const CHARACTER_APPEARANCE_OPTIONS = appearanceOptions;
export type CharacterStyleField = keyof typeof appearanceOptions;
type OptionalAppearanceField = "eye_shape" | "eye_effect" | "brow_style" | "eye_type" | "eye_color" | "brow_color" | "glasses" | "tattoo" | "makeup" | "eyeshadow" | "eyeliner" | "blush" | "face_shape";
export type CharacterAppearance = Record<Exclude<CharacterStyleField, OptionalAppearanceField>, string>
  & Partial<Record<OptionalAppearanceField, string>> & {
    hair_palette?: HairPalette; hair_groom?: HairGroom; accent?: string; item_colors?: Record<string, PieceColors>; personality?: CharacterPersonality; animation_fit?: AnimationFit;
    brow_adjustments?: BrowAdjustments;
    bra_style?: "push-up";
    briefs_style?: BriefsStyle;
  };

export const OUTFIT_THEMES = [
  { name: "Gothic Pink", color: "#101015", accent: "#ff2d95" },
  { name: "Pink", color: "#ef88b6", accent: "#7d315a" },
  { name: "Pastels", color: "#c7b8ec", accent: "#b5dece" },
  { name: "Vibrant", color: "#6f38df", accent: "#ff9434" },
  { name: "White", color: "#ffffff", accent: "#ffffff" },
  { name: "Yellow", color: "#edbf44", accent: "#fff1ad" },
  { name: "Blue", color: "#2566b3", accent: "#9ed6f1" },
  { name: "Red", color: "#b62235", accent: "#f0736f" },
  { name: "Red + Black", color: "#b62235", accent: "#101015" },
  { name: "Black + Red", color: "#101015", accent: "#b62235" },
  { name: "Ivory + Gold", color: "#f4e6cc", accent: "#b88636" },
  { name: "Navy + Silver", color: "#26395e", accent: "#bcc9d6" },
  { name: "Midnight Circuit", color: "#171d36", accent: "#56e9ff" },
  { name: "Harbor Crew", color: "#263a35", accent: "#efaf6a" },
  { name: "Black Cherry", color: "#2d1d28", accent: "#a84a70" },
  { name: "Night Harbor", color: "#1c2c39", accent: "#56868c" },
] as const;
export const CHARACTER_IDENTITIES = [
  { id: "male", label: "Male" }, { id: "female", label: "Female" }, { id: "nonbinary", label: "Nonbinary" },
] as const;
export type CharacterIdentity = typeof CHARACTER_IDENTITIES[number]["id"];
export type CharacterChoice = {
  id: string; outfit: string; identity?: CharacterIdentity; appearance?: CharacterAppearance; prop?: "shop-bag"; wardrobe?: WardrobeChoice;
  driver_id?: string;
  rookWardrobe?: RookWardrobe;
  garments?: WardrobeGarmentChoice;
  wardrobeTrial?: WardrobeChoice;
  wardrobeEase?: Exclude<OverSkirtEase, 0>;
  removedClothing?: WardrobeRemoval[];
  bra?: boolean;
};

export const VILLAGER_ID = "mara-vega";
export const ROOK_ID = "jules-okafor";
export const DEFAULT_CHARACTER: CharacterChoice = { id: VILLAGER_ID, outfit: CHARACTERS[0].outfits[0].id };

/** Only offer contours built for this actor's head; original is shared. */
export function characterFaceOptions(characterId: string) {
  return appearanceOptions.face_shape.filter(option => !option.characterId || option.characterId === characterId);
}

/** Native Rook ignored the old default `rose`; keep those saved faces bare. */
export function characterMakeupValue(characterId: string, makeup?: string): string {
  return characterId === ROOK_ID && (!makeup || makeup === "rose") ? "none" : makeup ?? "none";
}

export function characterMakeupOptions(characterId: string, active?: string) {
  return characterId === ROOK_ID
    ? appearanceOptions.makeup.filter(option => option.id !== "rose").map(option =>
      option.id === "none" ? { ...option, label: "Bare" } : option).sort((a, b) => Number(b.id === "none") - Number(a.id === "none"))
    // Switching bodies retains the appearance draft, including a male-only or
    // legacy shade. Keep that selected value visible without rewriting it.
    : appearanceOptions.makeup.filter(option => option.id === active || (!option.legacy && option.id !== "soft-rose"));
}

export function installedHairStyles(characterId: string) {
  if (typeof __FITTED_HAIR_IDS__ === "undefined") return [];
  return fittedHair.filter(style => !style.deferred && __FITTED_HAIR_IDS__.includes(style.id)
    && ((style.characterId ?? VILLAGER_ID) === characterId || style.alsoFits === characterId));
}

/** Bonneted Classic Braid uses the actor's original hair and needs no extra GLB. */
export function fittedHairAsset(characterId: string, hair: string) {
  return requiresVillageBonnet(hair) ? undefined : installedHairStyles(characterId).find(style => style.id === hair);
}

// Retired cuts stay in the appearance catalog so saved characters still load.
const selectableStockHair = CHARACTER_APPEARANCE_OPTIONS.hair.filter(style => style.id !== "cropped");
const bundledBraid = fittedHair.filter(style => style.id === "Village_Braid_01");
export function availableHairStyles(characterId: string) {
  const installed = installedHairStyles(characterId);
  // Vesper's original hair is offered only as the finished bonneted style.
  // It is bundled with the actor, so it does not depend on an installed hair pack.
  return characterId === VILLAGER_ID
    ? [...bundledBraid, ...installed.filter(style => style.id !== "Village_Braid_01")]
    : [...selectableStockHair, ...installed];
}

export function hairstylePreviewLabel(characterId: string, hair: string) {
  return availableHairStyles(characterId).find(style => style.id === hair)?.label
    ?? CHARACTER_APPEARANCE_OPTIONS.hair.find(style => style.id === hair)?.label
    ?? "Saved hairstyle";
}

export function isEquippableOutfit(choice: CharacterChoice) {
  if (choice.rookWardrobe) {
    if (choice.id !== ROOK_ID || !__ROOK_DORIAN_ENABLED__ || !validRookWardrobe(choice.rookWardrobe)) return false;
    if (!Object.values(choice.rookWardrobe.slots).every(id => {
      const item = getRookLayer(id);
      return item && rookLayerAvailable(item, choice.rookWardrobe);
    })) return false;
  }
  if (choice.id !== VILLAGER_ID && (choice.garments || choice.wardrobeTrial || choice.wardrobeEase ||
    choice.removedClothing?.length || choice.bra !== undefined)) return false;
  if (choice.wardrobeTrial && !corsetModelUrl(choice.wardrobeTrial, "garage")) return false;
  if (choice.wardrobeEase && (choice.wardrobeTrial ?? choice.wardrobe)?.waist !== "over") return false;
  for (const [slot, id] of Object.entries(choice.garments ?? {})) {
    const piece = getWardrobeGarment(id);
    if (!piece || piece.slot !== slot || !wardrobeGarmentModelUrl(piece, "garage")) return false;
  }
  const character = CHARACTERS.find(item => item.id === choice.id);
  if (!character?.outfits.some(outfit => outfit.id === choice.outfit)) return false;
  if (choice.wardrobe && (choice.id !== VILLAGER_ID || !resolveWardrobe(choice.wardrobe) ||
    !__WARDROBE_SET_IDS__.includes(choice.wardrobe.set))) return false;
  if (choice.rookWardrobe) return true;
  const garment = getWardrobeGarment(choice.outfit);
  if (garment?.nativeRig && (choice.id !== ROOK_ID || !__ROOK_DORIAN_ENABLED__)) return false;
  return !garment?.outfit || Boolean(wardrobeGarmentModelUrl(garment, "garage"));
}

const OUTFIT_REMOVALS = ["hat"] as const;
const SLEEPWEAR_REMOVALS = ["hat", "shoes"] as const;
const NO_OUTFIT_REMOVALS: readonly WardrobeRemoval[] = [];

const DEFAULT_APPEARANCE: CharacterAppearance = {
  hair: "natural", hair_color: "original", skin: "original", headwear: "none", color: "original",
};

export function starterDriverChoice(driver: VehicleDriver): CharacterChoice {
  return {
    id: driver.gender === "female" ? VILLAGER_ID : ROOK_ID,
    outfit: driver.outfit,
    identity: driver.gender,
    driver_id: driver.id,
    appearance: { ...DEFAULT_APPEARANCE, color: driver.color, accent: driver.accent },
  };
}

// Keep the original save and private export intact while the four transfers are on hold.
const deferredHair = new Set(fittedHair.filter(style => style.deferred).map(style => style.id));

export function characterAppearance(choice: CharacterChoice | null | undefined): CharacterAppearance {
  const appearance = (choice && restoreRetiredHair(choice).appearance) ?? DEFAULT_APPEARANCE;
  if (choice?.id === ROOK_ID && deferredHair.has(appearance.hair)) {
    return { ...appearance, hair: "natural", hair_groom: undefined };
  }
  return choice?.id === VILLAGER_ID && appearance.headwear !== "hat"
    ? { ...appearance, headwear: "hat" } : appearance;
}

export function characterLook(choice: CharacterChoice | null | undefined) {
  const character = catalog.find(item => item.id === choice?.id);
  const outfit = character?.outfits.find(item => item.id === choice?.outfit);
  if (!character || !outfit) return null;
  const appearance = characterAppearance(choice);
  const requiresBonnet = character.id === VILLAGER_ID && requiresVillageBonnet(appearance.hair);
  const color = (field: "color" | "hair_color" | "skin" | "eye_color" | "brow_color") => {
    const option = appearanceOptions[field].find(option => option.id === appearance[field] && option.id !== "original");
    return option && "color" in option ? option.color : undefined;
  };
  const female = character.id !== ROOK_ID;
  const driver = findVehicleDriver(choice?.driver_id);
  const wardrobe = character.id === VILLAGER_ID ? resolveWardrobe(choice?.wardrobe) : undefined;
  let trials = character.id === VILLAGER_ID ? visibleWardrobeGarments(choice) : undefined;
  // The bonnet is included with this cut. Keep the saved headwear untouched so
  // discarding a hairstyle preview or choosing another cut restores that look.
  if (requiresBonnet && trials?.hat) {
    trials = { ...trials };
    delete trials.hat;
  }
  const outfitGarment = getWardrobeGarment(outfit.id);
  const savedRemovals = requiresBonnet ? removedWardrobeLayers(choice).filter(slot => slot !== "hat")
    : removedWardrobeLayers(choice);
  // The actor hides its bundled bottom layers in both cases. A separately
  // re-equipped petticoat arrives via the visible garments above.
  const removed = savedRemovals.includes("outer-skirt")
    ? [...new Set(savedRemovals.map(slot => slot === "outer-skirt" ? "skirt" : slot))] : savedRemovals;
  const usesOutfitGarment = !choice?.rookWardrobe && outfitGarment?.outfit && (!outfitGarment.nativeRig || __ROOK_DORIAN_ENABLED__) && !wardrobe && !choice?.wardrobeTrial
    && !choice?.garments?.top && !choice?.garments?.skirt && !choice?.garments?.pants && !choice?.garments?.dress && wardrobeGarmentModelUrl(outfitGarment, "garage");
  const wearsOutfitGarment = usesOutfitGarment && !removed.some(slot => slot === "dress" || slot === "top" || slot === "skirt");
  const outfitLayers: readonly WardrobeRemoval[] = !usesOutfitGarment ? NO_OUTFIT_REMOVALS
    : outfitGarment.outfit?.barefoot ? SLEEPWEAR_REMOVALS : OUTFIT_REMOVALS;
  const outfitRemovals = requiresBonnet ? outfitLayers.filter(slot => slot !== "hat") : outfitLayers;
  const removedClothing = !outfitRemovals.length ? removed : !removed.length ? outfitRemovals
    : [...new Set([...removed, ...outfitRemovals])];
  // Older saved try-ons could combine a detached corset with an explicit top.
  // The explicit selection takes that slot, while the bundled skirt stays in use.
  const showCorset = character.id === VILLAGER_ID && !hasSeparateWardrobeTop(choice) && !removedClothing.includes("corset") && !removedClothing.includes("top");
  return {
    character: driver && driver.gender === character.gender ? { ...character, name: driver.name } : character,
    rookWardrobe: character.id === ROOK_ID ? choice?.rookWardrobe : undefined,
    outfit, appearance, female, removedClothing, requiresBonnet,
    // Carrying changes the prepared arm rest pose shared by garage and hub.
    bag: choice?.prop === "shop-bag",
    bra: character.id === VILLAGER_ID ? choice?.bra : undefined,
    wardrobe, outfitRemovals,
    corset: showCorset ? resolveWardrobe(choice?.wardrobeTrial, { includeRetired: true }) : undefined,
    overEase: showCorset ? wardrobeOverEase(choice) : 0 as const,
    // Keep Auto's movement style stable while a separately selected skirt is hidden for fitting.
    selectedSkirt: character.id === VILLAGER_ID ? choice?.garments?.skirt : undefined,
    garments: wearsOutfitGarment ? { ...trials, dress: outfitGarment.id } : trials,
    fabric: /^#[\da-f]{6}$/i.test(appearance.color) ? appearance.color : color("color") ?? outfit.jacket,
    trim: appearance.accent ?? outfit.trim,
    hair: appearance.hair_palette?.base ?? color("hair_color") ?? (female ? "#7c573c" : "#2b2127"),
    skin: color("skin") ?? (female ? "#d49673" : "#95553d"),
    iris: eyePigmentColor(appearance, female),
    brow: color("brow_color"),
    // Native Rook starts bare; saved legacy Rose is interpreted by its face shader.
    lipstick: appearanceOptions.makeup.find(option => option.id === appearance.makeup)?.color,
    blush: appearanceOptions.blush.find(option => option.id === appearance.blush)?.color,
    eyeshadow: appearanceOptions.eyeshadow.find(option => option.id === appearance.eyeshadow)?.color,
  };
}

export type CharacterLook = NonNullable<ReturnType<typeof characterLook>>;
