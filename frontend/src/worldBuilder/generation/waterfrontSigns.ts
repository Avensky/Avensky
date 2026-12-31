import type { LayoutObject } from "../document/layoutDocument.ts";
import { districtShopfronts } from "./districtShopfronts.ts";
import { retailHalls } from "./retailHalls.ts";
import { waterfrontPlaces } from "./waterfrontPlaces.ts";

// Only explicitly mounted plates receive lettering. Deleting a plate in an
// edited layout removes its lettering, including when the building is copied.
export const civicSignPlate = "#284749";
export const signedPlaces = [
  "waterfront-library", "waterfront-police", "waterfront-fire",
  "waterfront-hospital", "waterfront-clinic", "waterfront-harbor-tower",
] as const;
const platePieces = [...signedPlaces, ...retailHalls.map(h => h.id), ...districtShopfronts.map(([id]) => "sign-" + id), "geo-birch-aquarium", "geo-geisel-library"];
export const signNames = [...signedPlaces.map(id => waterfrontPlaces[id].name), ...retailHalls.map(h => h.name), ...districtShopfronts.map(([,name]) => name), "Birch Aquarium at Scripps", "UC San Diego · Geisel Library"];

export function waterfrontSign(item: LayoutObject) {
  const row = platePieces.findIndex(id => id === item.piece);
  if (row < 0) return;
  const plate = item.parts.find(p => p.color === civicSignPlate && p.shape === "box" && p.solid === false);
  return plate && { row, plate };
}
