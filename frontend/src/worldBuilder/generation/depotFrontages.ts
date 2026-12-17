import type { LayoutObject } from "../document/layoutDocument.ts";

export type DepotFrontage = {
  front: "+Z" | "+X";
  wall: string;
  trim: string;
  glass: string;
  bay: number;
  returns: "all" | "corner" | "party";
};

// Front is the authored street elevation, before rotating into a parcel.
// The palette and bay spacing belong to the display used at a distance.
const byAsset = new Map<string, DepotFrontage>([
  ["commercial-bookstore-b", { front: "+Z", wall: "#976a51", trim: "#e1cca8", glass: "#4d6d73", bay: 3.8, returns: "party" }],
  ["commercial-comedy-club-2x2", { front: "+Z", wall: "#a36c50", trim: "#dac4a3", glass: "#4d5c68", bay: 3.2, returns: "corner" }],
  ["commercial-shop-13-4x3", { front: "+Z", wall: "#b8bab2", trim: "#deded4", glass: "#497481", bay: 2.8, returns: "all" }],
  ["commercial-cafe-01-3x2", { front: "+X", wall: "#c6b7a0", trim: "#e6d9ba", glass: "#526d69", bay: 3.6, returns: "all" }],
  ["commercial-mcw-2w-14f-cor-level-3", { front: "+Z", wall: "#b39275", trim: "#e1c7aa", glass: "#486671", bay: 2.9, returns: "corner" }],
  ["commercial-game-arcade-3x4", { front: "+Z", wall: "#a88777", trim: "#d4bb93", glass: "#3e5e6b", bay: 2.9, returns: "party" }],
  ["commercial-shop-03-4x3", { front: "+Z", wall: "#b6b6ad", trim: "#e4ddd1", glass: "#4a727d", bay: 3.1, returns: "corner" }],
  ["commercial-laundromat", { front: "+Z", wall: "#ab9a85", trim: "#e3d2bd", glass: "#526f71", bay: 3.3, returns: "all" }],
  ["commercial-com-low-01-2x2-level-1", { front: "+Z", wall: "#aa795f", trim: "#e0c9a7", glass: "#486a72", bay: 3.1, returns: "corner" }],
  ["commercial-com-low-01-2x3-level-1", { front: "+Z", wall: "#bcae90", trim: "#e3d7bc", glass: "#577674", bay: 3.6, returns: "all" }],
]);

const squareAssets = new Map([
  ["west-ridge-laundromat", "commercial-laundromat"],
  ["west-ridge-bookstore", "commercial-bookstore-b"],
  ["west-ridge-corner-shops", "commercial-com-low-01-2x2-level-1"],
  ["west-ridge-market", "commercial-com-low-01-2x3-level-1"],
]);

export function generatedFrontage(item: LayoutObject) {
  const asset = item.model?.asset;
  if (!asset) return;
  if (/^geo-block-\d+-lot-commercial-\d+$/.test(item.id) || squareAssets.get(item.id) === asset) {
    return byAsset.get(asset);
  }
}
