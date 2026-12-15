import type { LayoutObject, LayoutPart, V3 } from "../document/layoutDocument.ts";
import { courtBays, type Bay, type Court } from "./regionalCourts.ts";

export const storey = 5.4;
const stone = "#e5d9c2", slate = "#294454", timber = "#a46d4b";
const cream = "#f9ecd2", green = "#468261", glass = "#78a7ac";

// Specify dimensions in metres. Only convert to normalized coordinates at
// the part boundary. The renderer and native layout share this shape format.
export function assembly(id: string, name: string, piece: string, position: V3, size: V3, color: string, yaw = 0) {
  const parts: LayoutPart[] = [];
  const item: LayoutObject = { id, name, piece: "court-" + piece, position, size, color,
    yaw, locked: false, solid: true, parts };
  function box(x: number, bottom: number, z: number, w: number, h: number, d: number,
    tint: string, solid = true, rise = 0) {
    const [sx, sy, sz] = size;
    parts.push({
      shape: "box", position: [x / sx, (bottom + h / 2) / sy, z / sz],
      size: [w / sx, h / sy, d / sz], color: tint,
      ...(solid ? {} : { solid: false }), ...(rise ? { rise: rise / sy } : {}),
    });
  }
  return { item, box };
}

function storefront(site: Court, bay: Bay) {
  const { key, span, tenant, level } = bay;
  const w = span * 12, half = w / 2;
  const color = "DF".includes(key) ? "#b4603c" : "CG".includes(key) ? slate
    : "MP".includes(key) ? "#4d7962" : key === "L" ? "#496477" : site.accent;
  const { item, box } = assembly(bay.id, tenant + " · " + bay.category, "shop-" + key,
    [bay.x, level * storey, bay.z], [w, storey, 12], color, bay.yaw);
  // The slab above this unit doubles as the next floor. Keep a central
  // 3.2 m opening below the lintel, without a full-bay collision proxy.
  box(0, 5.1, 0, w, .3, 12, stone);
  box(0, 0, -5.87, w, 5.1, .26, cream);
  box(0, 3.55, 5.68, w - .48, 1.55, .6, color);
  box(0, 3.42, 5.42, w - .48, .13, 1.14, site.trim);
  for (const side of [-1, 1]) {
    box(side * (half - .12), 0, .13, .24, 5.1, 11.74, stone);
    const pane = half - 1.84, x = side * (1.6 + pane / 2);
    box(x, 0, 5.08, pane, .54, .25, slate);
    box(x, .54, 5.08, pane, 2.88, .13, glass);
    box(side * 1.69, 0, 5.09, .18, 3.42, .32, color);
    box(x, .54, 5.19, .09, 2.88, .1, slate);
    box(side * (half - .43), 0, 5.54, .38, 5.1, .84, site.trim);
    box(side * 2.6, 4.98, 0, .32, .12, 7.8, "#fff4c9", false);
  }
  if (key === "C") {
    box(0, .9, -5.51, w * .72, 3.5, .24, "#9bc4d8");
    if (site.id === "sd-chula-vista-center") {
      // A stepped marquee and paired ticket windows frame the upper entry.
      for (const side of [-1, 1]) {
        box(side * 6.7, 0, 5.54, 3.2, 1.04, .68, timber);
        for (let n = 0; n < 4; n++) {
          box(side * (8.5 + n * .74), 3.61, 5.98, .42, 1.36 - n * .24, .04, "#ffdd8a", false);
        }
      }
      // Raised lettering over the fascia, with the entrance centered below.
      const letters = ["0111010000100001000001110", "1111100100001000010011111",
        "1000111001101011001110001", "1111110000111101000011111"];
      letters.forEach((glyph, col) => [...glyph].forEach((lit, k) => {
        if (lit === "1") box((col - 1.5) * 1.5 + (k % 5 - 2) * .25,
          4.81 - .27 * Math.floor(k / 5), 5.98, .235, .24, .04, "#ffedab", false);
      }));
    }
    for (const side of [-1, 1]) for (let r = 0; r < 3; r++) {
      box(side * w / 4, 0, -2 + 2 * r, w / 2 - 2.8, .47, .72, "#92394b");
      box(side * w / 4, .47, -1.72 + 2 * r, w / 2 - 2.8, .64, .16, "#692e40");
    }
  } else if (key === "D" || key === "F") {
    box(0, 0, -3.8, 8.4, 1.05, 1.1, timber);
    box(0, 1.05, -3.8, 8.6, .1, 1.25, cream);
    for (const side of [-1, 1]) for (const z of [-.8, 2.35]) {
      box(side * 3.5, 0, z, 1.25, .76, 1.1, timber);
      for (const offset of [-1, 1]) box(side * 3.5, 0, z + offset, .62, .45, .56, color);
    }
  } else if (key === "G") {
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      box(side * 4, 0, 2.75 - 2 * i, 1.15, 2.15, 1.14, slate);
      box(side * 3.39, 1.1, 2.75 - 2 * i, .08, .76, .9, i % 2 ? "#53c2c0" : site.trim);
    }
  } else if (key === "L") {
    box(-3, 0, -1, 3.4, 1.1, 1.2, timber);
    box(3.7, 0, 2, 1, .48, 3, site.trim);
    box(0, 0, -5.58, 3.2, 3.2, .3, slate);
  } else {
    // Books and groceries use high shelving, fashion has paired racks,
    // tech uses low tables. Keep the central through aisle clear.
    const tall = "MP".includes(key), apparel = "BSKA".includes(key);
    box(0, 0, -4, w * .5, 1, 1.2, timber);
    for (const side of [-1, 1]) for (let i = 0; i < span; i++) {
      const x = side * (3.5 + i * 5);
      box(x, 0, .5, 1.5, tall ? 1.75 : .7, 4.8, tall ? timber : stone);
      for (let n = 0; n < 4; n++) {
        box(x, tall ? 1.75 : .7, -1.2 + n * 1.14, apparel ? .65 : 1.14,
          apparel ? .92 : .24, .81, n % 2 ? color : site.trim);
      }
    }
  }
  return item;
}

function publicSpace(site: Court, key: string, column: number, row: number, focal: boolean) {
  const x = (column + .5 - site.rows[0].length / 2) * 12;
  const shelter = key === "+" || key === ":";
  const water = key === "~";
  const { item, box } = assembly("space-" + row + "-" + column,
    focal ? site.title + " · " + site.landmark : shelter ? "Shaded arcade" : water ? "Water court" : "Planted court",
    shelter ? "canopy" : water ? "water" : "garden",
    [x, 0, row * 12], [12, focal || shelter ? 5.1 : 1.2, 12], shelter ? stone : water ? glass : green);
  if (shelter) {
    box(0, 4.85, 0, 12, .25, 12, cream);
    for (const side of [-1, 1]) {
      box(side * 5.45, 0, -5.45, .35, 4.85, .35, site.accent);
      box(side * 5.45, 0, 5.45, .35, 4.85, .35, site.accent);
      box(side * 3.5, 4.72, 0, .16, .13, 11.8, site.trim, false);
    }
  }
  if (key !== "+") {
    const offset = site.upper.length && row === 1 ? 1.4 : 0;
    box(0, 0, offset, 4.8, .48, 3.6, stone);
    box(0, .48, offset, 4.3, water ? .05 : .38, 3.12, water ? "#55b4bc" : green);
    for (const side of [-1, 1]) box(side * 2.7, 0, offset, .6, .46, 3.5, timber);
    // Keep each landmark inside the planted island and below arcade roofs.
    if (focal) {
      const base = water ? .53 : .86;
      if (site.landmark === "cascade") {
        for (let n = 0; n < 3; n++) {
          box(0, base + n * .48, offset, 3.6 - n, .37, 2.6 - n, stone);
          box(0, base + n * .48 + .37, offset, 3.4 - n, .11, 2.5 - n, "#55b4bc");
        }
      } else if (site.landmark === "pergola" || site.landmark === "arc") {
        for (const side of [-1, 1]) box(1.8 * side, base, offset, .34, 3, .46, site.accent);
        if (site.landmark === "arc") box(0, base + 3, offset, 4.1, .38, .46, site.trim);
        else {
          box(0, base + 3, offset, 4.6, .19, .45, timber);
          for (let i = -4; i <= 4; i++) box(i * .5, base + 3.19, offset, .24, .18, 3.5, site.trim);
        }
      } else if (site.landmark === "steps") {
        for (let i = -2; i <= 2; i++) box(i * .78, base, offset, .72, 2.9 - Math.abs(i), 1.4, i % 2 ? site.accent : site.trim);
      } else if (site.landmark === "lantern") {
        for (const x of [-1.4, 0, 1.4]) {
          const height = x === 0 ? 2.8 : 1.9;
          box(x, base, offset, .2, height, .2, slate);
          box(x, base + height, offset, .84, .88, .84, site.trim);
          box(x, base + height + .88, offset, .94, .14, .94, site.accent);
        }
      } else {
        box(0, base, offset, 1.5, 1.1, 1.5, site.trim);
        box(0, base + 1.1, offset, .9, 2.6, .9, site.accent);
      }
    }
  }
  return item;
}

function addGallery(objects: LayoutObject[], width: number, level: number, levels: number, frontRamp: boolean) {
  const half = width / 2, y = level * storey, sign = level === 1 ? 1 : -1;
  const id = "level-" + level;
  // Ascend along the rear edge. The second flight reverses at the east
  // landing. Each rail follows the same X shear as its walking surface.
  const ramp = assembly(id + "-ramp", "Rear ramp L" + level, "ramp",
    [0, y - storey - .24, -4 - level * 4], [width, storey + 1.5, 4], slate);
  const rise = sign * storey;
  ramp.box(0, storey / 2, 0, width, .24, 4, stone, true, rise);
  for (const side of [-1, 1]) {
    ramp.box(0, storey / 2 + .24, side * 1.92, width, 1.15, .16, slate, true, rise);
  }
  objects.push(ramp.item);
  const piers = assembly(id + "-piers", "Ramp piers L" + level, "piers",
    [0, 0, -4 - level * 4], [width, y, 4], stone);
  for (let x = -half + 12; x < half; x += 12) {
    const underside = y - storey / 2 - .24 + rise * x / width;
    for (const side of [-1, 1]) piers.box(x, 0, side * 1.6, .45, underside, .5, stone);
  }
  objects.push(piers.item);
  const gallery = assembly(id + "-walk", "Shop gallery L" + level, "gallery",
    [0, y - .25, 8], [width, 1.45, 4], stone);
  gallery.box(0, 0, 0, width, .25, 4, stone);
  gallery.box(0, .25, 1.92, width, 1.15, .16, slate);
  gallery.box(-sign * (half - .08), .25, 0, .16, 1.15, 4, slate);
  objects.push(gallery.item);
  const end = assembly(id + "-return", "Gallery landing L" + level, "landing",
    [sign * (half + 2.5), y - .25, -2], [5, 1.45, 24], stone);
  end.box(0, 0, 0, 5, .25, 24, stone);
  end.box(sign * 2.42, .25, 0, .16, 1.15, 24, slate);
  end.box(0, .25, -11.92, 5, 1.15, .16, slate);
  if (level !== 1 || !frontRamp) end.box(0, .25, 11.92, 5, 1.15, .16, slate);
  end.box(-sign * 2.42, .25, 2, .16, 1.15, 12, slate);
  // Leave a landing open only at the ends of flights that actually exist.
  if (level === 2) end.box(2.42, .25, -6, .16, 1.15, 4, slate);
  if (level === 1 && levels === 1) end.box(-2.42, .25, -10, .16, 1.15, 4, slate);
  objects.push(end.item);
  const legs = assembly(id + "-legs", "Landing piers L" + level, "piers",
    [sign * (half + 2.5), 0, -2], [5, y - .25, 24], stone);
  // Keep the west ground-floor approach clear between the two pier lines.
  for (const side of [-1, 1]) for (const z of [-11.6, -4, 4, 11.6]) {
    legs.box(side * 2.18, 0, z, .48, y - .25, .48, stone);
  }
  objects.push(legs.item);
  const supports = assembly(id + "-supports", "Gallery columns L" + level, "columns",
    [0, y - storey, 9.5], [width, storey - .25, .4], stone);
  for (let x = -half + 12; x < half; x += 12) {
    supports.box(x, 0, 0, .4, storey - .25, .4, stone);
  }
  objects.push(supports.item);
}

// A second approach joins the east return directly to the parking apron.
// Rotate the local X run by 90 degrees so the high end faces the gallery.
function parkingApproach(width: number, edge: number) {
  const run = edge - 10, x = width / 2 + 2.5, z = edge - run / 2;
  if (run < 10 * storey) throw Error("The direct parking approach exceeds 10% grade.");
  const ramp = assembly("east-ramp", "East pedestrian ramp", "ramp",
    [x, -.24, z], [run, storey + 1.5, 5], slate, 90);
  ramp.box(0, storey / 2, 0, run, .24, 5, stone, true, storey);
  const piers = assembly("east-piers", "East approach piers", "piers",
    [x, 0, z], [run, storey, 5], stone, 90);
  for (const side of [-1, 1]) {
    ramp.box(0, storey / 2 + .24, side * 2.42, run, 1.15, .16, slate, true, storey);
    for (let d = 8; d < run; d += 8) {
      piers.box(d - run / 2, 0, side * 2.1, .45, storey * d / run - .24, .5, stone);
    }
  }
  return [ramp.item, piers.item];
}

export const frontParking = (site: Court) => 2 * Math.floor((site.rows[0].length * 6 - 4) / 3);

export function parkingCount(site: Court) {
  return frontParking(site) + (site.id === "sd-chula-vista-center" ? 104 : 0);
}

// Two double-loaded surface aisles. Leave the 6 m central path and both
// ends open. The side drives reach the existing front parking cross aisle.
function cinemaParking() {
  const lot = assembly("cinema-lot", "Cinema parking · 104 spaces", "parking",
    [0, -.24, -35], [94, .5, 42], "#485459");
  lot.box(0, 0, -1, 94, .24, 40, "#485459");
  lot.box(0, 0, 20, 94, .24, 2, stone);
  for (const z of [-18, -4, 2, 16]) {
    for (const sign of [-1, 1]) for (let n = 0; n <= 13; n++) {
      lot.box(sign * (3 + 3 * n), .24, z, .12, .02, 5.8, cream, false);
    }
  }
  for (let n = 0; n < 32; n++) lot.box(0, .24, -20.5 + n * 1.25, 4.2, .02, .48, cream, false);
  const drives = [-1, 1].map(side => {
    const road = assembly(side < 0 ? "east-drive" : "west-drive", "Surface parking loop", "parking",
      [side * 52, -.24, 14], [10, .5, 140], "#485459");
    road.box(0, 0, 0, 10, .24, 140, "#485459");
    for (let n = 0; n < 22; n++) {
      const z = -66 + 6 * n;
      if (Math.abs(z + 60) > 5 && Math.abs(z + 40) > 5 && z < 60) {
        road.box(0, .24, z, .13, .02, 2.5, "#f6c34a", false);
      }
    }
    return road.item;
  });
  const link = assembly("west-walk", "Pedestrian link to rear ramp", "parking",
    [-44.5, -.24, -12], [5, .24, 4], stone);
  link.box(0, 0, 0, 5, .24, 4, stone);
  return [lot.item, link.item, ...drives];
}

function arrival(site: Court, width: number, edge: number) {
  const half = width / 2;
  // A six metre pedestrian break faces the arrival. The through aisle
  // is accessed from either end. Tie these to surveyed streets separately.
  const { item, box } = assembly("arrival", "Arrival and surface parking", "parking",
    [0, -.24, edge + 9], [width + 10, .5, 18], slate);
  box(0, 0, -7, width + 10, .24, 4, stone);
  box(0, 0, 2, width + 10, .24, 14, "#485459");
  const count = frontParking(site) / 2;
  for (const side of [-1, 1]) {
    for (let i = 0; i <= count; i++) {
      box(side * (3 + 3 * i), .24, -2, .12, .02, 5.8, cream, false);
    }
    box(side * (half - 1), .24, 5, 4, .02, .15, cream, false);
  }
  for (let i = 0; i < 11; i++) box(0, .24, -4 + i * 1.2, 4.2, .02, .48, cream, false);
  return item;
}

export function courtTemplate(site: Court) {
  const width = site.rows[0].length * 12, edge = site.rows.length * 12 - 6;
  const bays = courtBays(site);
  const base = assembly("plaza", "Pedestrian paving", "paving",
    [0, -.24, (edge - 6) / 2], [width, .24, edge + 6], "#d1c7b4");
  base.box(0, 0, 0, width, .24, edge + 6, "#d1c7b4");
  const objects = [base.item, arrival(site, width, edge), ...bays.map(bay => storefront(site, bay))];
  if (site.id === "sd-chula-vista-center") objects.push(...cinemaParking());
  const focus = site.landmark === "cascade" ? "~" : site.rows.some(line => line.includes("o")) ? "o" : ":";
  const focusRow = site.rows.findIndex(line => line.includes(focus));
  site.rows.forEach((line, row) => [...line].forEach((key, column) => {
    const focal = row === focusRow && column === line.indexOf(focus);
    if ("o~+:".includes(key)) objects.push(publicSpace(site, key, column, row, focal));
  }));
  if (site.upper.length) {
    const west = assembly("approach", "West ramp approach", "approach",
      [-width / 2 - 2.5, -.24, (edge - 10) / 2], [5, .24, edge + 10], stone);
    west.box(0, 0, 0, 5, .24, edge + 10, stone);
    objects.push(west.item);
    site.upper.forEach((_, index) => addGallery(objects, width, index + 1, site.upper.length, !!site.parkingRamp));
    if (site.parkingRamp) objects.push(...parkingApproach(width, edge));
  }
  return { name: site.name, prefix: "court-" + site.id, sourceId: null, objects, bays,
    use: site.description + " Set Y to walking height. Parking faces local +Z." };
}
