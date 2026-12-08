import catalog from "../../../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import type { RookLayerPiece, RookWardrobe } from "./rookWardrobe";

export const ROOK_LAYER_PIECES = catalog as RookLayerPiece[];
const pieces = new Map(ROOK_LAYER_PIECES.map(piece => [piece.id, piece]));
export function getRookLayer(id?: string) { return id === undefined ? undefined : pieces.get(id); }

/**
 * These medieval pieces are outer garments, despite the historic 'top' save
 * slot. Keep save IDs stable until the authored meshes are migrated.
 */
export function rookOuterwearTop(id?: string): boolean {
  return Boolean(id && /^rook-medieval:(?:gambeson-0[1-4](?:-vol-2)?|kaftan-0[1-5]|jacket-01|outfit-07)$/.test(id));
}
export function rookKaftanBelt(id?: string): boolean {
  return Boolean(id && /^rook-medieval:belt-kaftan-0[1-5]$/.test(id));
}
/**
 * Historical saves can contain a harness underneath untested outer garments.
 * Never rewrite the saved look on read; simply omit the conflicting layer
 * from the rendered/equipped projection.
 */
export function rookVisibleWardrobe(state: RookWardrobe): RookWardrobe {
  if (!state.slots.harness || (!state.slots.outer && !rookOuterwearTop(state.slots.top))) return state;
  const slots = { ...state.slots };
  delete slots.harness;
  return { ...state, slots };
}
/** Belt variants share the same anchor family; actual mesh clearance still needs review. */
export function rookLayerRequirementMissing(
  slots: RookWardrobe["slots"], piece: RookLayerPiece,
): string | undefined {
  for (const [required, options] of Object.entries(piece.requires ?? {})) {
    const selected = slots[required as keyof typeof slots];
    if (required === "top" && rookKaftanBelt(piece.id)
      && /^rook-medieval:kaftan-0[1-5]$/.test(selected ?? "")) continue;
    if (!selected || !options.includes(selected)) return required;
  }
  return undefined;
}


function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

/** Validate catalog identity, fitted dependencies and dye channels independently of local asset delivery. */
export function validRookWardrobe(value: unknown): boolean {
  if (!record(value) || !Object.keys(value).every(key => key === "slots" || key === "dyes") || !record(value.slots)) return false;
  const { slots, dyes } = value;
  for (const [slot, id] of Object.entries(slots)) {
    const piece = typeof id === "string" ? getRookLayer(id) : undefined;
    if (!piece || piece.slot !== slot) return false;
    if (rookLayerRequirementMissing(slots as RookWardrobe["slots"], piece)) return false;
  }
  return dyes === undefined || (record(dyes) && Object.entries(dyes).every(([id, colors]) => {
    const piece = pieces.get(id);
    return piece && record(colors) && Object.entries(colors).every(([channel, color]) =>
      piece.channels.includes(channel) && typeof color === "string" && /^#[\da-f]{6}$/i.test(color));
  }));
}

/** The seated driver's coarse palette follows the outermost selected garment. */
export function rookDriverDye(wardrobe: RookWardrobe | undefined, region: "top" | "bottom"): string | undefined {
  if (!wardrobe) return undefined;
  const id = region === "top" ? wardrobe.slots.outer ?? wardrobe.slots.top : wardrobe.slots.pants;
  const channel = getRookLayer(id)?.channels[0];
  return id && channel ? wardrobe.dyes?.[id]?.[channel] : undefined;
}
