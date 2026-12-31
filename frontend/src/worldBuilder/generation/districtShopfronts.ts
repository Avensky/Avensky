import type { LayoutPart, Piece, V3 } from "../document/layoutDocument.ts";

export const districtShopfronts = [
  ["north-market-outfitters", "North Market Outfitters", "#975c45"],
  ["arcade-apparel", "Arcade Apparel", "#6b7191"],
  ["ridge-precinct", "West Ridge Precinct", "#526c86"],
  ["eastbank-port-police", "Eastbank Port Police", "#526c86"],
  ["eastbank-cabs", "Eastbank Cab Dispatch", "#cb9e44"],
  ["eastbank-transit", "Eastbank Bus Depot", "#56938e"],
  ["freight-distribution", "Freight Street Distribution", "#a57c54"],
  ["quality-fuels", "Quality Fuels", "#c08b50"],
  ["foundry-repair", "Foundry Auto Repair", "#718ca6"],
  ["eastbank-performance", "Eastbank Performance", "#aa625b"],
  ["foundry-refinery", "Foundry Refinery", "#b88d55"],
] as const;

const box = (position: V3, size: V3, color: string, solid = false): LayoutPart =>
  ({ shape: "box", position, size, color, solid });

export const districtSignPieces: Piece[] = districtShopfronts.map(([id, name, accent]) => ({
  id: "sign-" + id, label: name + " sign", category: "props", collection: "Three Cities services",
  description: "Two-post roadside business sign with a colored fascia and lettering on its front face.",
  size: [6.2, 3.65, .42], color: accent,
  parts: [
    box([-.39, .44, 0], [.032, .88, .55], "#686e69", true),
    box([.39, .44, 0], [.032, .88, .55], "#686e69", true),
    box([0, .76, 0], [1, .48, 1], accent, true),
    box([0, .765, .53], [.975, .365, .1], "#284749"),
  ],
}));

// A portable visual-merchandising rack keeps its shirts and rail together when moved.
const rackParts: LayoutPart[] = [
  box([0,.935,0],[1,.03,.055],"#9fa5a3"),
  ...[-.47,.47].flatMap(x => [
    box([x,.48,0],[.018,.93,.06],"#909b98",true),
    box([x,.03,0],[.055,.06,.86],"#555c59",true),
  ]),
];
for (const [i, color] of ["#b86b52","#d3b997","#5f7d88","#728875","#e7cfb4"].entries()) {
  const x = (i - 2) * .18;
  rackParts.push(box([x,.79,0],[.11,.06,.06],"#ac967b"));
  rackParts.push(box([x,.56,0],[.118,.43,.25],color));
  rackParts.push(box([x,.715,0],[.176,.10,.24],color));
}
export const apparelRack: Piece = {
  id:"apparel-display-rack", label:"Clothing display rack", category:"props", collection:"Three Cities retail",
  description:"Independent freestanding rack with five colored garments.", size:[3.15,1.78,.78], color:"#9fa5a3", parts:rackParts,
};
