import type { CharacterChoice } from "./characterCatalog";
import type { ClothingPiece } from "./clothingPieces";
import type { Object3D, SkinnedMesh } from "three";
import villageItems from "../../../../packages/wardrobe-catalog/character-village-pieces.json";
import importedItems from "../../../../packages/wardrobe-catalog/character-garments.json";
import discoveredManifest from "../../../../packages/wardrobe-catalog/discovered-wardrobe-garments.json";
import fittedItems from "../../../../packages/wardrobe-catalog/fitted-garments.json";
import swimwearItems from "../../../../packages/wardrobe-catalog/swimwear-exports.json";
import rookOriginalItems from "../../../../packages/wardrobe-catalog/rook-original-outfits.json";

export const wardrobeGarmentReplacements = {
  top: ["corset", "shirt", "sleeves", "bow"],
  skirt: ["skirt", "underskirt", "shorts", "belt", "bow"],
  pants: ["skirt", "underskirt", "shorts", "belt"],
  dress: ["corset", "shirt", "skirt", "underskirt", "shorts", "sleeves", "belt", "bow"],
  hat: ["hat"],
  bow: ["bow"],
  bra: [], briefs: [],
  socks: [],
  coat: [],
  harness: [],
  bracer: [],
  sleeves: ["sleeves"], belt: ["belt"], underskirt: ["underskirt"], shoes: ["shoes"],
} satisfies Record<string, ClothingPiece[]>;

export type WardrobeGarmentSlot = keyof typeof wardrobeGarmentReplacements;
export type WardrobeGarmentChoice = Partial<Record<WardrobeGarmentSlot, string>>;
export const wardrobeRemovalPieces = {
  dress: ["dress", "sleeves"],
  sleeves: ["sleeves"], belt: ["belt"], underskirt: ["underskirt"], "village-skirt": ["skirt"], "outer-skirt": ["skirt", "shorts", "belt"], coat: ["coat"],
  top: ["shirt", "corset", "sleeves"], corset: ["corset"], skirt: ["skirt", "underskirt", "shorts", "belt"],
  shoes: ["shoes"], socks: ["socks"], hat: ["hat"], bow: ["bow"], harness: ["harness"], bracer: ["bracer"], "bonnet-bow": [],
} satisfies Record<string, ClothingPiece[]>;
export type WardrobeRemoval = keyof typeof wardrobeRemovalPieces;
const noRemovedClothing: readonly WardrobeRemoval[] = [];

type WardrobeLayerChoice = Pick<CharacterChoice, "id" | "outfit" | "wardrobe" | "wardrobeTrial" | "removedClothing" | "garments">;

export function removedWardrobeLayers(choice?: WardrobeLayerChoice | null): readonly WardrobeRemoval[] {
  const removed = choice?.id === "mara-vega" ? choice.removedClothing : undefined;
  if (!removed?.includes("village-skirt")) return removed ?? noRemovedClothing;
  const garments = choice?.garments;
  const outfitDress = !choice?.wardrobe && !choice?.wardrobeTrial && !garments?.top && !garments?.skirt && !garments?.pants && !removed.includes("dress")
    && getWardrobeGarment(choice?.outfit)?.outfit;
  if (garments?.dress || garments?.pants || (garments?.skirt && garments.skirt !== "village-skirt")
    || (choice?.wardrobe && !garments?.skirt) || outfitDress) {
    return removed.filter(slot => slot !== "village-skirt");
  }
  return [...new Set(removed.map(slot => slot === "village-skirt" ? "skirt" : slot))];
}

export function visibleWardrobeGarments(choice?: WardrobeLayerChoice | null) {
  const garments = choice?.garments;
  const removed = removedWardrobeLayers(choice);
  if (!garments || !removed.length) return garments;
  const entries = Object.entries(garments);
  const visible = entries.filter(([slot, id]) => !removed.some(layer => layer === slot
    || (layer === "corset" && id === "village-bodice") || (layer === "skirt" && (slot === "underskirt" || slot === "pants"))
    || (layer === "outer-skirt" && slot === "skirt")
    || ((layer === "top" || layer === "skirt" || layer === "outer-skirt") && slot === "dress")));
  if (visible.length === entries.length) return garments;
  return visible.length ? Object.fromEntries(visible) as WardrobeGarmentChoice : undefined;
}

export function setWardrobeRemoval(choice: CharacterChoice, slot: WardrobeRemoval, remove: boolean): CharacterChoice {
  if (slot === "village-skirt") slot = "skirt";
  const removed = removedWardrobeLayers(choice);
  const other = removed.filter(item => item !== slot && !(slot === "skirt" && item === "outer-skirt"));
  if (remove ? removed.includes(slot) : other.length === removed.length) return choice;
  const next = remove ? [...other, slot] : other;
  return { ...choice, removedClothing: next.length ? next : undefined,
    ...((slot === "top" || slot === "corset") && { bra: remove ? true : undefined }),
    ...(!remove && slot === "dress" && { bra: undefined }) };
}
export type WardrobeGarment = {
  id: string; label: string; section: string; category: string; slot: WardrobeGarmentSlot;
  piece: ClothingPiece; url?: string; villageNode?: string; mobileUrl?: string; revisionUrl?: string; retired?: boolean;
  dye?: { color: string; accent?: string };
  pbrAtlasSha256?: string;
  tucksHair?: boolean;
  scalpCap?: boolean;
  preserveSkin?: boolean;
  detachableSleeves?: boolean;
  description?: string; hideLongHair?: boolean;
  nativeRig?: "rook-dorian-v1"; characterId?: string; pieces?: ClothingPiece[];
  outfit?: { description: string; barefoot?: boolean; alphaStatus?: "provisional" };
};

const discoveredItems = discoveredManifest as WardrobeGarment[];
export const importedWardrobeItems: WardrobeGarment[] = [
  ...(importedItems as WardrobeGarment[]).filter(item => !item.retired), ...discoveredItems, ...(fittedItems as WardrobeGarment[]), ...(swimwearItems as WardrobeGarment[]),
];

export const villageWardrobeItems = villageItems as WardrobeGarment[];
// The private donor still contains the harness for individual selection.
// Describe what a complete preset actually wears without changing its mesh contract.
const rookPresets = (rookOriginalItems as WardrobeGarment[]).map(item => item.pieces?.includes("harness") ? {
  ...item, label: item.label.replace(" · harness", ""),
  outfit: { ...item.outfit, description: "Worn with jeans and shoes. Harnesses are available separately." },
} : item);
const wardrobeItems = [...importedWardrobeItems, ...villageWardrobeItems, ...rookPresets];

export function getWardrobeGarment(id?: string) {
  return wardrobeItems.find(item => item.id === id);
}

export function wardrobeReplacedPieces(item: WardrobeGarment): readonly ClothingPiece[] {
  if (!item.villageNode) return wardrobeGarmentReplacements[item.slot];
  return item.slot === "top" ? ["corset", "shirt"] : [item.piece];
}

export function wardrobeGarmentModelUrl(item: WardrobeGarment, kind: "garage" | "portrait", { useRevision = true } = {}) {
  if (item.villageNode) return (kind === "portrait" ? __VILLAGER_PORTRAIT_URL__ : __VILLAGER_MODEL_URL__) ?? undefined;
  const mobile = item.mobileUrl && __DRESSING_ROOM_MOBILE_IDS__.includes(item.id) ? item.mobileUrl : undefined;
  if (!__DRESSING_ROOM_IMPORTED_IDS__.includes(item.id)) return mobile;
  if (useRevision && item.revisionUrl && __DRESSING_ROOM_REVISION_IDS__.includes(item.id)) return item.revisionUrl;
  if (kind === "portrait" && mobile) return mobile;
  return item.url;
}

/** A local export can be replaced after Vite last checked its GLB metadata. */
export function hasWardrobeRevisionMesh(item: WardrobeGarment, scene: Object3D) {
  const name = `CLOTH_${item.id.replaceAll("-", "_").toUpperCase()}`;
  const matches = (node: Object3D) => String(node.userData.name ?? node.name).replace(/\.\d{3}$/, "") === name;
  let matching = 0, total = 0;
  scene.traverse(part => {
    const mesh = part as SkinnedMesh;
    if (!mesh.isMesh) return;
    total++;
    if (mesh.isSkinnedMesh && (matches(mesh) || (mesh.parent && matches(mesh.parent)))) matching++;
  });
  return matching > 0 && matching === total;
}

export function setWardrobeGarment(choice: CharacterChoice, slot: WardrobeGarmentSlot, id?: string): CharacterChoice {
  const item = getWardrobeGarment(id);
  if (id && (item?.slot !== slot || ((slot === "bra" || slot === "briefs") && choice.id !== "mara-vega"))) return choice;
  const garments = { ...choice.garments };
  if (id) {
    garments[slot] = id;
    if (slot === "dress") {
      delete garments.top;
      delete garments.skirt;
      delete garments.pants;
    } else if (slot === "pants") {
      delete garments.dress;
      delete garments.skirt;
      delete garments.underskirt;
    } else {
      if (slot === "top" || slot === "skirt") delete garments.dress;
      if (slot === "skirt" || slot === "underskirt") delete garments.pants;
    }
  } else delete garments[slot];
  const replacesBodice = (id || choice.garments?.[slot]) && (slot === "top" || slot === "dress");
  const removed = [...new Set(removedWardrobeLayers(choice)
    .filter(layer => !id || (layer !== slot && !(slot === "skirt" && layer === "outer-skirt")
      && !(slot === "pants" && (layer === "skirt" || layer === "outer-skirt"))
      && (slot !== "dress" || (layer !== "top" && layer !== "corset" && layer !== "skirt" && layer !== "outer-skirt"))
      && !(id === "village-bodice" && layer === "corset")))
    .map(layer => id && slot === "underskirt" && layer === "skirt" ? "outer-skirt" : layer))];
  return { ...choice, garments: Object.keys(garments).length ? garments : undefined,
    removedClothing: removed?.length ? removed : undefined, wardrobeTrial: replacesBodice ? undefined : choice.wardrobeTrial,
    ...(id && slot === "dress" && id !== choice.garments?.dress && choice.appearance && { appearance: { ...choice.appearance, color: "original", accent: undefined } }),
    ...(id && (slot === "top" || slot === "dress") && { bra: undefined }),
    wardrobeEase: replacesBodice ? undefined : choice.wardrobeEase };
}
