import { getRookLayer, ROOK_LAYER_PIECES } from "./rookWardrobeValidation";
export { getRookLayer, ROOK_LAYER_PIECES };
import support from "../../../../packages/wardrobe-catalog/rook-layer-support.json";
import { characterLook, type CharacterChoice } from "./characterCatalog";
import { rookStarterDye, type RookStarterPiece } from "./rookDorian";
import type { ClothingPiece } from "./clothingPieces";
import { getWardrobeGarment, wardrobeGarmentModelUrl } from "./wardrobeGarments";

export const ROOK_LAYER_LABELS = {
  top: "Shirts and tunics", outer: "Coats and vests", tie: "Ties", harness: "Harnesses",
  pants: "Trousers", shoes: "Shoes", mantle: "Hoods and gorgets", waist: "Waist panels and kilts",
  belt: "Belts", pouch: "Pouches", leftArm: "Left arm", rightArm: "Right arm",
} as const;
export type RookLayerSlot = keyof typeof ROOK_LAYER_LABELS;
export type RookWardrobe = {
  slots: Partial<Record<RookLayerSlot, string>>;
  dyes?: Record<string, Record<string, string>>;
};
export type RookLayerPiece = {
  id: string; label: string; slot: RookLayerSlot; collection: string; channels: string[];
  source: "base" | "original" | "medieval"; meshPiece: string; url?: string; donorOutfit?: string;
  presetTop?: string;
  requires?: Partial<Record<RookLayerSlot, string[]>>;
};
export const ROOK_TUCKED_HAIR_URL = support.url;
export const ROOK_LAYER_FOCUS: Record<RookLayerSlot, ClothingPiece> = {
  top: "shirt", outer: "coat", tie: "collar", harness: "harness", pants: "pants", shoes: "shoes",
  mantle: "collar", waist: "skirt", belt: "belt", pouch: "pouches", leftArm: "bracer", rightArm: "bracer",
};
export function rookLayerModelUrl(item: RookLayerPiece, kind: "portrait" | "garage" = "garage") {
  if (item.source === "original") {
    const donor = getWardrobeGarment(item.donorOutfit);
    return donor && wardrobeGarmentModelUrl(donor, kind);
  }
  return item.source === "medieval" && typeof __ROOK_LAYER_ASSET_PATHS__ !== "undefined" &&
    item.url && __ROOK_LAYER_ASSET_PATHS__.includes(item.url) ? item.url : undefined;
}
export function rookLayerAvailable(item: RookLayerPiece) {
  return typeof __ROOK_DORIAN_ENABLED__ !== "undefined" && __ROOK_DORIAN_ENABLED__ &&
    (item.source === "base" || Boolean(rookLayerModelUrl(item))) &&
    (!item.meshPiece.startsWith("hood-") || (typeof __ROOK_LAYER_ASSET_PATHS__ !== "undefined" && __ROOK_LAYER_ASSET_PATHS__.includes(ROOK_TUCKED_HAIR_URL)));
}

/** No override means the character still wears their saved complete outfit. */
export function rookLayersFor(choice: CharacterChoice): RookWardrobe {
  if (choice.rookWardrobe) return visibleRookWardrobe(choice.rookWardrobe);
  const original = ROOK_LAYER_PIECES.filter(item => item.donorOutfit === choice.outfit);
  const preset = original.length ? original : ROOK_LAYER_PIECES.filter(item => item.source === "base");
  const slots: RookWardrobe["slots"] = {}, dyes: NonNullable<RookWardrobe["dyes"]> = {};
  const fittedLook = original.length ? null : characterLook(choice);
  for (const item of preset) {
    slots[item.slot] = item.id;
    const color = fittedLook ? rookStarterDye(fittedLook, item.meshPiece as RookStarterPiece)
      : choice.appearance?.item_colors?.[choice.outfit + ":" + item.meshPiece]?.color;
    if (color) dyes[item.id] = { color };
  }
  return visibleRookWardrobe(Object.keys(dyes).length ? { slots, dyes } : { slots });
}

function missingRequirement(slots: RookWardrobe["slots"], item: RookLayerPiece) {
  return (Object.entries(item.requires ?? {}) as [RookLayerSlot, string[]][]).find(([slot, ids]) => !ids.includes(slots[slot] ?? ""));
}
const torsoSlots: readonly RookLayerSlot[] = ["top", "outer", "harness"];
const tieShirts = new Set(["rook-base:shirt", "dorian-original-03:shirt", "dorian-original-04:shirt", "dorian-original-06:shirt"]);

/** Old saves have no selection order. Keep the coat over a loose shirt and
 * either garment over straps. Only whole presets can supply a matched pair.
 * Never change a saved object, its dyes, or the identity used to confirm a fit. */
export function visibleRookWardrobe(state: RookWardrobe): RookWardrobe {
  const slots = { ...state.slots };
  if (slots.outer && slots.top) {
    const outer = getRookLayer(slots.outer);
    const presetTop = outer?.presetTop ?? (outer?.donorOutfit && outer.donorOutfit + ":shirt");
    if (slots.top !== presetTop) delete slots.top;
  }
  if (slots.outer || slots.top) delete slots.harness;
  if (!slots.top || !tieShirts.has(slots.top)) delete slots.tie;
  // Process the supporting top and belt before the pouch attached to that belt.
  for (const key of Object.keys(ROOK_LAYER_LABELS) as RookLayerSlot[]) {
    const worn = getRookLayer(slots[key]);
    if (worn && missingRequirement(slots, worn)) delete slots[key];
  }
  return Object.keys(slots).length === Object.keys(state.slots).length ? state : { ...state, slots };
}

const splitCoat = "rook-medieval:gambeson-02";

/** An accessory trial may supply its fitted supports. Only Equip commits the resulting snapshot. */
export function previewRookPiece(choice: CharacterChoice, item: RookLayerPiece): CharacterChoice | undefined {
  if (!rookLayerAvailable(item)) return undefined;
  let draft = choice;
  if (item.slot === "tie" && !tieShirts.has(rookLayersFor(choice).slots.top ?? "")) {
    const shirt = getRookLayer(item.donorOutfit + ":shirt");
    if (!shirt || !rookLayerAvailable(shirt)) return undefined;
    draft = withRookLayer(choice, "top", shirt.id);
  }
  for (const [slot, ids] of Object.entries(item.requires ?? {}) as [RookLayerSlot, string[]][]) {
    if (ids.includes(rookLayersFor(draft).slots[slot] ?? "")) continue;
    const support = ids.map(getRookLayer).find(row => row && rookLayerAvailable(row));
    const next = support && previewRookPiece(draft, support);
    if (!next) return undefined;
    draft = next;
  }
  const trial = withRookLayer(draft, item.slot, item.id);
  // Seed the first try-on only. Keep worn saves, custom dyes and authored trim intact.
  if (item.id === splitCoat && draft.rookWardrobe?.slots.top !== item.id && !trial.rookWardrobe?.dyes?.[item.id]) {
    return withRookDye(trial, item.id, "cloth", "#101015");
  }
  return trial;
}

export function rookLayerRequirement(choice: CharacterChoice, item: RookLayerPiece) {
  const missing = missingRequirement(rookLayersFor(choice).slots, item);
  if (!missing) return undefined;
  const ids = missing[1];
  if (ids.length === 1) return "Wear " + (getRookLayer(ids[0])?.label ?? ids[0]) + " first.";
  if (ids.length === 8 && ids.every(id => id.includes(":gambeson-"))) return "Wear a quilted gambeson first.";
  if (item.slot === "leftArm" || item.slot === "rightArm") return "Wear a short-sleeved gambeson or the folded-hood jacket first.";
  return "Choose a compatible shirt or tunic first.";
}

/** A loadout is a full snapshot. Removing or replacing a support also releases its dependent pieces. */
export function withRookLayer(choice: CharacterChoice, slot: RookLayerSlot, id?: string): CharacterChoice {
  if (choice.id !== "jules-okafor") return choice;
  const item = getRookLayer(id), state = rookLayersFor(choice);
  if (id !== undefined && (!item || item.slot !== slot || missingRequirement(state.slots, item))) return choice;
  const slots = { ...state.slots };
  if (id) {
    // An individual pick always wins, even if it was part of a full set.
    if (torsoSlots.includes(slot)) {
      for (const other of torsoSlots) if (other !== slot) delete slots[other];
    }
    slots[slot] = id;
  } else delete slots[slot];
  if (state.slots[slot] === id && (!choice.rookWardrobe || choice.rookWardrobe === state)
    && Object.keys(slots).length === Object.keys(state.slots).length) return choice;
  return { ...choice, rookWardrobe: visibleRookWardrobe({ ...state, slots }) };
}

export function withRookDye(choice: CharacterChoice, id: string, channel: string, color?: string): CharacterChoice {
  const row = getRookLayer(id);
  if (choice.id !== "jules-okafor" || !row?.channels.includes(channel) || (color !== undefined && !/^#[\da-f]{6}$/i.test(color))) return choice;
  const state = rookLayersFor(choice), dyes = { ...state.dyes }, colors = { ...dyes[id] };
  if (color) colors[channel] = color;
  else delete colors[channel];
  // An empty palette remembers choosing Original instead of the Split coat's black default.
  if (Object.keys(colors).length || id === splitCoat) dyes[id] = colors;
  else delete dyes[id];
  return { ...choice, rookWardrobe: { slots: state.slots, ...(Object.keys(dyes).length ? { dyes } : {}) } };
}

export function rookMedievalOutfit(choice: CharacterChoice, number: number): CharacterChoice {
  const key = "outfit-" + String(number).padStart(2, "0"), top = getRookLayer("rook-medieval:" + key);
  if (!top || choice.id !== "jules-okafor") return choice;
  const slots: RookWardrobe["slots"] = { top: top.id, pants: "rook-base:pants", shoes: "rook-base:shoes" };
  for (const item of ROOK_LAYER_PIECES) {
    if (item.presetTop === top.id || (item.requires?.top?.length === 1 && item.requires.top[0] === top.id)) slots[item.slot] = item.id;
  }
  return { ...choice, rookWardrobe: { ...rookLayersFor(choice), slots } };
}
