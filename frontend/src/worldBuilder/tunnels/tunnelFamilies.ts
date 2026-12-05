import type { Piece } from "../document/layoutDocument.ts";
import { modelAsset } from "../models/modelCatalog.ts";

// Collection names belong to the saved prefab catalog. Keep the two
// independent mountain and urban shells in All alongside the four kits.
export const tunnelFamilies = [
  { id: "BridgeSet", label: "BridgeSet", guide: "Graded entrances, bends and two-level crossings" },
  { id: "Highway", label: "Highway", guide: "Wide portals, straights and bends" },
  { id: "Tunnel System", label: "Tunnel System", guide: "Portals and matching sections in styles A, B and C" },
  { id: "Segments", label: "Modular Segments", guide: "Three underpass sections and a door. Add a separate approach." },
] as const;
export type TunnelFamily = typeof tunnelFamilies[number]["id"] | "all";

function roads(piece: Piece) {
  return piece.model ? modelAsset(piece.model.asset)?.paths : undefined;
}

export function filterTunnels(pieces: Piece[], family: TunnelFamily, drivable: boolean) {
  return pieces.filter(piece => piece.category === "tunnels" &&
    (family === "all" || piece.collection === family) && (!drivable || roads(piece)?.length))
    .sort((a, b) => Number(!!roads(b)?.length) - Number(!!roads(a)?.length));
}

export function tunnelDetail(piece: Piece) {
  const paths = roads(piece);
  if (!paths?.length) return piece.model ? piece.collection + " · Detail" : "Separate road needed";
  const widths = paths.map(path => Number(path.width.toFixed(2))).join(" / ");
  return piece.collection + " · " + widths + " m";
}
