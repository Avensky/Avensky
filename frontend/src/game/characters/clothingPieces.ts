import { Box3, Mesh, type Object3D } from "three";
import catalog from "../../../../packages/wardrobe-catalog/character-clothing-pieces.json";
import { characterAppearance, characterLook, VILLAGER_ID, type CharacterChoice, type CharacterLook } from "./characterCatalog";
import type { LacedBodiceFinish } from "./lacedBodiceAppearance";
import { resolveWardrobe, UNDERBUST_WARDROBE_SET } from "./wardrobe";
import { getWardrobeGarment, wardrobeGarmentReplacements, wardrobeRemovalPieces, wardrobeReplacedPieces } from "./wardrobeGarments";
import { ROOK_STARTER_PIECES, rookDorianEnabled } from "./rookDorian";
import { getRookLayer, rookLayersFor, ROOK_LAYER_FOCUS } from "./rookWardrobe";
import { requiresVillageBonnet } from "./hairHeadwear";

export const UNDERWEAR_PIECES = ["bra", "briefs"] as const;
export type UnderwearPiece = typeof UNDERWEAR_PIECES[number];
export type ClothingPiece = "corset" | "shirt" | "skirt" | "sleeves" | "underskirt" | "shorts" | "shoes" | "hat" | "bow" | "belt" | "coat" | "pants" | "gloves" | "collar" | "pouches" | "glasses" | "bag" | "dress" | "socks" | "harness" | "armor" | "bracer" | UnderwearPiece;
export type PieceColors = {
  color?: string; accent?: string; panel?: string; lining?: string; hardware?: string;
  laces?: string; closure?: string; finish?: LacedBodiceFinish;
};
export const CLOTHING_PIECES = catalog as { id: ClothingPiece; label: string; center: number; span: number }[];
export const clothingPieceLabel = (piece: ClothingPiece) => CLOTHING_PIECES.find(item => item.id === piece)!.label;

export const isUnderwearPiece = (piece: ClothingPiece): piece is UnderwearPiece => piece === "bra" || piece === "briefs";
export const skirtUsesUnderwear = (id?: string) => id === "gothic-skirt-02";
export const DEFAULT_UNDERWEAR_COLORS = { color: "#826a9f", accent: "#d99eaf" };
export const DRESS_UNDERWEAR_COLORS = { color: "#cc83a1", accent: "#f0b8ce" };

export function clothingColorKey(choice: Pick<CharacterChoice, "outfit" | "wardrobe" | "wardrobeTrial" | "appearance" | "garments">, piece: ClothingPiece) {
  if (isUnderwearPiece(piece)) return `${choice.garments?.[piece] ?? "underwear"}:${piece}`;
  if (piece === "hat" && requiresVillageBonnet(choice.appearance?.hair)) return "village-bonnet:hat";
  const garment = Object.values(choice.garments ?? {}).map(getWardrobeGarment).find(item => item?.piece === piece);
  const corset = resolveWardrobe(choice.wardrobeTrial, { includeRetired: true });
  const corsetSet = piece === "corset" ? corset?.set : undefined;
  const variant = garment?.id ?? (piece === "glasses" ? choice.appearance?.glasses ?? "none" : piece === "bag" ? "shop-bag"
    : corsetSet ?? resolveWardrobe(choice.wardrobe)?.set ?? choice.outfit);
  return `${variant}:${piece}`;
}
export function clothingColors(look: CharacterLook, piece: ClothingPiece) {
  // Shirt replaces the old coat on Rook. Both keys address the same saved
  // color across the replacement and its stock fallback, without a migration.
  if (look.character.id === "jules-okafor" && !getWardrobeGarment(look.outfit.id)?.nativeRig && (piece === "shirt" || piece === "coat")) {
    const colors = look.appearance.item_colors;
    const shirt = colors?.[`${look.outfit.id}:shirt`], coat = colors?.[`${look.outfit.id}:coat`];
    return shirt && coat ? { ...coat, ...shirt } : shirt ?? coat;
  }
  return look.appearance.item_colors?.[clothingColorKey({
    outfit: look.outfit.id, wardrobe: look.wardrobe, appearance: look.appearance, garments: look.garments,
    wardrobeTrial: look.corset,
  }, piece)];
}

export function underwearColors(look: CharacterLook, piece: UnderwearPiece): Required<Pick<PieceColors, "color" | "accent">> {
  const dye = look.appearance.item_colors?.[`underwear:${piece}`];
  if (look.garments?.dress) {
    return { color: dye?.color ?? DRESS_UNDERWEAR_COLORS.color, accent: dye?.accent ?? DRESS_UNDERWEAR_COLORS.accent };
  }
  const skirtDye = piece === "briefs" && skirtUsesUnderwear(look.garments?.skirt) ? clothingColors(look, "skirt") : undefined;
  const outfitDye = look.appearance.color !== "original" ? look.fabric : undefined;
  return {
    color: dye?.color ?? skirtDye?.color ?? outfitDye ?? DEFAULT_UNDERWEAR_COLORS.color,
    accent: dye?.accent ?? skirtDye?.accent ?? look.appearance.accent ?? DEFAULT_UNDERWEAR_COLORS.accent,
  };
}

export function withClothingColors(choice: CharacterChoice, piece: ClothingPiece, colors?: PieceColors, variant?: string): CharacterChoice {
  const item_colors = { ...choice.appearance?.item_colors };
  const rookTop = choice.id === "jules-okafor" && !getWardrobeGarment(choice.outfit)?.nativeRig && (piece === "shirt" || piece === "coat");
  const key = variant || rookTop ? `${variant ?? choice.outfit}:${piece}` : clothingColorKey(choice, piece);
  const alias = rookTop ? `${variant ?? choice.outfit}:${piece === "shirt" ? "coat" : "shirt"}` : undefined;
  const existing = rookTop ? { ...item_colors[`${variant ?? choice.outfit}:coat`], ...item_colors[`${variant ?? choice.outfit}:shirt`] }
    : item_colors[key];
  if (colors) item_colors[key] = { ...existing, ...colors };
  else delete item_colors[key];
  if (alias) delete item_colors[alias];
  return { ...choice, appearance: { ...characterAppearance(choice), item_colors: Object.keys(item_colors).length ? item_colors : undefined } };
}

export function braFitsWith(pieces: readonly ClothingPiece[], corsetSet?: string) {
  return !pieces.some(piece => piece === "shirt" || piece === "dress" || piece === "armor"
    || (piece === "corset" && corsetSet !== UNDERBUST_WARDROBE_SET));
}

export function wornClothing(choice: CharacterChoice): ClothingPiece[] {
  const female = choice.id === VILLAGER_ID;
  const dorian = rookDorianEnabled(choice.id);
  const look = characterLook(choice);
  const wardrobe = look?.wardrobe;
  const removed = dorian ? [] : look?.removedClothing ?? [];
  const corset = look?.corset;
  let pieces: ClothingPiece[] = female ? wardrobe
    ? ["corset", "skirt", "shoes", "hat"]
    : ["corset", "skirt", "sleeves", "underskirt", "shoes", "hat", "belt", ...((choice.appearance?.accent || choice.outfit === "shop-crew") ? ["bow" as const] : [])]
    : dorian ? [...(getWardrobeGarment(look?.garments?.dress)?.pieces ?? ROOK_STARTER_PIECES)] : ["coat", "pants", "shoes", "gloves", "collar", "belt", "pouches"];
  if (dorian && !choice.rookWardrobe) pieces = pieces.filter(piece => piece !== "harness");
  if (dorian && choice.rookWardrobe) {
    pieces = [...new Set(Object.values(rookLayersFor(choice).slots).flatMap(id => {
      const row = getRookLayer(id);
      return row ? [ROOK_LAYER_FOCUS[row.slot]] : [];
    }))];
  }
  if (corset && female) {
    pieces = pieces.filter(piece => !wardrobeGarmentReplacements.top.some(replaced => replaced === piece));
    pieces.unshift("corset");
  }
  const garments = female ? Object.values(look?.garments ?? {}).map(getWardrobeGarment).filter(item => item !== undefined) : [];
  if (garments.length) {
    const replaced = new Set<ClothingPiece>(garments.flatMap(wardrobeReplacedPieces));
    pieces = [...new Set([...pieces.filter(piece => !replaced.has(piece)), ...garments.filter(item => !isUnderwearPiece(item.piece)).map(item => item.piece)])];
  }
  if (!female && !dorian && choice.appearance?.headwear === "hat") pieces.push("hat");
  if (choice.appearance?.glasses && choice.appearance.glasses !== "none") pieces.push("glasses");
  if (choice.prop === "shop-bag") pieces.push("bag");
  const hidden = new Set<ClothingPiece>(removed.flatMap(slot => wardrobeRemovalPieces[slot]));
  const shown = pieces.filter(piece => !hidden.has(piece));
  for (const item of garments) {
    if ((item.villageNode || item.slot === "belt") && !shown.includes(item.piece)) shown.push(item.piece);
  }
  if (female) {
    const coveredBottom = shown.some(piece => piece === "skirt" || piece === "dress" || piece === "pants" || piece === "shorts");
    const autoBra = !corset && (removed.includes("top") || removed.includes("corset"));
    if (braFitsWith(shown, corset?.set) && (look?.bra ?? autoBra)) shown.push("bra");
    if (shown.includes("dress") || (look?.garments?.briefs && look.garments.skirt) || (!coveredBottom && (removed.includes("skirt") || removed.includes("village-skirt")))) shown.push("briefs");
  }
  return shown;
}

export function clothingPieceFor(object: Object3D): ClothingPiece | undefined {
  const explicit = object.userData.clothingPiece;
  if (CLOTHING_PIECES.some(piece => piece.id === explicit)) return explicit;
  const role = String(object.userData.wardrobeRole ?? "");
  if (role.startsWith("corset")) return "corset";
  if (role.startsWith("shirt")) return "shirt";
  if (role.startsWith("bottom")) return "skirt";
  if (role === "shorts") return "shorts";
  const name = object.name;
  if (/^CLOTH_BOTTOM_SKIRT/.test(name)) return "skirt";
  if (/^CLOTH_(?:TOP_CORSET|CORSET_)/.test(name)) return "corset";
  if (/^CLOTH_SHIRT_/.test(name)) return "shirt";
  if (/^CLOTH_UNDER_MODESTY/.test(name)) return "shorts";
  if (/^CLOTH_ARMS/.test(name)) return "sleeves";
  if (/^CLOTH_UNDER_UNDERSKIRT/.test(name)) return "underskirt";
  if (/^CLOTH_FEET/.test(name)) return "shoes";
  if (/^CLOTH_TOP_COAT/.test(name)) return "coat";
  if (/^CLOTH_BOTTOM_TROUSERS/.test(name)) return "pants";
  if (/^CLOTH_HANDS/.test(name)) return "gloves";
  if (/^CLOTH_NECK/.test(name)) return "collar";
  if (/^ACC_HAT/.test(name)) return "hat";
  if (/^ACC_BOW/.test(name)) return "bow";
  if (/^ACC_BELT/.test(name)) return "belt";
  if (/^ACC_POUCH/.test(name)) return "pouches";
  if (name === "villager-glasses") return "glasses";
  if (name === "driver-shop-bag") return "bag";
  // GLTFLoader turns a multi-material garment into a tagged Group whose
  // primitive Mesh children do not carry the node's extras.
  if (object.parent) return clothingPieceFor(object.parent);
}

/** Called on selection/reframe, not on every animation frame. Hidden layers cannot enlarge the shot. */
export function clothingBounds(root: Object3D, piece: ClothingPiece, bounds = new Box3()) {
  bounds.makeEmpty();
  root.updateWorldMatrix(true, true);
  function visit(object: Object3D, inherited?: ClothingPiece) {
    if (!object.visible) return;
    const item = clothingPieceFor(object) ?? inherited;
    if (object instanceof Mesh && item === piece) bounds.expandByObject(object, true);
    object.children.forEach(child => visit(child, item));
  }
  visit(root);
  return bounds;
}
