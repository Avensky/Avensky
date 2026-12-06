import type { Piece } from "../document/layoutDocument.ts";

export const words = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([a-z])([0-9])/gi, "$1 $2")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/ +/).filter(Boolean);

type Role = { family: string; role: string; terms: string[]; usedIn?: string };
const role = (family: string, label: string, terms: string, usedIn?: string): Role => ({
  family, role: label, terms: words(terms), ...(usedIn ? { usedIn } : {}),
});

const infrastructure: Record<string, Role> = {
  "bridge-span": role("bridge-span", "Road bridge span", "bridge deck modular concrete crossing"),
  "kit-stone_bridge_120m": role("bridge-span", "Stone road bridge", "bridge deck full assembly masonry crossing"),
  "kit-stone_middle": role("bridge-deck-module", "Stone bridge deck module", "bridge span masonry section footbridge foot bridge garden pedestrian pond walkable", "Park pond footbridge"),
  "kit-stone_start": role("bridge-abutment", "Stone bridge approach", "bridge end abutment start masonry"),
  "kit-stone_end": role("bridge-abutment", "Stone bridge approach", "bridge end abutment masonry"),
  "kit-stone_pedestal_large": role("bridge-pier", "Large stone bridge pier", "bridge support pedestal masonry"),
  "kit-stone_pedestal_small": role("bridge-pier", "Small stone bridge pier", "bridge support pedestal masonry"),
  "highway-support-pier": role("bridge-pier", "Viaduct support pier", "bridge column elevated highway support", "Harbor Exchange viaduct"),
  "bridge-lever": role("bridge-control", "Drawbridge control lever", "bridge switch bascule"),
  "urban-tunnel-shell": role("tunnel-shell", "Urban underpass shell", "tunnel bore underpass shell opening separate road"),
  "mountain-curved-tunnel": role("tunnel-cut", "Curved mountain tunnel cut", "tunnel bore opening carved rock separate road"),
  "prefab-wb-bridgeset-bridge03": role("bridge-span", "Road viaduct", "road bridge span deck elevated crossing", "Summit Crossing and Alpine Circuit viaduct"),
  "prefab-wb-bridgeset-roadtunnelentrance": role("tunnel-portal", "Graded road tunnel portal", "tunnel portal opening entrance exit approach ramp", "Summit Crossing and Alpine Circuit portals"),
  "prefab-wb-bridgeset-roadtunnel-15m-tunnelexit": role("tunnel-escape-opening", "Tunnel section with an evacuation opening", "tunnel bore evacuation opening emergency exit side passage", "Summit Crossing and Alpine Circuit evacuation section"),
  "prefab-wb-bridgeset-roadtunnel-30m": role("tunnel-straight", "Straight tunnel section", "tunnel bore road barrel", "Summit Crossing and Alpine Circuit bore"),
  "prefab-wb-bridgeset-underpath03": role("underpass", "Two-level road underpass", "tunnel underpass overpass grade separated decks crossing", "Summit Crossing city underpass"),
};

const names: [RegExp, string, string][] = [
  [/^(?:traffic cone|road cone|cone)(?: \d+)?$/, "traffic-cone", "Traffic cone"],
  [/^(?:street lamp|streetlight|street light|harbor streetlight)(?: \d+)?$/, "street-light", "Street light"],
  [/^(?:parking meter)(?: \d+)?$/, "parking-meter", "Parking meter"],
  [/^(?:bench|park bench)(?: \d+)?$/, "park-bench", "Park bench"],
  [/^(?:trash ?bin|street bin)(?: \d+| big)?$/, "waste-bin", "Waste bin"],
];

export function worldPropRole(piece: Piece): Role {
  const specific = infrastructure[piece.id];
  if (specific) return specific;
  const label = words(piece.label).join(" ");
  if (/^prefab-wb-bridgeset-bridge\d+$/.test(piece.id)) return role("bridge-span", "Road bridge span", "bridge deck crossing");
  if (/^prefab-wb-bridgeset-bridge\d+-pylon/.test(piece.id)) return role("bridge-pylon", "Bridge pylon", "bridge tower support");
  if (/^kit-highway_\d+_ramp/.test(piece.id)) return role("bridge-ramp", "Elevated road approach ramp", "bridge ramp grade elevated highway");
  if (/^under ?path \d+$/.test(label)) return role("underpass", "Two-level road underpass", "tunnel underpass overpass grade separated decks crossing");
  if (piece.category === "tunnels") {
    if (/^entrance/.test(label)) return role("tunnel-portal", "Road tunnel portal", "tunnel entrance opening mouth");
    if (/^underpass/.test(label)) return role("underpass", "Underpass section", "tunnel underpass below road crossing");
    if (/^straight|^road tunnel \d/.test(label)) return role("tunnel-straight", "Straight tunnel section", "tunnel bore road barrel");
    if (/^left|^right|road tunnel bend/.test(label)) return role("tunnel-bend", "Curved tunnel section", "tunnel bore bend curved road");
    if (/door.*frame/.test(label)) return role("tunnel-door-frame", "Tunnel door frame", "service access frame opening");
    if (/^door/.test(label)) return role("tunnel-door", "Tunnel service door", "service access door");
    if (/^air vent|^fan$/.test(label)) return role("tunnel-ventilation", "Tunnel ventilation fixture", "air vent fan");
    if (/^lights?\b/.test(label)) return role("tunnel-light", "Tunnel light", "tunnel lighting fixture");
    if (/^cats? eye/.test(label)) return role("tunnel-reflector", "Tunnel road reflector", "cat eye road marker");
  }
  if (/^subway entrance/.test(label)) return role("subway-entrance", "Subway entrance", "pedestrian subway station entrance opening");
  for (const [pattern, family, display] of names) if (pattern.test(label)) return role(family, display, display);
  // Numbered art variants are a family hint only; separate source nodes keep their own identity.
  const base = label.replace(/(?: (?:pt )?\d+)+$/, "").trim() || label;
  return role(piece.category + "-" + base.replaceAll(" ", "-"), piece.label, base);
}
