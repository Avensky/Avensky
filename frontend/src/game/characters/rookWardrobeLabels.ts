import { ROOK_EVERYDAY } from "./rookArchive";
import { getRookLayer, rookLongCoatCompatible, rookLongCoatPair, type RookLayerPiece, type RookWardrobe } from "./rookWardrobe";

// These one-piece coats occupy the shirt slot on disk. Keep the save and
// camera slot, but browse and clear them alongside the other coats.
const standaloneCoats = new Set([
  "rook-medieval:jacket-01", "rook-medieval:outfit-07", "rook-medieval:gambeson-01-vol-2",
  "rook-medieval:gambeson-01", "rook-medieval:gambeson-02", "rook-medieval:gambeson-03", "rook-medieval:gambeson-04",
]);
export function rookMenuSlot(item: RookLayerPiece) {
  return standaloneCoats.has(item.id) ? "outer" : item.slot;
}

// A full set and its separate top should never share the same card name.
const setPieces = new Map([
  ["rook-medieval:outfit-01", "Chevron tunic"], ["rook-medieval:outfit-02", "Diamond tunic"],
  ["rook-medieval:outfit-03", "Three-clasp tunic"], ["rook-medieval:outfit-04", "Cuff-tie shirt"],
  ["rook-medieval:outfit-05", "Studded vest shirt"], ["rook-medieval:outfit-06", "Quilted tunic"],
  ["rook-medieval:outfit-07", "Split-front coat"],
]);

export function rookPieceName(item: RookLayerPiece) {
  if (item.source !== "original") return setPieces.get(item.id) ?? item.label;
  const [set, name] = item.label.split(" · ");
  if (!name) return set;
  // Extra copies can be kept alongside the standard one. Keep them distinct.
  return ROOK_EVERYDAY.includes(item.id) ? name : name + " · " + set;
}

export function rookPieceGroup(item: RookLayerPiece) {
  if (rookLongCoatCompatible(item)) return item.slot === "outer" ? "Layers over Dorian shirts" : "Fits under a long coat";
  if (rookMenuSlot(item) === "outer") return item.presetTop ? "Vests · wear alone" : "Wear alone";
  if (item.slot === "top") return item.id.startsWith("rook-medieval:kaftan-") ? "Kaftans · wear alone" : "Wear alone";
  return item.collection;
}

export function rookLayerNote(item: RookLayerPiece, { top, outer, tie }: RookWardrobe["slots"]) {
  if (item.slot === "harness") return "Worn alone. Replaces your shirt and coat.";
  if (item.slot !== "top" && item.slot !== "outer" && item.slot !== "tie") return;
  if (top && outer) {
    if (!rookLongCoatPair(top, outer)) return "Matched outfit. Wear the pieces separately to change one.";
    const shirt = getRookLayer(top);
    if (shirt) return "Long coat over " + rookPieceName(shirt).split(" · ")[0].toLowerCase() + (tie ? " and tie." : ".");
  }
  if (item.slot === "tie") return;
  if (rookLongCoatCompatible(item)) return item.slot === "outer"
    ? "Pairs with the open shirt, collared shirt or turtleneck."
    : "Wear alone or under a Dorian long coat.";
  return rookMenuSlot(item) === "outer" ? "Worn alone. Replaces your shirt." : "Worn alone. Replaces your coat or vest.";
}
