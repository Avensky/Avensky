import type { RookLayerPiece } from "./rookWardrobe";

const primaryOriginal = {
  pants: "dorian-original-06:pants",
  shoes: "dorian-original-06:shoes",
} as const;

/**
 * These original donor outfits often display equivalent-looking footwear and
 * trousers in the catalog. Collapsing is PRESENTATION ONLY: do not claim their
 * commercial meshes are byte-identical or rewrite legacy outfit IDs/dyes.
 * Always expose the saved/selected donor, even when the extra variants are hidden.
 */
export function visibleRookCatalogVariants(
  pieces: readonly RookLayerPiece[], selectedId?: string, showAll = false,
): RookLayerPiece[] {
  if (showAll) return [...pieces];
  return pieces.filter(piece => {
    if (piece.source !== "original" || (piece.slot !== "pants" && piece.slot !== "shoes")
      || !piece.id.startsWith("dorian-original-")) return true;
    const siblings = pieces.filter(other => other.source === "original" && other.slot === piece.slot
      && other.id.startsWith("dorian-original-"));
    const canonical = siblings.find(other => other.id === primaryOriginal[piece.slot as keyof typeof primaryOriginal])?.id ?? siblings[0]?.id;
    return piece.id === canonical || piece.id === selectedId;
  });
}
