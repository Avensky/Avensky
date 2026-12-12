import type { RookLayerPiece, RookWardrobe } from "./rookWardrobe";
import { getRookLayer, ROOK_LAYER_PIECES } from "./rookWardrobeValidation";

// Only audited styles share a tile. The catalog remains the save and network contract.
// The first donor is the normal standalone version of the style.
function original(piece: string, label: string, ...donors: number[]) {
  const ids = donors.map(n => `dorian-original-${String(n).padStart(2, "0")}:${piece}`);
  // The leather-jacket exporter retains the native Dorian jeans and shoes.
  if (piece === "pants" || piece === "shoes") ids.push(`rook-leather-jacket:${piece}`);
  return { label, ids };
}

const longCoat = original("coat", "Long coat", 1, 3, 5);
const shortCoat = original("coat", "Short coat", 4);
const styles = [
  original("pants", "Jeans", 6, 1, 2, 3, 4, 5, 7),
  original("shoes", "Dorian shoes", 6, 1, 2, 3, 4, 5, 7),
  original("collar", "Tie", 6, 3, 4),
  original("harness", "Shirt harness", 6, 7),
  original("harness", "Turtleneck harness", 2),
  longCoat, shortCoat,
  original("shirt", "Open shirt", 7, 1),
  original("shirt", "Collared shirt", 6, 3, 4),
  original("shirt", "Turtleneck", 2, 5),
];
const byId = new Map(styles.flatMap(style => style.ids.map(id => [id, style] as const)));
// Focus must survive removing a legacy alias or discarding a preview.
export function rookStyleKey(id: string) {
  return byId.get(id)?.ids[0] ?? id;
}

const order = { original: 0, medieval: 1, base: 2 };
const sorted = [...ROOK_LAYER_PIECES].sort((a, b) => order[a.source] - order[b.source]);

// The long coats share one mesh. A shirt needs its own matching cut under
// that mesh even when the coat came from a different complete look.
export function rookStyleSource(id: string, state: RookWardrobe, available: (piece: RookLayerPiece) => boolean) {
  const item = getRookLayer(id), style = byId.get(id);
  if (item?.slot !== "top" || !style) return item;
  const coat = byId.get(state.slots.outer ?? "");
  const cut = coat && style.ids.find(top => coat.ids.includes(top.replace(/:shirt$/, ":coat")));
  const fitted = getRookLayer(cut);
  return fitted && (id === cut || available(fitted)) ? fitted : getRookLayer(style.ids[0]);
}

export function rookStyleChoices(state: RookWardrobe, available: (item: RookLayerPiece) => boolean) {
  const seen = new Set<typeof styles[number]>();
  const choices: RookLayerPiece[] = [];
  for (const row of sorted) {
    const style = byId.get(row.id);
    if (!style) {
      choices.push(row);
      continue;
    }
    if (seen.has(style)) continue;
    seen.add(style);
    const variants = style.ids.map(id => getRookLayer(id)!);
    const current = variants.find(v => v.id === state.slots[row.slot]);
    const installed = variants.filter(available);
    const selected = current ?? installed.find(v => state.dyes?.[v.id]) ?? installed[0] ?? variants[0];
    choices.push({ ...selected, label: style.label });
  }
  return choices;
}
