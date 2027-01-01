import catalog from "../../../../packages/wardrobe-catalog/rook-layer-pieces.json" with { type: "json" };
import type { RookLayerPiece, RookWardrobe } from "./rookWardrobe";

export const ROOK_LAYER_PIECES = catalog as RookLayerPiece[];
const pieces = new Map(ROOK_LAYER_PIECES.map(piece => [piece.id, piece]));
export function getRookLayer(id?: string) { return id === undefined ? undefined : pieces.get(id); }

/** Rook's fitted leather jacket is an outer garment, not a harness cover. */
export const ROOK_LEATHER_JACKET_ID = "rook-leather-jacket:coat";
export function rookLayerConflict(slots: RookWardrobe["slots"]): boolean {
  return slots.outer === ROOK_LEATHER_JACKET_ID && Boolean(slots.harness);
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
    if (piece.presetTop && slots.top !== undefined && slots.top !== piece.presetTop) return false;
    for (const [required, options] of Object.entries(piece.requires ?? {})) {
      const support = slots[required];
      if (typeof support !== "string" || !options.includes(support)) return false;
    }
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
