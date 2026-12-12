import { makePieceObject, pieceById, type LayoutObject, type LayoutPart, type V3 } from "../document/layoutDocument.ts";
import { terrainPatch } from "../document/terrainGrid.ts";
import { colliderBox } from "./excavation.ts";

/** Physical clubhouse spaces. These placements add no shower, sport or dining actions. */
export type YachtClubAmenityGroup = { id: string; name: string; pieces: LayoutObject[] };
const ground = .5;
const stone = "#e5dcca", trim = "#f3ead8", timber = "#876448", glass = "#44616a";

export const yachtClubPool = {
  cut: { minX: 49.5, maxX: 74.5, minZ: -50.5, maxZ: -39.5 },
  basin: { minX: 50, maxX: 74, minZ: -50, maxZ: -40 },
  deckY: ground, floorY: -.85, waterY: .36,
  stepRise: .225, stepRun: .6, stepCount: 6,
} as const;

/** Replace only the generator's original level shore, before its group is saved.
 * The empty rectangle is occupied by the basin below, never by a turf collider.
 * Refuse an edited or sloping patch rather than silently flattening it. */
export function cutYachtClubPoolGround(shore: LayoutObject): LayoutObject[] {
  if (shore.yaw !== 0 || shore.terrain?.columns !== 2 || shore.terrain.points.length !== 4)
    throw Error("The yacht club pool needs the original rectangular shore patch.");
  const points = shore.terrain.points.map(p => p.map((n, i) => shore.position[i] + n * shore.size[i]));
  const y = points[0][1];
  if (points.some(p => Math.abs(p[1] - y) > .00001))
    throw Error("Review the pool excavation before changing a graded shore.");
  const x0 = Math.min(...points.map(p => p[0])), x1 = Math.max(...points.map(p => p[0]));
  const z0 = Math.min(...points.map(p => p[2])), z1 = Math.max(...points.map(p => p[2]));
  if (points.some(p => ![x0, x1].includes(p[0]) || ![z0, z1].includes(p[2])))
    throw Error("The pool excavation requires rectangular shore corners.");
  const c = yachtClubPool.cut;
  if (!(x0 < c.minX && x1 > c.maxX && z0 < c.minZ && z1 > c.maxZ))
    throw Error("The pool basin must lie wholly within its shore.");
  const rectangles = [
    [x0, c.minX, z0, z1], [c.maxX, x1, z0, z1],
    [c.minX, c.maxX, z0, c.minZ], [c.minX, c.maxX, c.maxZ, z1],
  ];
  return rectangles.map(([a, b, c, d], i) => {
    const item = terrainPatch(i ? shore.id + "-pool-cut-" + i : shore.id,
      shore.name + " · pool excavation " + (i + 1),
      [[[a, y, c], [b, y, c]], [[a, y, d], [b, y, d]]], shore.color,
      "terrain-grid", shore.terrain!.surface);
    item.locked = shore.locked;
    item.solid = shore.solid;
    return item;
  });
}

function box(id: string, name: string, x: number, bottom: number, z: number,
    w: number, h: number, d: number, color = stone, solid = true, piece = "yacht-club-amenity") {
  const item = colliderBox("club-amenity-" + id, piece, [x, bottom, z], [w, h, d], color, 0, solid);
  item.name = name;
  return item;
}

/** One independently editable fixture, with physical parts in native metres. */
function assembly(id: string, name: string, position: V3, size: V3, color = stone) {
  const item = box(id, name, position[0], position[1], position[2], ...size, color);
  item.parts = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number,
      paint = color, solid = true): LayoutPart => {
    const part: LayoutPart = { shape: "box", position: [x, y, z].map((v, i) => (v - position[i]) / size[i]) as V3,
      size: [w, h, d].map((v, i) => v / size[i]) as V3, color: paint, solid };
    item.parts.push(part);
    return part;
  };
  return { item, add };
}

function prop(id: string, piece: string, name: string, position: V3, yaw = 0) {
  const asset = pieceById(piece);
  if (!asset) throw Error("Missing yacht club furnishing " + piece);
  return makePieceObject(asset, "club-amenity-" + id, name, position, yaw);
}

function paving(id: string, name: string, x0: number, x1: number, z0: number, z1: number, color = "#cbbb9d") {
  return box(id, name, (x0 + x1) / 2, ground - .08, (z0 + z1) / 2, x1 - x0, .08, z1 - z0, color);
}

function hipRoof(id: string, x: number, z: number, w: number, d: number, ridge: number, eave: number, peak: number) {
  const p = (a: number, y: number, b: number): V3 => [x + a, y, z + b];
  const panel = (side: string, rows: V3[][]) => terrainPatch("club-amenity-roof-" + id + "-" + side,
    "Members clubhouse · " + id + " roof", rows, "#8a6651", "terrain-grid", "firm");
  const a = w / 2, b = d / 2, r = .09;
  return [
    panel("land", [[p(-a, eave, -b), p(a, eave, -b)], [p(-ridge, peak, -r), p(ridge, peak, -r)]]),
    panel("sea", [[p(-ridge, peak, r), p(ridge, peak, r)], [p(-a, eave, b), p(a, eave, b)]]),
    panel("west", [[p(-a, eave, -b), p(-ridge, peak, -r)], [p(-a, eave, b), p(-ridge, peak, r)]]),
    panel("east", [[p(ridge, peak, -r), p(a, eave, -b)], [p(ridge, peak, r), p(a, eave, b)]]),
    box("roof-" + id + "-ridge", "Clubhouse · cedar roof ridge", x, peak - .04, z, 2 * ridge + .1, .12, .25, timber),
  ];
}

function clubhouse(): YachtClubAmenityGroup[] {
  const floor = paving("members-floor", "Members clubhouse · continuous stone floor", -79, -31, -59, -31, "#caba9f");
  const { item: walls, add } = assembly("members-shell", "Members clubhouse · open rooms and doorways", [-55, .5, -45], [48, 10.6, 28]);
  // A wall is split around each real opening. Its lintel starts 2.8 m above the floor.
  function wall(axis: "x" | "z", constant: number, low: number, high: number, openings: [number, number][] = []) {
    let end = low;
    const segment = (a: number, b: number, y: number, h: number) => {
      if (b <= a) return;
      if (axis === "x") add((a + b) / 2, y, constant, b - a, h, .25);
      else add(constant, y, (a + b) / 2, .25, h, b - a);
    };
    for (const [a, b] of [...openings, [high, high]] as [number, number][]) {
      segment(end, a, ground + 1.8, 3.6);
      segment(a, b, ground + 3.2, .8);
      end = b;
    }
  }
  wall("x", -56, -76, -34, [[-56.7, -53.3]]);
  wall("x", -34, -76, -34, [[-58.2, -51.8]]);
  wall("z", -76, -56, -34);
  wall("z", -34, -56, -34);
  wall("z", -60, -56, -34, [[-41.2, -38.8]]);
  wall("z", -50, -56, -34, [[-41.2, -38.8]]);
  wall("x", -45, -76, -60, [[-66.1, -63.9]]);
  // Deep window reveals, stone sills, cream cornices and colonnade use the same
  // visible geometry as collision. They remain outside every entrance opening.
  for (const x of [-72.8, -67.2, -43, -37.2]) {
    add(x, 2.45, -33.85, 3.5, 2.15, .08, glass);
    add(x, 1.33, -33.7, 3.9, .16, .5, trim);
    for (const dx of [-1.8, 0, 1.8]) add(x + dx, 2.45, -33.76, .10, 2.25, .12, trim);
    add(x, 3.57, -33.72, 3.8, .15, .2, trim);
  }
  for (const x of [-76, -70, -64, -46, -40, -34]) {
    add(x, 2.45, -31.8, .32, 3.9, .32, trim);
    add(x, .68, -31.8, .55, .36, .55, "#b4a78f");
    add(x, 4.27, -31.8, .56, .22, .56, trim);
  }
  add(-55, 4.42, -31.8, 46, .24, .4, trim);
  add(-55, 4.32, -56.2, 43, .28, .4, trim);
  for (const side of [-1, 1]) {
    const x = -55 + side * 5.25;
    add(x, 5.65, -44.7, .25, 2.5, 23.4, glass);
    for (const z of [-54, -49.3, -44.6, -39.9, -35.2]) add(x, 5.65, z, .32, 2.55, .15, trim);
    add(x, 6.99, -44.7, .55, .22, 24.0, trim);
  }
  for (const z of [-56.3, -33.1]) {
    add(-55, 5.65, z, 10.5, 2.5, .25, glass);
    for (const x of [-59.9, -57.45, -55, -52.55, -50.1]) add(x, 5.65, z, .12, 2.6, .32, trim);
    add(-55, 7.0, z, 11, .2, .45, trim);
  }
  const roof = [
    ...hipRoof("west-wing", -68, -44.6, 20, 26.4, 5.2, 4.6, 7.05),
    ...hipRoof("east-wing", -42, -44.6, 20, 26.4, 5.2, 4.6, 7.05),
    ...hipRoof("central-pavilion", -55, -44.5, 14, 29, 4.0, 7.2, 10.5),
  ];
  const changing: LayoutObject[] = [];
  const lockers = assembly("changing-lockers", "Changing room · locker cabinets", [-74.8, ground, -39.7], [1.1, 2, 9.6], timber);
  for (let i = 0; i < 8; i++) {
    const z = -43.55 + i * 1.1;
    lockers.add(-74.8, 1.48, z, .85, 1.96, 1.01, "#916f50");
    lockers.add(-74.34, 1.48, z, .05, 1.83, .92, "#b1936d", false);
    lockers.add(-74.29, 1.55, z + .27, .06, .16, .06, "#d5cec0", false);
  }
  changing.push(lockers.item,
    prop("changing-bench-1", "stage-prop-225", "Changing room · bench", [-70.3, ground, -41.7], 90),
    prop("changing-bench-2", "stage-prop-225", "Changing room · bench", [-70.3, ground, -37.8], 90));
  const showers = assembly("showers", "Showers · four open cubicles with physical partitions", [-68.8, ground, -53.3], [14.5, 2.6, 5.4], "#d8e3df");
  for (let i = 0; i <= 4; i++) showers.add(-75.6 + i * 3.4, 1.65, -53.4, .12, 2.3, 4.4);
  for (let i = 0; i < 4; i++) {
    const x = -73.9 + i * 3.4;
    showers.add(x, 1.75, -55.65, .055, 1.7, .055, "#bcc5c5", false);
    showers.add(x, 2.57, -55.32, .055, .055, .68, "#bcc5c5", false);
    showers.add(x, 2.55, -54.99, .24, .045, .24, "#bcc5c5", false);
    showers.add(x, .507, -53.15, .24, .014, .24, "#7c8a89", false);
  }
  changing.push(showers.item);
  const dining: LayoutObject[] = [];
  for (const [i, [x, z]] of [[-45.8, -50.4], [-38.8, -50.4], [-45.8, -43.9], [-38.8, -43.9]].entries()) {
    dining.push(prop("salon-table-" + i, "harbor-table", "Members dining salon · table", [x, ground, z]));
    for (const [seat, dx, dz] of [[0, -.85, 0], [1, .85, 0], [2, 0, -.85], [3, 0, .85]])
      dining.push(prop("salon-chair-" + i + "-" + seat, "harbor-chair", "Members dining salon · chair",
        [x + dx, ground, z + dz], Math.atan2(-dx, -dz) * 180 / Math.PI));
  }
  const service = assembly("salon-service", "Dining salon · serving counter and cabinets", [-42.3, ground, -54.8], [11.4, 2.3, 1.2], timber);
  service.add(-42.3, 1.02, -54.8, 11.4, 1.04, 1.1);
  service.add(-42.3, 1.58, -54.8, 11.65, .09, 1.2, "#e6dfd0");
  for (const x of [-47, -44.6, -42.2, -39.8, -37.4]) service.add(x, 2.35, -55.25, 2.1, .65, .35, timber);
  dining.push(service.item);
  return [
    { id: "club-members-house", name: "Members clubhouse · mansion, gallery and veranda", pieces: [floor, walls, ...roof] },
    { id: "club-changing-showers", name: "Members clubhouse · changing and four showers", pieces: changing },
    { id: "club-members-salon", name: "Members clubhouse · dining salon", pieces: dining },
  ];
}

/** Spaced steel pickets create the hit boundary; there is no invisible fence slab. */
function fence(id: string, name: string, x0: number, x1: number, z0: number, z1: number,
    height: number, westGate: [number, number], eastGate?: [number, number]) {
  const rail = assembly(id, name, [(x0 + x1) / 2, ground, (z0 + z1) / 2], [x1 - x0, height, z1 - z0], "#55746a");
  function span(a: V3, b: V3) {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]), alongX = a[2] === b[2];
    const n = Math.ceil(length / .44);
    for (let i = 0; i <= n; i++) rail.add(a[0] + (b[0] - a[0]) * i / n, ground + height / 2,
      a[2] + (b[2] - a[2]) * i / n, .055, height, .055);
    for (const y of [ground + .16, ground + height - .07])
      rail.add((a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2, alongX ? length : .06, .065, alongX ? .06 : length);
  }
  span([x0, 0, z0], [x1, 0, z0]); span([x0, 0, z1], [x1, 0, z1]);
  span([x0, 0, z0], [x0, 0, westGate[0]]); span([x0, 0, westGate[1]], [x0, 0, z1]);
  if (eastGate) { span([x1, 0, z0], [x1, 0, eastGate[0]]); span([x1, 0, eastGate[1]], [x1, 0, z1]); }
  else span([x1, 0, z0], [x1, 0, z1]);
  return rail.item;
}

function pool(): YachtClubAmenityGroup {
  const { floorY, waterY } = yachtClubPool;
  const pieces = [
    paving("pool-deck-west", "Pool · west entry terrace", 44, 49.6, -57, -28, "#d1c5ad"),
    paving("pool-deck-east", "Pool · east terrace", 74.4, 80, -57, -28, "#d1c5ad"),
    paving("pool-deck-land", "Pool · landward terrace", 49.6, 74.4, -57, -50.4, "#d1c5ad"),
    paving("pool-deck-sea", "Pool · waterfront terrace", 49.6, 74.4, -39.6, -28, "#d1c5ad"),
    box("pool-floor", "Pool · tiled basin floor", 62, floorY - .25, -45, 24, .25, 10, "#83b8c0"),
  ];
  const shell = assembly("pool-walls", "Pool · basin walls and coping", [62, floorY - .25, -45], [25, 1.6, 11], "#d9d8bd");
  for (const x of [49.8, 74.2]) shell.add(x, (ground + floorY - .25) / 2, -45, .4, ground - floorY + .25, 10.8);
  for (const z of [-50.2, -39.8]) shell.add(62, (ground + floorY - .25) / 2, z, 24, ground - floorY + .25, .4);
  pieces.push(shell.item);
  const water = box("pool-water", "Pool · water over an excavated basin", 62, waterY - .04, -45, 24, .04, 10,
    "#4b9ba7", false, "excavated-water");
  pieces.push(water);
  const stairs = assembly("pool-steps", "Pool · six broad entry steps", [51.8, floorY, -45], [3.6, 1.35, 2.6], "#b7d3d0");
  for (let i = 0; i < yachtClubPool.stepCount - 1; i++) {
    const top = ground - (i + 1) * yachtClubPool.stepRise;
    stairs.add(50 + (i + .5) * yachtClubPool.stepRun, (floorY + top) / 2, -45,
      yachtClubPool.stepRun, top - floorY, 2.6);
  }
  // The sixth tread is the basin floor at x=53.0..53.6, avoiding coplanar floors.
  pieces.push(stairs.item, fence("pool-fence", "Pool terrace · open west gate and perimeter rail", 44, 80, -57, -28, 1.2, [-34.4, -31.6]));
  for (const [i, x] of [55, 62, 69, 76].entries()) {
    pieces.push(prop("pool-bench-" + i, "stage-prop-225", "Pool terrace · bench", [x, ground, -31.3], 180));
  }
  return { id: "club-pool", name: "Pool · excavated basin, entry steps and terrace", pieces };
}

function tennis(): YachtClubAmenityGroup {
  const floor = paving("tennis-floor", "Tennis · court and clear run-off", 96, 137, -56, -28, "#5a8d7a");
  const markings = assembly("tennis-lines", "Tennis · doubles and singles markings", [116.5, ground, -42], [25, .04, 12], "#eee9d7");
  const x0 = 116.5 - 23.77 / 2, x1 = 116.5 + 23.77 / 2;
  for (const z of [-42 - 10.97 / 2, -42 + 10.97 / 2, -42 - 8.23 / 2, -42 + 8.23 / 2])
    markings.add(116.5, ground + .012, z, 23.77, .024, .05, "#eee9d7", false);
  for (const x of [x0, x1]) markings.add(x, ground + .012, -42, .05, .024, 10.97, "#eee9d7", false);
  for (const x of [116.5 - 6.4, 116.5 + 6.4]) markings.add(x, ground + .012, -42, .05, .024, 8.23, "#eee9d7", false);
  markings.add(116.5, ground + .012, -42, 12.8, .024, .05, "#eee9d7", false);
  markings.item.solid = false;
  const net = assembly("tennis-net", "Tennis · net and posts", [116.5, ground, -42], [.16, 1.1, 12.8], "#3f514c");
  // The visible strands themselves block walking; no opaque or hidden net slab.
  // Both ends retain more than 7 m of run-off inside the perimeter fence.
  for (let i = 0; i <= 64; i++) net.add(116.5, ground + .457, -48.4 + i * .2, .025, .914, .025);
  for (let i = 0; i <= 6; i++) net.add(116.5, ground + .04 + i * .14, -42, .025, .025, 12.8);
  net.add(116.5, ground + .926, -42, .075, .035, 12.8, "#e7e5d6");
  for (const z of [-48.4, -35.6]) net.add(116.5, ground + .535, z, .12, 1.07, .12);
  return { id: "club-tennis", name: "Tennis · physical court, net and open side gate", pieces: [floor, markings.item, net.item,
    fence("tennis-fence", "Tennis · perimeter fence with an open west gate", 96, 137, -56, -28, 3, [-43.4, -40.6]),
    prop("tennis-bench", "stage-prop-224", "Tennis · courtside bench", [99.5, ground, -31], 180)] };
}

function sailing(): YachtClubAmenityGroup {
  const pad = paving("sailing-pad", "Sailing school · rigging and briefing yard", -174, -137, -56, -27, "#bcb6a3");
  const shed = assembly("sailing-boathouse", "Sailing school · open equipment boathouse", [-158, ground, -50], [26, 4.6, 12], stone);
  shed.add(-158, 2.5, -55.7, 26, 4, .25);
  shed.add(-170.8, 2.5, -50, .3, 4, 11.4);
  shed.add(-145.2, 2.5, -50, .3, 4, 11.4);
  for (const x of [-169.5, -158, -146.5]) shed.add(x, 2.5, -44.3, .25, 4, .25, trim);
  shed.add(-158, 4.65, -50, 27.5, .25, 13, timber);
  for (const x of [-168.3, -147.7]) {
    for (const z of [-53.8, -50.8, -47.8]) {
      shed.add(x, 1.45, z, .12, 1.9, .12, timber);
      shed.add(x, 1.0, z, 2.5, .1, .12, timber);
      shed.add(x, 2.0, z, 2.5, .1, .12, timber);
    }
  }
  const pieces = [pad, shed.item,
    prop("sailing-briefing-bench-1", "stage-prop-224", "Sailing school · briefing bench", [-160.5, ground, -49.2]),
    prop("sailing-briefing-bench-2", "stage-prop-224", "Sailing school · briefing bench", [-155, ground, -49.2])];
  for (const [i, x] of [-165, -151].entries()) {
    const cradle = assembly("dinghy-cradle-" + i, "Sailing school · dinghy storage cradle", [x, ground, -33.3], [3.5, .45, 4.1], timber);
    for (const z of [-34.65, -31.95]) cradle.add(x, ground + .2, z, 3.5, .4, .28);
    pieces.push(cradle.item, prop("dinghy-" + i, "stage-marina-blue-sail-dinghy", "Sailing school · rigged dinghy in storage",
      [x, ground + .4, -33.3]));
  }
  pieces.push(prop("sailing-kayak", "stage-marina-solo-wood-kayak", "Sailing school · kayak on equipment rack", [-168.3, 1.05, -51.3]));
  return { id: "club-sailing-school", name: "Sailing school · boathouse, rigging and stored craft", pieces };
}

export function yachtClubAmenities(): YachtClubAmenityGroup[] {
  const connections = [
    paving("west-promenade", "Club amenities · west promenade", -176, -23.3, -27, -23),
    paving("east-promenade", "Club amenities · east promenade", 28, 140, -27, -23),
    paving("members-front-walk", "Members clubhouse · veranda approach", -57, -53, -31, -27),
    paving("members-drive-walk", "Members clubhouse · drive approach", -57, -53, -63, -59),
    paving("pool-entry-walk", "Pool · west gate approach", 28, 44, -34.4, -31.6),
    paving("tennis-entry-walk", "Tennis · side gate approach", 92, 96, -43.4, -40.6),
    paving("tennis-promenade-walk", "Tennis · promenade approach", 89, 92, -43.4, -27),
    paving("sailing-member-walk", "Sailing school · route to west member dock", -119.5, -116.5, -23, -15),
    paving("east-member-walk", "Member facilities · route to east member dock", 140, 151.5, -26, -23),
    paving("east-member-shore-walk", "Member facilities · east dock approach", 148.5, 151.5, -23, -15),
  ];
  return [...clubhouse(), pool(), tennis(), sailing(),
    { id: "club-amenity-paths", name: "Members facilities · connected footpaths", pieces: connections }];
}
