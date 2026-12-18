// Original, movable retail studies. No GPS coordinates or installed-world IDs.
// Each character spans 12 m. Ground rows run toward the parking aisle (+Z).
// . open, o planted, ~ water, + roofed, : roofed lounge. Other keys are
// tenancies. Paired AA, MM and CC are single, double-width destinations.
export type Court = {
  id: string; name: string; title: string; description: string; parkingRamp?: boolean;
  landmark: "cascade" | "pergola" | "arc" | "obelisk" | "lantern" | "steps";
  signature: [string, string]; accent: string; trim: string; rows: string[]; upper: string[];
};

export const regionalCourts: Court[] = [
  {
    id: "sd-chula-vista-center", parkingRamp: true, name: "Chula Vista Center", title: "Twin courts",
    description: "An outdoor paseo leads to the fountain and upper Bayfront Cinema. Ground-level parking wraps around the shops.",
    landmark: "cascade", signature: ["C", "Bayfront Cinema"], accent: "#b95237", trim: "#efd198",
    rows: ["AABPBDD", "..o..~.", "S..B..F", "T~.+.oF", "H..M..G", "Bo...oK"],
    upper: ["BBGCCDD"],
  },
  {
    id: "sd-otay-ranch-town-center", name: "Otay Ranch Town Center", title: "Orchard walk",
    description: "A shaded high street opens into a planted square with a market at the far end.",
    landmark: "pergola", signature: ["P", "Orchard Press"], accent: "#3b7664", trim: "#ecc077",
    rows: ["AA..MM..", "..oo..oD", "S..B..oF", "B..P...D", "..o~o...", "K..o..GG", "H..T..o."],
    upper: [],
  },
  {
    id: "sd-las-americas-premium-outlets", name: "Las Americas Premium Outlets", title: "Outlet courtyards",
    description: "Take three short shopping loops around back-to-back outlet rows.",
    landmark: "arc", signature: ["B", "Border Stitch"], accent: "#a34d49", trim: "#e6a761",
    rows: ["SSBB..AA.", "..o...o..", "B.BB.BB.S", "B....~..D", "..SS.BB.F", "B.o...o..", "S.BB..T.K"],
    upper: [],
  },
  {
    id: "sd-westfield-utc", parkingRamp: true, name: "Westfield UTC", title: "Transit terraces",
    description: "A sheltered approach runs through two gardens to the upper dining terrace.",
    landmark: "steps", signature: ["D", "Torrey Table"], accent: "#34697d", trim: "#c1a576",
    rows: ["AABBDDHG", "..o..o..", "B..o+..S", "T.~.+o.B", "...o:..P", "MM..+o.D"],
    upper: ["HHBBDDFG"],
  },
  {
    id: "tj-peninsula", parkingRamp: true, name: "Península Tijuana", title: "Jardines en altura",
    description: "Two elevated walks turn back above the garden and water court. Separate lobbies open on the ground floor.",
    landmark: "cascade", signature: ["C", "Cine Mirador"], accent: "#43695e", trim: "#d89464",
    rows: ["AABHBDDL", ".o...o..", "S..~..oP", "B.o.o..F", "..D..o.D", "L..o..MM"],
    upper: ["SSTPBBDF", "LGGCCFDD"],
  },
  {
    id: "tj-alameda-otay", name: "Alameda Otay Town Center", title: "Paseo de los portales",
    description: "Three lobby entrances line a pedestrian cross street between shops and dining.",
    landmark: "lantern", signature: ["D", "Café Umbral"], accent: "#97513a", trim: "#bdb894",
    rows: ["L..AA..L", ".o....o.", "D.:BB:.P", "F.::::.H", "B.:TT:.S", ".o....o.", "MM..L..D"],
    upper: [],
  },
  {
    id: "tj-sendero", name: "Plaza Sendero Tijuana", title: "Mercado central",
    description: "A covered concourse links large anchors, food counters and two freestanding shops.",
    landmark: "obelisk", signature: ["M", "Mercado Sendero"], accent: "#b6402a", trim: "#edb642",
    rows: ["AABBFFMM", "++:++:++", "S+T++D+G", "S++++++G", "..o..o..", ".P....H."],
    upper: [],
  },
  {
    id: "sd-fashion-valley", name: "Fashion Valley", title: "Palm galleries",
    description: "Two fashion wings frame a long water court and upper showrooms.",
    landmark: "lantern", signature: ["B", "Palm & Pleat"], accent: "#966446", trim: "#ded0ac",
    rows: ["AABBBBHAA", ".........", "B.o.~.o.B", "B..DDD..B", "S.o...o.H", "..B...T.."],
    upper: ["AABBDDBSS"],
  },
  {
    id: "sd-mission-valley", name: "The Valley", title: "Market square",
    description: "Four short storefront rows open onto a central event space and a second market entrance.",
    landmark: "arc", signature: ["M", "Valley Harvest"], accent: "#547487", trim: "#dda067",
    rows: ["MM..AA.", ".o..o..", "H.BP..T", "..o...D", "G...~.F", "..DD..B"],
    upper: [],
  },
  {
    id: "sd-grossmont-center", name: "Grossmont Center", title: "Garden arcades",
    description: "Follow the garden zigzag between the market, family shops and two anchor buildings.",
    landmark: "pergola", signature: ["P", "Mesa Books"], accent: "#457460", trim: "#d2b57b",
    rows: ["AA..BB..", "..oo..oD", "S..o..oP", "Bo..oo..", "..Mo..oF", "H.o..o..", "K...AA.G"],
    upper: [],
  },
  {
    id: "sd-parkway-plaza", name: "Parkway Plaza", title: "Cinema hall",
    description: "A roofed T-shaped arcade splits at the central lounge. A wide cinema faces the food hall.",
    landmark: "lantern", signature: ["C", "Matinee West"], accent: "#6c5381", trim: "#cb8565",
    rows: ["AACCTGG", "++::+++", "B++S++F", "HB+++DF", "++:+:++", "MM+++AA"],
    upper: [],
  },
  {
    id: "sd-north-county-mall", parkingRamp: true, name: "Mershops North County", title: "Summit hall",
    description: "Two stacked galleries overlook a covered central hall with a games lounge.",
    landmark: "steps", signature: ["G", "Summit Games"], accent: "#36556b", trim: "#d3936e",
    rows: ["MMHBBAA", ".......", "B+:++:G", "T++B++G", "D+:++:F", "..+S+.."],
    upper: ["AABDDSS", "GGFCCDK"],
  },
  {
    id: "sd-shoppes-at-carlsbad", parkingRamp: true, name: "The Shoppes at Carlsbad", title: "Coast gallery",
    description: "A sheltered crosswalk separates the upper cinema from two open dining patios.",
    landmark: "arc", signature: ["C", "Tide Cinema"], accent: "#26788a", trim: "#efbb84",
    rows: ["AABTPBDD", "..o...o.", "S..+...D", "B+:+:+:F", "K..+o...", "..GG..MM"],
    upper: ["BBSCCGDD"],
  },
  {
    id: "sd-carlsbad-premium-outlets", name: "Carlsbad Premium Outlets", title: "Courts by the coast",
    description: "Twin shop islands split a garden walk. Cross between the fountains.",
    landmark: "cascade", signature: ["S", "Saltline Supply"], accent: "#436987", trim: "#cf9766",
    rows: ["BBS..SSB", "...oo...", "S.B..B.S", "B.S..B.B", ".~....~.", "D.B..S.P", "..o..o.F"],
    upper: [],
  },
  {
    id: "sd-del-mar-highlands", name: "Del Mar Highlands Town Center", title: "Sunset steps",
    description: "An upper restaurant row faces open dining pockets and a produce market.",
    landmark: "pergola", signature: ["D", "Sky Deck Café"], accent: "#99492e", trim: "#dfbd87",
    rows: ["MMTBDD", "..o...", "D..o.F", ".oB..D", "K...oP"],
    upper: ["HPBDFD"],
  },
  {
    id: "sd-one-paseo", name: "One Paseo", title: "Village lanes",
    description: "Small boutiques and independent lobbies alternate with short garden lanes.",
    landmark: "lantern", signature: ["P", "Lane Editions"], accent: "#83624f", trim: "#92aa80",
    rows: ["L.oD..", "..o..P", "B...o.", ".oB..D", "P..o..", "..H.oL"],
    upper: [],
  },
  {
    id: "tj-plaza-rio", name: "Plaza Río Tijuana", title: "Patios del río",
    description: "A shaded cross connects the big shops to a fountain court, cafés and a market.",
    landmark: "obelisk", signature: ["M", "Río Abasto"], accent: "#317683", trim: "#eeb26b",
    rows: ["AA..MM..", ".o+.o+.D", "B.+.B+.F", "++:~+:++", "T.+.S+.B", "..+..+..", "GG..P.AA"],
    upper: [],
  },
  {
    id: "tj-galerias-hipodromo", parkingRamp: true, name: "Galerías Hipódromo", title: "Terraza de cine",
    description: "The upper cinema shares a balcony with cafés overlooking a long dining patio.",
    landmark: "steps", signature: ["C", "Cine Terraza"], accent: "#864658", trim: "#d8b675",
    rows: ["AABBDDF", ".o..o..", "S..D..F", ".o....D", "B..~.o.", "..GG..P"],
    upper: ["BBDCCDF"],
  },
  {
    id: "tj-macroplaza-insurgentes", name: "Macroplaza Insurgentes", title: "Plaza mayor",
    description: "Large stores face a broad forecourt. Smaller services and food stalls form a separate row.",
    landmark: "arc", signature: ["H", "Casa del Este"], accent: "#a54338", trim: "#d5a35a",
    rows: ["AAMMHHAA", "........", "..o.:.o.", "B.T..P.F", "....~..F", "GG..DD.."],
    upper: [],
  },
  {
    id: "tj-paseo-chapultepec", name: "Paseo Chapultepec", title: "Patio de noche",
    description: "A compact dining court opens toward a cinema with a second lane beside the restaurants.",
    landmark: "cascade", signature: ["C", "Cine Nocturno"], accent: "#694568", trim: "#da9467",
    rows: ["CCBDD", "..o..", "F...D", ".~.o.", "P...B"],
    upper: [],
  },
  {
    id: "sd-viejas-outlet-center", name: "Viejas Outlet Center", title: "Creek walk",
    description: "Offset outlet courts meet at a garden passage with water at each end.",
    landmark: "lantern", signature: ["S", "Creekside Run"], accent: "#7c4b3a", trim: "#c98745",
    rows: ["SSB..AA.", "...o....", "B.~.BB.S", "..o.o...", "S.BB.~.D", "B...o..F", "..SS..P."],
    upper: [],
  },
  {
    id: "sd-forum-carlsbad", name: "The Forum Carlsbad", title: "Garden forum",
    description: "A garden court and shaded seats separate the home shops from the dining village.",
    landmark: "pergola", signature: ["H", "Garden Ceramics"], accent: "#57754e", trim: "#c78a60",
    rows: ["HH..BBD", "..o....", "B.o.o..", "P..o..F", "..:::.D", "S..B..H"],
    upper: [],
  },
];

// These are fictional tenants for design review. Keep stable IDs tied to
// floor and bay, independent of a change to the user-facing name.
const trade: Record<string, [string, string, string]> = {
  A: ["Department store", "Longitude", "Horizonte"],
  B: ["Fashion", "Selvedge", "Lino"],
  C: ["Cinema", "Blue Hour", "Cine Estela"],
  D: ["Café", "Daybreak", "Café Nube"],
  F: ["Food", "Fire & Salt", "Maíz y Sal"],
  G: ["Arcade", "Quarter Turn", "Recreo"],
  H: ["Home", "Kiln", "Barro"],
  K: ["Kids", "Kite Club", "Papalote"],
  L: ["Lobby", "The Landing", "Portal"],
  M: ["Market", "Grove", "Cosecha"],
  P: ["Books", "Fold", "Pliego"],
  S: ["Sports", "Ridge Run", "Cumbre"],
  T: ["Tech", "Frequency", "Frecuencia"],
};

export type Bay = {
  id: string; key: string; category: string; tenant: string; level: number;
  x: number; z: number; span: number; yaw: number;
};

const walk = (key: string) => !!key && ".o~+:".includes(key);
const alternatives: Record<string, [string[], string[]]> = {
  A: [["South & Main", "Arc"], ["La Esquina", "Albor"]],
  B: [["Cutline", "Woven", "Kestrel", "Softlight", "Pleat", "Twill", "Loft 8", "Contour"], ["Corte", "Trama", "Gaviota", "Luz", "Pliegue", "Sarga"]],
  D: [["Oat & Honey", "Slow Pour", "Mica", "Sunday"], ["Pan de Sol", "Filtro", "Miga", "Domingo"]],
  F: [["The Skillet", "Plum", "Local Catch"], ["Comal", "Ciruela", "Costa"]],
  S: [["Backspin", "Pace", "Courtline", "Summit"], ["Giro", "Ritmo", "Cancha", "Cima"]],
  L: [["West Hall", "Terrace"], ["Torre Médica", "Hotel Brisa"]],
  G: [["Replay", "Token"], ["Pixel", "Ficha"]],
  H: [["Timber", "Loom"], ["Madera", "Telar"]],
  P: [["Spine", "Leaf"], ["Lomo", "Página"]],
  T: [["Relay", "Wire"], ["Enlace", "Cable"]],
};

export function courtBays(site: Court) {
  const bays: Bay[] = [];
  const mx = site.id.startsWith("tj-");
  const serial = new Map<string, number>();
  const w = site.rows[0].length;
  // An upper row must sit on a continuous roof behind a clear gallery.
  if (site.upper.length && (/[.o~+:]/.test(site.rows[0]) || /[^.o~]/.test(site.rows[1]))) {
    throw Error("The upper gallery needs a full support row and clear frontage.");
  }
  function band(row: string, r: number, level: number) {
    if (row.length !== w) throw Error("Inconsistent court width");
    for (let c = 0; c < w; c++) {
      const key = row[c];
      if (!level && walk(key)) continue;
      if (!trade[key]) throw Error("Unknown bay " + key);
      const [category, en, es] = trade[key];
      const span = "AMC".includes(key) && row[c + 1] === key ? 2 : 1;
      const facesPath = (line: number) => line === site.rows.length ||
        Array.from({ length: span }, (_, n) => walk(site.rows[line]?.[c + n])).every(Boolean);
      const yaw = level || facesPath(r + 1) ? 0 : facesPath(r - 1) ? 180
        : span === 1 && walk(row[c + 1]) ? 90 : span === 1 && walk(row[c - 1]) ? -90 : null;
      if (yaw === null) throw Error("No public approach at " + site.name + " " + r + "/" + c);
      const n = serial.get(key) ?? 0;
      serial.set(key, n + 1);
      const brand = mx ? es : en;
      const tenant = n === 0 ? (site.signature[0] === key ? site.signature[1] : brand)
        : alternatives[key]?.[mx ? 1 : 0][n - 1] ?? brand + " " + (n + 1);
      bays.push({
        id: "l" + level + "-r" + r + "-b" + c, key, category, level, span, yaw,
        x: (c + (span - w) / 2) * 12, z: r * 12, tenant,
      });
      c += span - 1;
    }
  }
  site.rows.forEach((row, r) => band(row, r, 0));
  site.upper.forEach((row, i) => band(row, 0, i + 1));
  return bays;
}
